import type {
  ArrivingItem, OrderRow, OrderState, OrderStore, RateRow, ResolvedItem,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type ItemRow = {
  id: string; product_id: string | null; product_name: string; quantity: string | number;
  content_mg: string | number; cost_usd: string | number; inventory_item_id: string | null;
};

type HeadRow = {
  id: string; ordered_on: string; state: OrderState; notes: string; created_at: Date;
};

/**
 * Orders, receiving, spending inputs, and the exchange rate on Postgres
 * (012/FR-030..FR-033). Receiving writes the arriving items, the cross-links, and the state in
 * one transaction, so a crash never leaves half a receipt. Arriving items never touch
 * protocols: no ad-hoc cycle is opened (012/AC-030.1).
 */
export default class PostgresOrderStore implements OrderStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async orders(groupId: string): Promise<OrderRow[]> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const heads = await this.#query(
        transaction,
        `SELECT id, to_char(ordered_on, 'YYYY-MM-DD') AS ordered_on, state, notes, created_at
         FROM purchase_orders ORDER BY ordered_on DESC, created_at DESC`,
        {},
      ) as HeadRow[];
      return this.#withItems(transaction, heads);
    });
  }

  async order(groupId: string, id: string): Promise<OrderRow | null> {
    if (!uuid.test(id)) {
      return null;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const heads = await this.#query(
        transaction,
        `SELECT id, to_char(ordered_on, 'YYYY-MM-DD') AS ordered_on, state, notes, created_at
         FROM purchase_orders WHERE id = :id`,
        { id },
      ) as HeadRow[];
      const [first] = await this.#withItems(transaction, heads);
      return first ?? null;
    });
  }

  async insertOrder(
    groupId: string,
    row: { id: string; orderedOn: string; notes: string; createdAt: Date },
    items: ResolvedItem[],
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        `INSERT INTO purchase_orders (id, group_id, ordered_on, notes, created_at)
         VALUES (:id, :groupId, CAST(:orderedOn AS date), :notes, :createdAt)`,
        { ...row, groupId },
      );
      await items.reduce(async (previous, item) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO purchase_order_items (id, group_id, order_id, position, product_id, product_name,
             quantity, content_mg, cost_usd)
           VALUES (:id, :groupId, :orderId, :position, :productId, :productName,
             :quantity, :contentMg, :costUsd)`,
          { ...item, groupId, orderId: row.id },
        );
      }, Promise.resolve());
    });
  }

  async setState(
    groupId: string,
    id: string,
    from: OrderState[],
    to: OrderState,
  ): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        'UPDATE purchase_orders SET state = :to WHERE id = :id AND state IN (:from) RETURNING id',
        { id, from, to },
      );
      return updated.length === 1;
    });
  }

  async receive(
    groupId: string,
    id: string,
    items: ArrivingItem[],
  ): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const claimed = await this.#query(
        transaction,
        `UPDATE purchase_orders SET state = 'received'
         WHERE id = :id AND state IN ('open', 'in_transit') RETURNING id`,
        { id },
      );
      if (claimed.length !== 1) {
        return false;
      }
      await items.reduce(async (previous, item) => {
        await previous;
        // A plain arriving row: no protocol link, no ad-hoc cycle (012/AC-030.1).
        await this.#query(
          transaction,
          `INSERT INTO inventory_items (id, group_id, state, product_id, product_name,
             quantity_mode, total_mg, needs_reconstitution, cost_usd, order_item_id, created_at)
           VALUES (:itemId, :groupId, 'arriving', :productId, :productName,
             'mass', :totalMg, false, :costUsd, :orderItemId, :at)`,
          { ...item, groupId },
        );
        await this.#query(
          transaction,
          'UPDATE purchase_order_items SET inventory_item_id = :itemId WHERE id = :orderItemId',
          { itemId: item.itemId, orderItemId: item.orderItemId },
        );
      }, Promise.resolve());
      return true;
    });
  }

  async inventoryCosts(groupId: string): Promise<{ day: string; usd: number }[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT to_char(created_at, 'YYYY-MM-DD') AS day, cost_usd
       FROM inventory_items WHERE cost_usd IS NOT NULL AND cost_usd > 0`,
      {},
    )) as { day: string; cost_usd: string | number }[];
    return rows.map((row) => ({ day: row.day, usd: Number(row.cost_usd) }));
  }

  /** The newest rate row. exchange_rates is group-neutral, read as the customer's role allows. */
  async latestRate(groupId: string): Promise<RateRow | null> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT rate, effective_hour, source FROM exchange_rates
       ORDER BY effective_hour DESC LIMIT 1`,
      {},
    )) as { rate: string | number; effective_hour: Date; source: RateRow['source'] }[];
    const row = rows[0];
    return row ? { rate: Number(row.rate), hour: row.effective_hour, source: row.source } : null;
  }

  async #withItems(transaction: Transaction, heads: HeadRow[]): Promise<OrderRow[]> {
    if (heads.length === 0) {
      return [];
    }
    const items = await this.#query(
      transaction,
      `SELECT id, order_id, product_id, product_name, quantity, content_mg, cost_usd,
         inventory_item_id
       FROM purchase_order_items WHERE order_id IN (:ids) ORDER BY position`,
      { ids: heads.map((head) => head.id) },
    ) as (ItemRow & { order_id: string })[];
    return heads.map((head) => ({
      id: head.id,
      orderedOn: head.ordered_on,
      state: head.state,
      notes: head.notes,
      createdAt: head.created_at,
      items: items
        .filter((item) => item.order_id === head.id)
        .map((item) => ({
          id: item.id,
          productId: item.product_id,
          productName: item.product_name,
          quantity: Number(item.quantity),
          contentMg: Number(item.content_mg),
          costUsd: Number(item.cost_usd),
          inventoryItemId: item.inventory_item_id,
        })),
    }));
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }
}
