import {
  LocalCalendar, liquidTotal, openReadyItem, reconstituteVial, recordItemCycle, suggestedDoseMg,
} from '@x-nurse/domain';
import type {
  CustomerContext, InventoryRecord, InventoryStore, ItemLabel, PublishedProducts, QuantityMode,
} from './inventory-ports';
import type { Clock, IdSource } from './ports';
import type { ScheduleStore } from './schedule-ports';

export type InventoryRefusal =
  | 'product_missing'
  | 'quantity_invalid'
  | 'not_sealed'
  | 'reconstitution_not_needed'
  | 'reconstitution_needed'
  | 'not_in_use'
  | 'amount_over_remaining'
  | 'already_finished'
  | 'cycle_open'
  | 'protocol_mismatch';

export type InventoryResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: InventoryRefusal };

export type NewItemInput = {
  productSlug: string;
  quantityMode: QuantityMode;
  totalMg?: number | null | undefined;
  concentrationMgPerMl?: number | null | undefined;
  volumeMl?: number | null | undefined;
  needsReconstitution: boolean;
  nickname?: string | null | undefined;
  batch?: string | null | undefined;
  /** An open protocol of the same product. Omitted, a new ad-hoc cycle is created (FR-014). */
  protocolId?: string | null | undefined;
};

const refused = (code: InventoryRefusal) => ({ status: 'refused', code }) as const;

const positive = (value: number | null | undefined): value is number => (
  typeof value === 'number' && Number.isFinite(value) && value > 0
);

/** Adds days to a YYYY-MM-DD day. */
const shift = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/**
 * The customer's inventory (001/FR-007 to FR-009, FR-020, FR-046). Every call runs inside the
 * caller's group; the remaining quantity is derived from usage entries and never written.
 */
export default class InventoryKeeper {
  readonly #store: InventoryStore;

  readonly #products: PublishedProducts;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #cycles: ScheduleStore;

  constructor(
    store: InventoryStore,
    products: PublishedProducts,
    clock: Clock,
    ids: IdSource,
    cycles: ScheduleStore,
  ) {
    this.#store = store;
    this.#products = products;
    this.#clock = clock;
    this.#ids = ids;
    this.#cycles = cycles;
  }

  list(customer: CustomerContext, archived: boolean): Promise<InventoryRecord[]> {
    return this.#store.items(customer.groupId, archived);
  }

  /** A new item of a published product, sealed (FR-007; AC-007.1 for liquid items). */
  async add(
    customer: CustomerContext,
    input: NewItemInput,
  ): Promise<InventoryResult<InventoryRecord>> {
    const product = await this.#products.publishedProduct(input.productSlug);
    if (!product) {
      return refused('product_missing');
    }
    const liquid = input.quantityMode === 'liquid';
    const measured = liquid
      ? positive(input.concentrationMgPerMl) && positive(input.volumeMl)
      : positive(input.totalMg);
    if (!measured) {
      return refused('quantity_invalid');
    }
    const totalMg = liquid
      ? liquidTotal(input.concentrationMgPerMl!, input.volumeMl!).total
      : input.totalMg!;
    const today = this.#today(customer);
    const open = (await this.#cycles.protocols(customer.groupId)).find((protocol) => (
      protocol.productId === product.id && protocol.state !== 'completed'
    ));
    const linkedId = input.protocolId ?? null;
    if (linkedId) {
      const target = await this.#cycles.protocol(customer.groupId, linkedId);
      const sameProduct = target?.productId === product.id && target.state !== 'completed';
      if (!target) {
        return { status: 'not_found' };
      }
      if (!sameProduct) {
        return refused('protocol_mismatch');
      }
    }
    const decision = recordItemCycle(
      open ? { substanceId: product.id, memberId: customer.memberId } : null,
      {
        substanceId: product.id,
        memberId: customer.memberId,
        linkedProtocolId: linkedId,
        suggestedDose: product.facts.commonDose ?? '',
      },
    );
    if (decision.code) {
      return refused('cycle_open');
    }
    const sealedDays = product.facts.sealedShelfDays;
    const id = this.#ids.next();
    await this.#store.insert(customer.groupId, {
      id,
      productId: product.id,
      productName: product.name,
      quantityMode: input.quantityMode,
      state: 'sealed',
      totalMg,
      concentrationMgPerMl: liquid ? input.concentrationMgPerMl! : null,
      volumeMl: liquid ? input.volumeMl! : null,
      needsReconstitution: liquid ? false : input.needsReconstitution,
      reconstitutedOn: null,
      reconstitutedShelfDays: product.facts.reconstitutedShelfDays,
      expiresOn: sealedDays ? shift(today, sealedDays) : null,
      nickname: input.nickname?.trim() || null,
      batch: input.batch?.trim() || null,
      createdAt: this.#clock.now(),
    });
    if (decision.linked) {
      await this.#cycles.linkItem(customer.groupId, decision.linked, id);
    } else if (decision.listed) {
      const doseMg = suggestedDoseMg(decision.dose);
      await this.#cycles.insertProtocol(customer.groupId, {
        id: this.#ids.next(),
        productId: product.id,
        itemId: id,
        name: product.name,
        doseMg,
        frequency: 'daily',
        weekday: null,
        weekdays: [],
        intervalDays: null,
        times: doseMg === null ? [] : ['08:00'],
        state: 'active',
        startedOn: today,
        endedOn: null,
        memberId: customer.memberId,
        memberEmail: null,
        kind: 'ad-hoc',
        description: '',
        notes: null,
        plannedEnd: null,
      });
    }
    return this.#found(customer, id);
  }

  /**
   * Reconstitutes a sealed item (FR-008, AC-008.1): in use, concentration total / volume, expiry
   * the chosen local day plus the reconstituted shelf life, and a zero-quantity history entry.
   */
  async reconstitute(
    customer: CustomerContext,
    id: string,
    input: { volumeMl: number; day?: string | null | undefined },
  ): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    if (!item) {
      return { status: 'not_found' };
    }
    if (!item.needsReconstitution) {
      return refused('reconstitution_not_needed');
    }
    if (item.state !== 'sealed') {
      return refused('not_sealed');
    }
    if (!positive(input.volumeMl)) {
      return refused('quantity_invalid');
    }
    const day = input.day || this.#today(customer);
    const vial = reconstituteVial({
      totalMg: item.totalMg,
      volumeMl: input.volumeMl,
      reconstitutedShelfDays: item.reconstitutedShelfDays ?? 0,
      localDay: day,
    });
    const now = this.#clock.now();
    await this.#store.change(customer.groupId, id, {
      state: 'in_use',
      concentrationMgPerMl: item.totalMg / input.volumeMl,
      volumeMl: input.volumeMl,
      reconstitutedOn: day,
      expiresOn: item.reconstitutedShelfDays ? vial.expiry : null,
    }, vial.history.map((entry) => ({
      id: this.#ids.next(), itemId: id, quantityMg: entry.quantity, kind: 'reconstitution', at: now,
    })));
    return this.#found(customer, id);
  }

  /** Opens an item that arrived ready (AC-008.2): in use, expiry from the opened shelf life. */
  async open(customer: CustomerContext, id: string): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    if (!item) {
      return { status: 'not_found' };
    }
    if (item.needsReconstitution) {
      return refused('reconstitution_needed');
    }
    if (item.state !== 'sealed') {
      return refused('not_sealed');
    }
    const opened = openReadyItem({
      reconstitutedShelfDays: item.reconstitutedShelfDays ?? 0,
      localDay: this.#today(customer),
      opened: true,
    });
    await this.#store.change(customer.groupId, id, {
      state: 'in_use',
      expiresOn: item.reconstitutedShelfDays ? opened.expiry : item.expiresOn,
    }, []);
    return this.#found(customer, id);
  }

  /** Logs use outside a pending dose (FR-020, AC-020.1); the remaining follows the entries. */
  async use(
    customer: CustomerContext,
    id: string,
    amountMg: number,
  ): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    if (!item) {
      return { status: 'not_found' };
    }
    if (item.state !== 'in_use') {
      return refused('not_in_use');
    }
    if (!positive(amountMg)) {
      return refused('quantity_invalid');
    }
    if (amountMg > item.remainingMg) {
      return refused('amount_over_remaining');
    }
    const saved = await this.#store.change(customer.groupId, id, { state: 'in_use' }, [{
      id: this.#ids.next(), itemId: id, quantityMg: amountMg, kind: 'ad_hoc', at: this.#clock.now(),
    }]);
    return saved ? this.#found(customer, id) : refused('amount_over_remaining');
  }

  /** Marks an item finished (FR-009, AC-009.1): it leaves active inventory; history stays. */
  async finish(customer: CustomerContext, id: string): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    if (!item) {
      return { status: 'not_found' };
    }
    if (item.state === 'empty' || item.state === 'discarded') {
      return refused('already_finished');
    }
    const change = { state: 'empty', finishedAt: this.#clock.now() } as const;
    await this.#store.change(customer.groupId, id, change, []);
    return this.#found(customer, id);
  }

  /**
   * Edits an active item's nickname and batch (FR-009). The quantities are not edited: the
   * remaining follows the usage entries (FR-046), and a wrong item is discarded and recorded again.
   */
  async edit(
    customer: CustomerContext,
    id: string,
    input: { nickname?: string | null | undefined; batch?: string | null | undefined },
  ): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    if (!item) {
      return { status: 'not_found' };
    }
    if (item.state === 'empty' || item.state === 'discarded') {
      return refused('already_finished');
    }
    const label: ItemLabel = {
      nickname: input.nickname?.trim() || null,
      batch: input.batch?.trim() || null,
    };
    await this.#store.label(customer.groupId, id, label);
    return this.#found(customer, id);
  }

  /**
   * Discards an item (FR-009): irreversible in the inventory view, it leaves active inventory
   * for the archive, stops generating doses, and keeps its usage history.
   */
  async discard(customer: CustomerContext, id: string): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    if (!item) {
      return { status: 'not_found' };
    }
    if (item.state === 'empty' || item.state === 'discarded') {
      return refused('already_finished');
    }
    const change = { state: 'discarded', finishedAt: this.#clock.now() } as const;
    await this.#store.change(customer.groupId, id, change, []);
    return this.#found(customer, id);
  }

  async #found(customer: CustomerContext, id: string): Promise<InventoryResult<InventoryRecord>> {
    const item = await this.#store.item(customer.groupId, id);
    return item ? { status: 'ok', value: item } : { status: 'not_found' };
  }

  #today(customer: CustomerContext): string {
    return new LocalCalendar(customer.timeZone).dayOf(this.#clock.now());
  }
}
