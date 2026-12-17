import type { WeightHistoryPort, WeightReading, WeightStore } from '@x-nurse/application';
import type { WeightPoint } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

/**
 * The weights of training and of progress together (014/FR-007). The group scope that
 * withAccount sets opens the progress rows; the join keeps only the caller's own member.
 */
const allReadings = `(
  SELECT weight_kg, local_day, updated_at, 'training' AS source
  FROM weight_records WHERE account_id = :memberId
  UNION ALL
  SELECT w.weight_kg, w.local_day, w.updated_at, 'progress' AS source
  FROM member_weights w JOIN members m ON m.id = w.member_id
  WHERE m.account_id = :memberId
) readings`;

/** The spec 001 weight row: one per account and local day (007/FR-007). */
export default class PostgresWeightStore implements WeightStore, WeightHistoryPort {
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

  /**
   * The latest record up to the day (008/FR-005), from training or from progress (014/FR-007).
   * On the same day the one saved last wins.
   */
  async latestReading(memberId: string, localDay: string): Promise<WeightReading | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT weight_kg, to_char(local_day, 'YYYY-MM-DD') AS local_day, source
       FROM ${allReadings}
       WHERE local_day <= :localDay
       ORDER BY readings.local_day DESC, updated_at DESC
       LIMIT 1`,
      { memberId, localDay },
    )) as { weight_kg: string; local_day: string; source: WeightReading['source'] }[];
    const row = rows[0];
    return row
      ? { weightKg: Number(row.weight_kg), localDay: row.local_day, source: row.source }
      : null;
  }

  async readings(memberId: string, to: string): Promise<WeightPoint[]> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT DISTINCT ON (readings.local_day)
              weight_kg, to_char(local_day, 'YYYY-MM-DD') AS day
       FROM ${allReadings}
       WHERE local_day <= :to
       ORDER BY readings.local_day, updated_at DESC`,
      { memberId, to },
    )) as { weight_kg: string; day: string }[];
    return rows.map((row) => ({ localDay: row.day, weightKg: Number(row.weight_kg) }));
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
