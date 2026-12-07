import { randomUUID } from 'node:crypto';
import type { DiaryEntryStore } from '@x-nurse/application';
import { DiaryEntry, type NutrientValues } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type DiaryRow = {
  id: string;
  account_id: string;
  local_day: string | Date;
  food_id: string;
  grams: string;
  nutrients: Record<string, number | null> | string;
  created_at: string | Date;
};

/** One diary row with its database id, for the edit and delete routes (008/FR-003). */
export type DiaryRowRecord = {
  readonly id: string;
  readonly entry: DiaryEntry;
  readonly foodId: string;
};

const dayOf = (value: string | Date): string => (
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
);

const nutrientsOf = (value: DiaryRow['nutrients']): Record<string, number | null> => (
  typeof value === 'string' ? JSON.parse(value) as Record<string, number | null> : value
);

const restore = (row: DiaryRow): DiaryEntry => DiaryEntry.restore({
  memberId: row.account_id,
  localDay: dayOf(row.local_day),
  foodId: row.food_id,
  grams: Number(row.grams),
  nutrients: nutrientsOf(row.nutrients) as NutrientValues,
});

/**
 * The member diary on Postgres (008/T-102, FR-003). Every read and write runs as
 * app_customer scoped to the account, so the account policy and the owner share policy
 * of 008/T-101 apply together. Editing grams re-scales the stored snapshot by the same
 * ratio, so a later catalog edit still cannot rewrite the meal.
 */
export default class PostgresDiaryStore implements DiaryEntryStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** The port writes the entry; the id answer lives on `appendRow` for the route. */
  async append(entry: DiaryEntry): Promise<void> {
    await this.appendRow(entry);
  }

  /** Saves the entry and answers its database id (008/FR-003). */
  async appendRow(entry: DiaryEntry): Promise<string> {
    const id = randomUUID();
    await withAccount(this.#sequelize, entry.memberId, (transaction) => this.#query(
      transaction,
      `INSERT INTO diary_entries (id, account_id, local_day, food_id, grams, nutrients)
       VALUES (:id, :memberId, :localDay, :foodId, :grams, :nutrients)`,
      {
        id,
        memberId: entry.memberId,
        localDay: entry.localDay,
        foodId: entry.foodId,
        grams: entry.grams,
        nutrients: JSON.stringify(entry.snapshot()),
      },
    ));
    return id;
  }

  async list(memberId: string, localDay: string): Promise<DiaryEntry[]> {
    return (await this.#rows(memberId, localDay)).map((row) => row.entry);
  }

  /** The day's rows with ids, for the screen that edits and deletes (008/FR-003). */
  async listRows(memberId: string, localDay: string): Promise<DiaryRowRecord[]> {
    return this.#rows(memberId, localDay);
  }

  /**
   * The owner share path (008/FR-015): the controller proves the group and the share
   * flag first, then reads scoped to the member's own account, exactly like the shared
   * sessions of 007/FR-011 — the shared RLS policy never leaks rows on its own.
   */
  async sharedRows(memberId: string, localDay: string): Promise<DiaryRowRecord[]> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT id, account_id, local_day, food_id, grams, nutrients, created_at
         FROM diary_entries
         WHERE account_id = :memberId AND local_day = :localDay
         ORDER BY created_at`,
        { memberId, localDay },
      ) as unknown as DiaryRow[];
      return rows.map(PostgresDiaryStore.#record);
    });
  }

  /** Re-scales the stored snapshot to the new grams (008/FR-003). */
  async updateGrams(
    memberId: string,
    entryId: string,
    grams: number,
  ): Promise<DiaryRowRecord | null> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT id, account_id, local_day, food_id, grams, nutrients, created_at
         FROM diary_entries WHERE id = :entryId`,
        { entryId },
      ) as unknown as DiaryRow[];
      const row = rows[0];
      if (!row) {
        return null;
      }
      const ratio = grams / Number(row.grams);
      const scaled = Object.fromEntries(
        Object.entries(nutrientsOf(row.nutrients))
          .map(([key, value]) => [key, value === null ? null : value * ratio]),
      ) as NutrientValues;
      await this.#query(
        transaction,
        'UPDATE diary_entries SET grams = :grams, nutrients = :nutrients WHERE id = :entryId',
        { entryId, grams, nutrients: JSON.stringify(scaled) },
      );
      return PostgresDiaryStore.#record({
        ...row,
        grams: String(grams),
        nutrients: scaled,
      });
    });
  }

  async deleteEntry(memberId: string, entryId: string): Promise<boolean> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        'DELETE FROM diary_entries WHERE id = :entryId RETURNING id',
        { entryId },
      ) as unknown as { id: string }[];
      return rows.length === 1;
    });
  }

  /** Every row of the member, for the export of 001/FR-049 and 002/FR-031 (008/FR-015). */
  async exportRows(memberId: string): Promise<DiaryRowRecord[]> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT id, account_id, local_day, food_id, grams, nutrients, created_at
         FROM diary_entries ORDER BY local_day, created_at`,
        {},
      ) as unknown as DiaryRow[];
      return rows.map(PostgresDiaryStore.#record);
    });
  }

  /** Deletes only this member's rows; the group survives (008/AC-015.7). */
  async purge(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM diary_entries WHERE account_id = :memberId',
      { memberId },
    ));
  }

  async #rows(memberId: string, localDay: string): Promise<DiaryRowRecord[]> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT id, account_id, local_day, food_id, grams, nutrients, created_at
         FROM diary_entries
         WHERE account_id = :memberId AND local_day = :localDay
         ORDER BY created_at`,
        { memberId, localDay },
      ) as unknown as DiaryRow[];
      return rows.map(PostgresDiaryStore.#record);
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #record(row: DiaryRow): DiaryRowRecord {
    return { id: row.id, entry: restore(row), foodId: row.food_id };
  }
}
