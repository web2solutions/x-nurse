import { randomUUID } from 'node:crypto';
import type {
  DayDiaryStore, DiaryEntryStore, FoodRef, LoggedEntry, RecentFoodStore,
} from '@x-nurse/application';
import { DiaryEntry, type LoggedNutrientValues, type MealSlot } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type DiaryRow = {
  id: string;
  account_id: string;
  local_day: string | Date;
  food_id: string | null;
  own_food_id: string | null;
  food_name: string | null;
  grams: string;
  nutrients: Record<string, number | null> | string;
  meal_slot: MealSlot | null;
  eaten_at: string | null;
  category: string | null;
  glycemic_index: string | null;
};

/** What a member may change in an entry; an absent key stays as it is (014/FR-001). */
export type DiaryEdit = {
  readonly grams?: number;
  readonly mealSlot?: MealSlot | null;
  readonly eatenAt?: string | null;
};

const columns = `id, account_id, to_char(local_day, 'YYYY-MM-DD') AS local_day, food_id, own_food_id,
  food_name, grams, nutrients, meal_slot, to_char(eaten_at, 'HH24:MI') AS eaten_at,
  (SELECT category FROM foods WHERE foods.id = diary_entries.food_id) AS category,
  (SELECT glycemic_index FROM foods
   WHERE foods.id = diary_entries.food_id) AS glycemic_index`;

/** Entries with a time come first in their order; the others keep the order of logging. */
const dayOrder = 'eaten_at NULLS LAST, created_at, id';

const nutrientsOf = (value: DiaryRow['nutrients']): LoggedNutrientValues => (
  typeof value === 'string' ? JSON.parse(value) as LoggedNutrientValues : value
);

/**
 * The member diary on Postgres (008/T-102, FR-003; 014/FR-001 to FR-004). Every read and
 * write runs as app_customer scoped to the account, so the account policy and the owner
 * share policy of 008/T-101 apply together. Editing grams re-scales the stored snapshot by
 * the same ratio, so a later catalog edit still cannot rewrite the meal.
 */
export default class PostgresDiaryStore implements
  DiaryEntryStore, DayDiaryStore, RecentFoodStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** Saves the entries of one member in one transaction and answers their ids (014/FR-002). */
  async append(entries: readonly DiaryEntry[]): Promise<string[]> {
    const first = entries[0];
    if (first === undefined) {
      return [];
    }
    return withAccount(this.#sequelize, first.memberId, (transaction) => (
      this.appendIn(transaction, entries)
    ));
  }

  /** Saves inside a transaction already scoped to the member of the entries. */
  async appendIn(transaction: Transaction, entries: readonly DiaryEntry[]): Promise<string[]> {
    return entries.reduce<Promise<string[]>>(async (previous, entry, index) => {
      const ids = await previous;
      const id = randomUUID();
      // now() is one value per transaction and a clock may tick slower than the writes, so the
      // position in the meal keeps the order.
      await this.#query(
        transaction,
        `INSERT INTO diary_entries
           (id, account_id, local_day, food_id, own_food_id, food_name, grams, nutrients,
            meal_slot, eaten_at, created_at)
         VALUES (:id, :memberId, :localDay, :foodId, :ownFoodId, :foodName, :grams,
                 :nutrients, :mealSlot, :eatenAt,
                 clock_timestamp() + :index * interval '1 microsecond')`,
        {
          id,
          memberId: entry.memberId,
          localDay: entry.localDay,
          foodId: entry.foodId,
          ownFoodId: entry.ownFoodId,
          foodName: entry.foodName,
          grams: entry.grams,
          nutrients: JSON.stringify(entry.snapshot()),
          mealSlot: entry.mealSlot,
          eatenAt: entry.eatenAt,
          index,
        },
      );
      return [...ids, id];
    }, Promise.resolve([]));
  }

  /**
   * The day's entries with ids (008/FR-003). The owner share path of 008/FR-015 reads here
   * too: the controller proves the group and the share flag first, then reads scoped to the
   * member's own account, so the shared policy never leaks rows on its own.
   */
  async listRows(memberId: string, localDay: string): Promise<LoggedEntry[]> {
    return this.#read(
      memberId,
      `SELECT ${columns} FROM diary_entries
       WHERE account_id = :memberId AND local_day = :localDay ORDER BY ${dayOrder}`,
      { memberId, localDay },
    );
  }

  /** The energy of each day that has an entry; a day with none is absent (014/FR-028). */
  async caloriesByDay(memberId: string, from: string, to: string): Promise<Map<string, number>> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day,
              round(sum(COALESCE((nutrients->>'calories')::numeric, 0))) AS calories
       FROM diary_entries
       WHERE account_id = :memberId AND local_day BETWEEN :from AND :to
       GROUP BY local_day`,
      { memberId, from, to },
    )) as { day: string; calories: string }[];
    return new Map(rows.map((row) => [row.day, Number(row.calories)]));
  }

  async previousMeals(
    memberId: string,
    localDay: string,
  ): Promise<Partial<Record<MealSlot, string>>> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT meal_slot, to_char(max(local_day), 'YYYY-MM-DD') AS day
       FROM diary_entries
       WHERE account_id = :memberId AND local_day < :localDay AND meal_slot IS NOT NULL
       GROUP BY meal_slot`,
      { memberId, localDay },
    )) as { meal_slot: MealSlot; day: string }[];
    return Object.fromEntries(rows.map((row) => [row.meal_slot, row.day]));
  }

  async recentFoods(memberId: string, limit: number): Promise<(FoodRef & { grams: number })[]> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      `SELECT food_id, own_food_id, grams FROM (
         SELECT DISTINCT ON (COALESCE(food_id, own_food_id))
                food_id, own_food_id, grams, created_at
         FROM diary_entries
         WHERE account_id = :memberId AND COALESCE(food_id, own_food_id) IS NOT NULL
         ORDER BY COALESCE(food_id, own_food_id), created_at DESC
       ) latest
       ORDER BY created_at DESC LIMIT :limit`,
      { memberId, limit },
    )) as Pick<DiaryRow, 'food_id' | 'own_food_id' | 'grams'>[];
    return rows.map((row) => ({
      foodId: row.food_id, ownFoodId: row.own_food_id, grams: Number(row.grams),
    }));
  }

  /** Changes the portion, the meal, or the time; new grams re-scale the snapshot. */
  async edit(memberId: string, entryId: string, edit: DiaryEdit): Promise<LoggedEntry | null> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        `SELECT ${columns} FROM diary_entries WHERE id = :entryId AND account_id = :memberId
         FOR UPDATE`,
        { entryId, memberId },
      ) as DiaryRow[];
      const row = rows[0];
      if (!row) {
        return null;
      }
      const ratio = (edit.grams ?? Number(row.grams)) / Number(row.grams);
      const nutrients = Object.fromEntries(
        Object.entries(nutrientsOf(row.nutrients))
          .map(([key, value]) => [key, value === null ? null : value * ratio]),
      );
      const next: DiaryRow = {
        ...row,
        grams: String(edit.grams ?? row.grams),
        nutrients,
        meal_slot: edit.mealSlot === undefined ? row.meal_slot : edit.mealSlot,
        eaten_at: edit.eatenAt === undefined ? row.eaten_at : edit.eatenAt,
      };
      await this.#query(
        transaction,
        `UPDATE diary_entries SET grams = :grams, nutrients = :nutrients,
           meal_slot = :mealSlot, eaten_at = :eatenAt WHERE id = :entryId`,
        {
          entryId,
          grams: next.grams,
          nutrients: JSON.stringify(nutrients),
          mealSlot: next.meal_slot,
          eatenAt: next.eaten_at,
        },
      );
      return PostgresDiaryStore.#record(next);
    });
  }

  async deleteEntry(memberId: string, entryId: string): Promise<boolean> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        'DELETE FROM diary_entries WHERE id = :entryId AND account_id = :memberId RETURNING id',
        { entryId, memberId },
      );
      return rows.length === 1;
    });
  }

  /** Every row of the member, for the export of 001/FR-049 and 002/FR-031 (008/FR-015). */
  async exportRows(memberId: string): Promise<LoggedEntry[]> {
    return this.#read(
      memberId,
      `SELECT ${columns} FROM diary_entries WHERE account_id = :memberId
       ORDER BY local_day, ${dayOrder}`,
      { memberId },
    );
  }

  /** Deletes only this member's rows; the group survives (008/AC-015.7). */
  async purge(memberId: string): Promise<void> {
    await withAccount(this.#sequelize, memberId, (transaction) => this.#query(
      transaction,
      'DELETE FROM diary_entries WHERE account_id = :memberId',
      { memberId },
    ));
  }

  async #read(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<LoggedEntry[]> {
    const rows = await withAccount(this.#sequelize, memberId, (transaction) => (
      this.#query(transaction, sql, replacements)
    )) as DiaryRow[];
    return rows.map(PostgresDiaryStore.#record);
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #record(row: DiaryRow): LoggedEntry {
    return {
      id: row.id,
      category: row.category,
      glycemicIndex: row.glycemic_index === null ? null : Number(row.glycemic_index),
      entry: DiaryEntry.restore({
        memberId: row.account_id,
        localDay: String(row.local_day),
        foodId: row.food_id,
        ownFoodId: row.own_food_id,
        foodName: row.food_name,
        grams: Number(row.grams),
        nutrients: nutrientsOf(row.nutrients),
        mealSlot: row.meal_slot,
        eatenAt: row.eaten_at,
      }),
    };
  }
}
