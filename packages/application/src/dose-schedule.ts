import { LocalCalendar } from '@x-nurse/domain';
import type { CustomerContext, InventoryStore } from './inventory-ports';
import type { Clock, IdSource } from './ports';
import type {
  DoseRecord, Frequency, ProtocolRecord, ProtocolState, ScheduleStore,
} from './schedule-ports';

export type ScheduleRefusal =
  | 'item_not_linkable'
  | 'weekday_required'
  | 'times_invalid'
  | 'dose_invalid'
  | 'cycle_open'
  | 'state_unchanged'
  | 'not_pending'
  | 'not_decided'
  | 'amount_over_remaining';

export type ScheduleResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: ScheduleRefusal };

export type NewProtocolInput = {
  itemId: string;
  doseMg: number;
  frequency: Frequency;
  weekday?: number | null | undefined;
  times: string[];
};

const refused = (code: ScheduleRefusal) => ({ status: 'refused', code }) as const;

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** The weekday (0 is Sunday) of a YYYY-MM-DD day. */
const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay();

/**
 * Protocols and the day's doses (001/FR-010, FR-011, FR-013, FR-018, FR-019). A day's dose exists
 * only for an active protocol whose item is in use and not expired, on the group's local day.
 * Confirming writes a usage entry, so the item's remaining drops; undoing removes that entry.
 */
export default class DoseSchedule {
  readonly #store: ScheduleStore;

  readonly #inventory: InventoryStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  constructor(store: ScheduleStore, inventory: InventoryStore, clock: Clock, ids: IdSource) {
    this.#store = store;
    this.#inventory = inventory;
    this.#clock = clock;
    this.#ids = ids;
  }

  protocols(customer: CustomerContext): Promise<ProtocolRecord[]> {
    return this.#store.protocols(customer.groupId);
  }

  /** An active protocol for an in-use item (AC-011.1, AC-012.1, AC-013.1). */
  async create(
    customer: CustomerContext,
    input: NewProtocolInput,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const today = this.#today(customer);
    const item = await this.#inventory.item(customer.groupId, input.itemId);
    const linkable = item?.state === 'in_use' && item.productId !== null
      && (item.expiresOn === null || item.expiresOn >= today);
    if (!item || !linkable) {
      return refused('item_not_linkable');
    }
    if (!(input.doseMg > 0)) {
      return refused('dose_invalid');
    }
    const times = [...new Set(input.times)];
    if (times.length < 1 || times.length > 2 || !times.every((time) => timePattern.test(time))) {
      return refused('times_invalid');
    }
    const weekday = input.weekday ?? null;
    if (input.frequency === 'weekly' && weekday === null) {
      return refused('weekday_required');
    }
    const row: ProtocolRecord = {
      id: this.#ids.next(),
      productId: item.productId!,
      itemId: item.id,
      name: item.productName,
      doseMg: input.doseMg,
      frequency: input.frequency,
      weekday: input.frequency === 'weekly' ? weekday : null,
      times: times.sort(),
      state: 'active',
      startedOn: today,
      endedOn: null,
    };
    if (await this.#store.insertProtocol(customer.groupId, row) === 'cycle_open') {
      return refused('cycle_open');
    }
    return { status: 'ok', value: row };
  }

  /**
   * Pauses, resumes, or completes a protocol (AC-010.1, AC-010.2). Completing records the local
   * day as the end. Pausing or completing drops the pending doses from today on (FR-018).
   */
  async setState(
    customer: CustomerContext,
    id: string,
    state: Exclude<ProtocolState, 'draft'>,
  ): Promise<ScheduleResult<ProtocolRecord>> {
    const protocol = await this.#store.protocol(customer.groupId, id);
    if (!protocol) {
      return { status: 'not_found' };
    }
    const allowed = {
      active: protocol.state === 'paused',
      paused: protocol.state === 'active',
      completed: protocol.state !== 'completed',
    }[state];
    if (!allowed) {
      return refused('state_unchanged');
    }
    const today = this.#today(customer);
    const endedOn = state === 'completed' ? today : null;
    await this.#store.setProtocolState(customer.groupId, id, state, endedOn);
    if (state !== 'active') {
      await this.#store.dropPending(customer.groupId, id, today);
    }
    return { status: 'ok', value: { ...protocol, state, endedOn } };
  }

  /**
   * Plans and lists the doses of the customer's local day (AC-018.1, AC-018.2). In assume mode it
   * first closes the pending doses of earlier days (AC-003.2, decision 0009); `earlier` lists the
   * doses closed that way in the last week, so the person can still undo them.
   */
  async today(customer: CustomerContext): Promise<{
    day: string; doses: DoseRecord[]; earlier: DoseRecord[];
  }> {
    const day = this.#today(customer);
    if (customer.confirmationMode === 'assume') {
      await this.#close(customer.groupId, day);
    }
    const protocols = (await this.#store.protocols(customer.groupId)).filter((protocol) => (
      protocol.state === 'active'
      && protocol.startedOn <= day
      && (protocol.frequency === 'daily' || protocol.weekday === weekdayOf(day))
    ));
    const items = await this.#inventory.items(customer.groupId, false);
    const usable = new Set(items
      .filter((item) => item.state === 'in_use' && (item.expiresOn === null || item.expiresOn >= day))
      .map((item) => item.id));
    await this.#store.plan(customer.groupId, protocols
      .filter((protocol) => usable.has(protocol.itemId))
      .flatMap((protocol) => protocol.times.map((time) => ({
        id: this.#ids.next(),
        protocolId: protocol.id,
        itemId: protocol.itemId,
        name: protocol.name,
        dueOn: day,
        dueTime: time,
        doseMg: protocol.doseMg,
      }))));
    return {
      day,
      doses: await this.#store.doses(customer.groupId, day),
      earlier: await this.#store.assumed(customer.groupId, LocalCalendar.shift(day, -7), day),
    };
  }

  /** Confirms a pending dose: taken, and a usage entry lowers the remaining (AC-019.1). */
  async confirm(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#store.dose(customer.groupId, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state !== 'pending') {
      return refused('not_pending');
    }
    const item = await this.#inventory.item(customer.groupId, dose.itemId);
    if (!item || dose.doseMg > item.remainingMg) {
      return refused('amount_over_remaining');
    }
    const now = this.#clock.now();
    const entry = {
      id: this.#ids.next(), itemId: dose.itemId, quantityMg: dose.doseMg, kind: 'dose', at: now,
    } as const;
    const saved = await this.#store.decide(customer.groupId, id, {
      state: 'taken', decidedAt: now, origin: 'manual', entry,
    });
    return saved ? this.#found(customer, id) : refused('amount_over_remaining');
  }

  /** Rejects a pending dose; the inventory does not change (AC-019.2). */
  async reject(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#store.dose(customer.groupId, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state !== 'pending') {
      return refused('not_pending');
    }
    await this.#store.decide(customer.groupId, id, {
      state: 'rejected', decidedAt: this.#clock.now(), origin: null,
    });
    return this.#found(customer, id);
  }

  /** Returns a taken or rejected dose to pending; a confirmation's entry is removed. */
  async undo(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#store.dose(customer.groupId, id);
    if (!dose) {
      return { status: 'not_found' };
    }
    if (dose.state === 'pending') {
      return refused('not_decided');
    }
    await this.#store.decide(customer.groupId, id, {
      state: 'pending',
      decidedAt: null,
      origin: null,
      ...(dose.usageLogId ? { removeEntryId: dose.usageLogId } : {}),
    });
    return this.#found(customer, id);
  }

  /**
   * Takes each pending dose of an earlier day, as a confirmation would. A dose whose amount
   * passes the item's remaining stays pending, so the person decides it.
   */
  async #close(groupId: string, day: string): Promise<void> {
    const doses = await this.#store.closable(groupId, day);
    await doses.reduce(async (previous, dose) => {
      await previous;
      const item = await this.#inventory.item(groupId, dose.itemId);
      if (!item || dose.doseMg > item.remainingMg) {
        return;
      }
      const now = this.#clock.now();
      await this.#store.decide(groupId, dose.id, {
        state: 'taken',
        decidedAt: now,
        origin: 'automatic',
        autoClosed: true,
        entry: {
          id: this.#ids.next(), itemId: dose.itemId, quantityMg: dose.doseMg, kind: 'dose', at: now,
        },
      });
    }, Promise.resolve());
  }

  async #found(customer: CustomerContext, id: string): Promise<ScheduleResult<DoseRecord>> {
    const dose = await this.#store.dose(customer.groupId, id);
    return dose ? { status: 'ok', value: dose } : { status: 'not_found' };
  }

  #today(customer: CustomerContext): string {
    return new LocalCalendar(customer.timeZone).dayOf(this.#clock.now());
  }
}
