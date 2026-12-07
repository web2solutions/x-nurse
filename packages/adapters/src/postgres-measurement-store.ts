import type { MeasurementField, MeasurementPatch } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

/** The stored measurement row: the ten fields plus the manual body-fat reading. */
export type MeasurementRecord = {
  readonly values: MeasurementPatch;
  readonly manualBodyFatPercent: number | null;
};

/** A measurement row with its local day, for the export (008/FR-019). */
export type MeasurementDayRecord = MeasurementRecord & { readonly localDay: string };

type MeasurementRow = Record<string, string | number | boolean | Date | null>;

const dayOf = (value: string | Date): string => (
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
);

const columns: Record<MeasurementField, string> = {
  waistCm: 'waist_cm',
  neckCm: 'neck_cm',
  hipCm: 'hip_cm',
  chestMm: 'chest_mm',
  midaxillaryMm: 'midaxillary_mm',
  tricepsMm: 'triceps_mm',
  subscapularMm: 'subscapular_mm',
  abdomenMm: 'abdomen_mm',
  suprailiacMm: 'suprailiac_mm',
  thighMm: 'thigh_mm',
};

const fields = Object.keys(columns) as MeasurementField[];

/**
 * One measurement row per member per local day on Postgres (008/T-102, FR-009). Empty
 * fields stay empty; the domain Measurement refuses an out-of-range value before this
 * store is reached. The manual body-fat reading rides on the same row: the member enters
 * it where they take the measurements.
 */
export default class PostgresMeasurementStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** Every stored day of the member, for the portability export (008/FR-019). */
  async exportRows(memberId: string): Promise<MeasurementDayRecord[]> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT local_day, ${fields.map((field) => columns[field]).join(', ')},
         manual_body_fat_percent
       FROM measurements WHERE account_id = :memberId ORDER BY local_day`,
      { memberId },
    )) as unknown as MeasurementRow[];
    return rows.map((row) => PostgresMeasurementStore.#dayRecord(row));
  }

  static #dayRecord(row: MeasurementRow): MeasurementDayRecord {
    const values: Record<string, number | null> = {};
    fields.forEach((field) => {
      const value = row[columns[field]];
      values[field] = value === null || value === undefined ? null : Number(value);
    });
    const manual = row.manual_body_fat_percent;
    return {
      localDay: dayOf(row.local_day as string | Date),
      values: values as MeasurementPatch,
      manualBodyFatPercent: manual === null || manual === undefined ? null : Number(manual),
    };
  }

  async read(memberId: string, localDay: string): Promise<MeasurementRecord | null> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT ${fields.map((field) => columns[field]).join(', ')}, manual_body_fat_percent
       FROM measurements WHERE account_id = :memberId AND local_day = :localDay`,
      { memberId, localDay },
    )) as unknown as MeasurementRow[];
    const row = rows[0];
    if (!row) {
      return null;
    }
    const values: Record<string, number | null> = {};
    fields.forEach((field) => {
      const value = row[columns[field]];
      values[field] = value === null || value === undefined ? null : Number(value);
    });
    const manual = row.manual_body_fat_percent;
    return {
      values: values as MeasurementPatch,
      manualBodyFatPercent: manual === null || manual === undefined ? null : Number(manual),
    };
  }

  async save(
    memberId: string,
    localDay: string,
    record: MeasurementRecord,
  ): Promise<void> {
    const replacements: Record<string, unknown> = {
      memberId,
      localDay,
      manual: record.manualBodyFatPercent,
    };
    fields.forEach((field) => {
      replacements[columns[field]] = record.values[field] ?? null;
    });
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO measurements
         (account_id, local_day, ${fields.map((field) => columns[field]).join(', ')},
          manual_body_fat_percent)
       VALUES
         (:memberId, :localDay, ${fields.map((field) => `:${columns[field]}`).join(', ')}, :manual)
       ON CONFLICT (account_id, local_day) DO UPDATE SET
         ${fields.map((field) => `${columns[field]} = EXCLUDED.${columns[field]}`).join(', ')},
         manual_body_fat_percent = EXCLUDED.manual_body_fat_percent`,
      replacements,
    ));
  }

  /** Deletes only this member's rows; the group survives (008/AC-015.7). */
  async purge(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM measurements WHERE account_id = :memberId',
      { memberId },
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
}
