import type { WeightStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

function dayText(value: unknown): string {
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, '0');
    const day = String(value.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

/** The spec 001 weight row: one per account and local day (007/FR-007). */
export default class PostgresWeightStore implements WeightStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async upsert(memberId: string, localDay: string, weightKg: number, at: Date): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO weight_records (account_id, local_day, weight_kg, updated_at)
       VALUES (:memberId, :localDay, :weightKg, :at)
       ON CONFLICT (account_id, local_day) DO UPDATE SET weight_kg = EXCLUDED.weight_kg,
         updated_at = EXCLUDED.updated_at`,
      {
        memberId, localDay, weightKg, at,
      },
    ));
  }

  async read(memberId: string, localDay: string): Promise<number | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'SELECT weight_kg FROM weight_records WHERE account_id = :memberId AND local_day = :localDay',
      { memberId, localDay },
    )) as unknown as { weight_kg: string }[];
    const row = rows[0];
    return row ? Number(row.weight_kg) : null;
  }

  /** The weight of the local day, else the latest earlier record (008/FR-005). */
  async latestUpTo(memberId: string, localDay: string): Promise<number | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT weight_kg FROM weight_records
       WHERE account_id = :memberId AND local_day <= :localDay
       ORDER BY local_day DESC
       LIMIT 1`,
      { memberId, localDay },
    )) as unknown as { weight_kg: string }[];
    const row = rows[0];
    return row ? Number(row.weight_kg) : null;
  }

  /** The latest record up to the day, including which day it was written (XNU-120). */
  async latestReading(
    memberId: string,
    localDay: string,
  ): Promise<{ weightKg: number; localDay: string } | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT weight_kg, local_day FROM weight_records
       WHERE account_id = :memberId AND local_day <= :localDay
       ORDER BY local_day DESC
       LIMIT 1`,
      { memberId, localDay },
    )) as unknown as { weight_kg: string; local_day: string }[];
    const row = rows[0];
    return row ? { weightKg: Number(row.weight_kg), localDay: dayText(row.local_day) } : null;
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
