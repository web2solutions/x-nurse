import type {
  InventoryRecord, InventoryStore, ItemChange, ItemLabel, ItemState, NewInventoryRow, QuantityMode,
  UsageEntry,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';
import UsageGuard from './usage-guard';

type ItemRow = {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity_mode: QuantityMode;
  state: ItemState;
  total_mg: string | number;
  used_mg: string | number;
  concentration_mg_per_ml: string | number | null;
  volume_ml: string | number | null;
  needs_reconstitution: boolean;
  reconstituted_on: string | Date | null;
  reconstituted_shelf_days: number | null;
  expires_on: string | Date | null;
  nickname: string | null;
  batch: string | null;
  created_at: string | Date;
  finished_at: string | Date | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const select = `SELECT i.id, i.product_id, i.product_name, i.quantity_mode, i.state, i.total_mg,
    COALESCE((SELECT sum(u.quantity) FROM usage_logs u
              WHERE u.item_id = i.id AND u.group_id = i.group_id), 0) AS used_mg,
    i.concentration_mg_per_ml, i.volume_ml, i.needs_reconstitution,
    to_char(i.reconstituted_on, 'YYYY-MM-DD') AS reconstituted_on, i.reconstituted_shelf_days,
    to_char(i.expires_on, 'YYYY-MM-DD') AS expires_on, i.nickname, i.batch, i.created_at,
    i.finished_at
  FROM inventory_items i`;

const number = (value: string | number | null): number | null => (
  value === null ? null : Number(value)
);

const day = (value: string | Date | null): string | null => (
  value === null ? null : String(value).slice(0, 10)
);

/**
 * The customer's inventory on Postgres. Every statement runs as app_customer with the caller's
 * group set, so row-level security keeps each group to its own items and entries.
 */
export default class PostgresInventoryStore implements InventoryStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  items(groupId: string, archived: boolean): Promise<InventoryRecord[]> {
    const filter = archived
      ? "WHERE i.state IN ('empty', 'discarded') ORDER BY i.finished_at DESC, i.created_at DESC"
      : "WHERE i.state NOT IN ('empty', 'discarded') ORDER BY i.created_at";
    return withGroup(this.#sequelize, groupId, async (transaction) => (
      await this.#query(transaction, `${select} ${filter}`, {}) as ItemRow[]
    ).map((row) => PostgresInventoryStore.#record(row)));
  }

  async item(groupId: string, id: string): Promise<InventoryRecord | null> {
    if (!uuid.test(id)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${select} WHERE i.id = :id`,
      { id },
    )) as ItemRow[];
    return rows[0] ? PostgresInventoryStore.#record(rows[0]) : null;
  }

  async insert(groupId: string, row: NewInventoryRow): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO inventory_items (id, group_id, product_id, product_name, quantity_mode, state,
         total_mg, concentration_mg_per_ml, volume_ml, needs_reconstitution, reconstituted_on,
         reconstituted_shelf_days, expires_on, nickname, batch, created_at)
       VALUES (:id, :groupId, :productId, :productName, :quantityMode, :state, :totalMg,
         :concentrationMgPerMl, :volumeMl, :needsReconstitution, :reconstitutedOn,
         :reconstitutedShelfDays, :expiresOn, :nickname, :batch, :createdAt)`,
      { ...row, groupId },
    ));
  }

  async change(
    groupId: string,
    id: string,
    change: ItemChange,
    entries: UsageEntry[],
  ): Promise<boolean> {
    return UsageGuard.within(() => withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        `UPDATE inventory_items SET state = :state,
           concentration_mg_per_ml = COALESCE(:concentration, concentration_mg_per_ml),
           volume_ml = COALESCE(:volume, volume_ml),
           reconstituted_on = COALESCE(CAST(:reconstitutedOn AS date), reconstituted_on),
           expires_on = CASE WHEN :setExpiry THEN CAST(:expiresOn AS date) ELSE expires_on END,
           finished_at = COALESCE(:finishedAt, finished_at)
         WHERE id = :id`,
        {
          id,
          state: change.state,
          concentration: change.concentrationMgPerMl ?? null,
          volume: change.volumeMl ?? null,
          reconstitutedOn: change.reconstitutedOn ?? null,
          setExpiry: change.expiresOn !== undefined,
          expiresOn: change.expiresOn ?? null,
          finishedAt: change.finishedAt ?? null,
        },
      );
      await entries.reduce(async (previous, entry) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at)
           VALUES (:id, :groupId, :itemId, :quantityMg, :kind, :at)`,
          { ...entry, groupId },
        );
      }, Promise.resolve());
    }));
  }

  async label(groupId: string, id: string, label: ItemLabel): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'UPDATE inventory_items SET nickname = :nickname, batch = :batch WHERE id = :id',
      { id, ...label },
    ));
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #record(row: ItemRow): InventoryRecord {
    const totalMg = Number(row.total_mg);
    return {
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      quantityMode: row.quantity_mode,
      state: row.state,
      totalMg,
      remainingMg: totalMg - Number(row.used_mg),
      concentrationMgPerMl: number(row.concentration_mg_per_ml),
      volumeMl: number(row.volume_ml),
      needsReconstitution: row.needs_reconstitution,
      reconstitutedOn: day(row.reconstituted_on),
      reconstitutedShelfDays: row.reconstituted_shelf_days,
      expiresOn: day(row.expires_on),
      nickname: row.nickname,
      batch: row.batch,
      createdAt: new Date(row.created_at),
      finishedAt: row.finished_at ? new Date(row.finished_at) : null,
    };
  }
}
