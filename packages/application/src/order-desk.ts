import { LocalCalendar, periodSpending } from '@x-nurse/domain';
import type { CustomerContext } from './inventory-ports';
import type { Clock, IdSource } from './ports';

/** Ports and rules of Pedidos e gastos (012/FR-030..FR-033; 001/FR-034, FR-035, FR-042). */

export type OrderState = 'open' | 'in_transit' | 'received' | 'cancelled';

export type OrderItemInput = {
  productSlug: string;
  quantity: number;
  contentMg: number;
  costUsd: number;
};

export type ResolvedItem = OrderItemInput & {
  id: string;
  productId: string;
  productName: string;
  position: number;
};

export type ArrivingItem = {
  orderItemId: string;
  itemId: string;
  productId: string;
  productName: string;
  totalMg: number;
  costUsd: number;
  at: Date;
};

export type OrderItemRow = {
  id: string;
  productId: string | null;
  productName: string;
  quantity: number;
  contentMg: number;
  costUsd: number;
  inventoryItemId: string | null;
};

export type OrderRow = {
  id: string;
  orderedOn: string;
  state: OrderState;
  notes: string;
  items: OrderItemRow[];
  createdAt: Date;
};

export type RateRow = { rate: number; hour: Date; source: 'automatic' | 'manual' };

export interface OrderStore {
  orders(groupId: string): Promise<OrderRow[]>;
  order(groupId: string, id: string): Promise<OrderRow | null>;
  insertOrder(
    groupId: string,
    row: { id: string; orderedOn: string; notes: string; createdAt: Date },
    items: ResolvedItem[],
  ): Promise<void>;
  /** Sets the state when the current state allows it; false otherwise. */
  setState(groupId: string, id: string, from: OrderState[], to: OrderState): Promise<boolean>;
  /**
   * Receiving: one arriving inventory item per order item, cross-linked, and the order marked
   * received, in one transaction. False when the order is not in transit or open.
   */
  receive(
    groupId: string,
    id: string,
    items: ArrivingItem[],
  ): Promise<boolean>;
  /** Inventory costs of the group: day (from created_at) and cost, for spending (012/FR-032). */
  inventoryCosts(groupId: string): Promise<{ day: string; usd: number }[]>;
  /** The latest exchange rate row, or null when none was ever recorded. */
  latestRate(groupId: string): Promise<RateRow | null>;
}

export interface OrderCatalog {
  /** The published product of the slug, for the order item snapshot. */
  publishedProduct(slug: string): Promise<{ id: string; name: string } | null>;
}

export type OrderAnswer<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: 'product_missing' | 'state_unchanged' };

export type MoneyView = { usd: number; brl: number | null };

export type SpendingView = {
  month: MoneyView;
  year: MoneyView;
  months: { month: string; usd: number; brl: number | null }[];
  rate: { rate: number; hour: Date; source: 'automatic' | 'manual' } | null;
};

/**
 * Orders and spending (012/FR-030..FR-033). Receiving creates arriving inventory items without
 * opening ad-hoc cycles; spending sums non-cancelled orders and inventory costs in dollars and
 * converts at the latest PTAX rate.
 */
export default class OrderDesk {
  readonly #store: OrderStore;

  readonly #catalog: OrderCatalog;

  readonly #ids: IdSource;

  readonly #clock: Clock;

  constructor(store: OrderStore, catalog: OrderCatalog, ids: IdSource, clock: Clock) {
    this.#store = store;
    this.#catalog = catalog;
    this.#ids = ids;
    this.#clock = clock;
  }

  list(customer: CustomerContext): Promise<OrderRow[]> {
    return this.#store.orders(customer.groupId);
  }

  async create(
    customer: CustomerContext,
    input: { orderedOn: string; notes: string; items: OrderItemInput[] },
  ): Promise<OrderAnswer<OrderRow>> {
    const resolved = await input.items.reduce(
      async (previous: Promise<ResolvedItem[] | null>, item, position) => {
        const list = await previous;
        if (list === null) {
          return null;
        }
        const product = await this.#catalog.publishedProduct(item.productSlug);
        if (!product) {
          return null;
        }
        return [...list, {
          ...item,
          id: this.#ids.next(),
          productId: product.id,
          productName: product.name,
          position,
        }];
      },
      Promise.resolve([] as ResolvedItem[]),
    );
    if (resolved === null) {
      return { status: 'refused', code: 'product_missing' };
    }
    const id = this.#ids.next();
    await this.#store.insertOrder(
      customer.groupId,
      {
        id,
        orderedOn: input.orderedOn,
        notes: input.notes,
        createdAt: this.#clock.now(),
      },
      resolved,
    );
    const saved = await this.#store.order(customer.groupId, id);
    return saved ? { status: 'ok', value: saved } : { status: 'not_found' };
  }

  async setState(
    customer: CustomerContext,
    id: string,
    action: 'ship' | 'receive' | 'cancel',
  ): Promise<OrderAnswer<OrderRow>> {
    const order = await this.#store.order(customer.groupId, id);
    if (!order) {
      return { status: 'not_found' };
    }
    if (action === 'receive') {
      return this.#receive(customer, order);
    }
    const transitions: Record<'ship' | 'cancel', { from: OrderState[]; to: OrderState }> = {
      ship: { from: ['open'], to: 'in_transit' },
      cancel: { from: ['open', 'in_transit'], to: 'cancelled' },
    };
    const { from, to } = transitions[action];
    if (!from.includes(order.state)) {
      return { status: 'refused', code: 'state_unchanged' };
    }
    const saved = await this.#store.setState(customer.groupId, id, from, to);
    if (!saved) {
      return { status: 'refused', code: 'state_unchanged' };
    }
    const next = await this.#store.order(customer.groupId, id);
    return next ? { status: 'ok', value: next } : { status: 'not_found' };
  }

  /** Receiving creates one arriving item per order item (012/AC-030.1); no ad-hoc cycle. */
  async #receive(customer: CustomerContext, order: OrderRow): Promise<OrderAnswer<OrderRow>> {
    if (order.state !== 'open' && order.state !== 'in_transit') {
      return { status: 'refused', code: 'state_unchanged' };
    }
    const at = this.#clock.now();
    const missing = order.items.some((item) => item.productId === null);
    if (missing) {
      return { status: 'refused', code: 'product_missing' };
    }
    const saved = await this.#store.receive(customer.groupId, order.id, order.items.map((item) => ({
      orderItemId: item.id,
      itemId: this.#ids.next(),
      productId: item.productId!,
      productName: item.productName,
      totalMg: item.quantity * item.contentMg,
      costUsd: item.costUsd,
      at,
    })));
    if (!saved) {
      return { status: 'refused', code: 'state_unchanged' };
    }
    const next = await this.#store.order(customer.groupId, order.id);
    return next ? { status: 'ok', value: next } : { status: 'not_found' };
  }

  /** Month, year, and the monthly breakdown, in dollars and reais (012/AC-032.1, AC-033.1). */
  async spending(customer: CustomerContext): Promise<SpendingView> {
    const stored = await this.#store.latestRate(customer.groupId);
    const calendar = new LocalCalendar(customer.timeZone);
    const today = calendar.dayOf(this.#clock.now());
    const month = today.slice(0, 7);
    const year = today.slice(0, 4);
    const orders = await this.#store.orders(customer.groupId);
    const orderLines = orders
      .filter((order) => order.state !== 'cancelled')
      .map((order) => ({
        at: order.orderedOn,
        usd: order.items.reduce((total, item) => total + item.costUsd, 0),
      }));
    const costs = (await this.#store.inventoryCosts(customer.groupId))
      .map((line) => ({ at: line.day, usd: line.usd }));
    const lines = [...orderLines, ...costs];
    const totals = periodSpending(lines, month, year);
    const convert = (usd: number) => OrderDesk.#money(usd, stored);
    const months: { month: string; usd: number; brl: number | null }[] = [];
    for (let index = 0; index < 12; index += 1) {
      const key = `${year}-${String(index + 1).padStart(2, '0')}`;
      const sum = lines
        .filter((line) => line.at.startsWith(key))
        .reduce((total, line) => total + line.usd, 0);
      months.push({ month: key, usd: OrderDesk.#round(sum), brl: convert(sum).brl });
    }
    return {
      month: convert(totals.month),
      year: convert(totals.year),
      months,
      rate: stored,
    };
  }

  rate(customer: CustomerContext): Promise<RateRow | null> {
    return this.#store.latestRate(customer.groupId);
  }

  static #money(usd: number, rate: RateRow | null): MoneyView {
    return {
      usd: OrderDesk.#round(usd),
      brl: rate ? OrderDesk.#round(usd * rate.rate) : null,
    };
  }

  static #round(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
