import type {
  ClosedMeal, MealKey, PlanAdherence, PlanItem, PlanOutcome, PlanPortion, PlanStore,
} from '@x-nurse/application';
import type { DiaryEntry, MealSlot } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';
import type PostgresDiaryStore from './postgres-diary-store';

type ItemRow = {
  id: string;
  day: string;
  meal_slot: MealSlot;
  food_id: string | null;
  own_food_id: string | null;
  food_name: string;
  grams: string;
};

type OutcomeRow = { day: string; meal_slot: MealSlot; outcome: PlanOutcome };

type TickRow = { week_start: string; food_key: string };

/** Everything the export of the plan holds (014/FR-048). */
export type PlanRows = {
  readonly items: readonly PlanItem[];
  readonly outcomes: readonly ClosedMeal[];
  readonly shopping: readonly { readonly weekStart: string; readonly foodKey: string }[];
};

const itemColumns = `id, to_char(local_day, 'YYYY-MM-DD') AS day, meal_slot, food_id, own_food_id,
  food_name, grams`;

const inRange = 'account_id = :memberId AND local_day BETWEEN :from AND :to';

const oneMeal = 'account_id = :memberId AND local_day = :localDay AND meal_slot = :mealSlot';

const outcomeOf = (row: OutcomeRow): ClosedMeal => ({
  localDay: row.day, mealSlot: row.meal_slot, outcome: row.outcome,
});

/**
 * The plan of one account on Postgres (014/FR-041 to FR-044, FR-048), read and written as
 * app_customer under the forced account policy.
 */
export default class PostgresPlanStore implements PlanStore {
  readonly #sequelize: Sequelize;

  readonly #diary: PostgresDiaryStore;

  constructor(sequelize: Sequelize, diary: PostgresDiaryStore) {
    this.#sequelize = sequelize;
    this.#diary = diary;
  }

  async items(memberId: string, from: string, to: string): Promise<PlanItem[]> {
    return this.#items(memberId, inRange, { from, to });
  }

  async closed(memberId: string, from: string, to: string): Promise<ClosedMeal[]> {
    const rows = await this.#query<OutcomeRow>(
      memberId,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, meal_slot, outcome
       FROM plan_outcomes WHERE ${inRange}`,
      { from, to },
    );
    return rows.map(outcomeOf);
  }

  async replace(
    memberId: string,
    meals: readonly MealKey[],
    items: readonly PlanItem[],
    expected?: readonly PlanPortion[],
  ): Promise<'written' | 'closed' | 'changed'> {
    return this.#locked(memberId, async (transaction) => {
      const keys = JSON.stringify(meals);
      const named = `(local_day, meal_slot) IN (
        SELECT (meal->>'localDay')::date, meal->>'mealSlot'
        FROM jsonb_array_elements(CAST(:keys AS jsonb)) AS meal)`;
      const closed = await this.#run(
        transaction,
        `SELECT 1 FROM plan_outcomes WHERE account_id = :memberId AND ${named} LIMIT 1`,
        { memberId, keys },
      );
      if (closed.length > 0) {
        return 'closed';
      }
      if (expected !== undefined
        && !await this.#holds(transaction, named, { memberId, keys }, expected)) {
        return 'changed';
      }
      await this.#run(
        transaction,
        `DELETE FROM plan_items WHERE account_id = :memberId AND ${named}`,
        { memberId, keys },
      );
      await items.reduce(async (previous, item, position) => {
        await previous;
        await this.#run(
          transaction,
          `INSERT INTO plan_items (id, account_id, local_day, meal_slot, position, food_id,
                                   own_food_id, food_name, grams)
           VALUES (:id, :memberId, :localDay, :mealSlot, :position, :foodId, :ownFoodId,
                   :foodName, :grams)`,
          { ...item, memberId, position },
        );
      }, Promise.resolve());
      return 'written';
    });
  }

  /**
   * It takes no advisory lock: one statement checks that every meal is open and writes. A meal
   * closed at the same moment keeps in the diary what was eaten, and adherence counts meals, not
   * grams, so neither depends on which of the two came first.
   */
  async setGrams(
    memberId: string,
    localDay: string,
    portions: readonly PlanPortion[],
    expected?: readonly PlanPortion[],
  ): Promise<boolean> {
    const rows = await withAccount(this.#sequelize, memberId, async (transaction) => {
      const ids = JSON.stringify(expected?.map(({ id }) => id));
      const named = `local_day = :localDay
        AND id IN (SELECT value::uuid FROM jsonb_array_elements_text(CAST(:ids AS jsonb)))`;
      if (expected !== undefined
        && !await this.#holds(transaction, named, { memberId, localDay, ids }, expected)) {
        return [];
      }
      return this.#run(
        transaction,
        `WITH changed AS (
         SELECT (portion->>'id')::uuid AS id, (portion->>'grams')::numeric AS grams
         FROM jsonb_array_elements(CAST(:portions AS jsonb)) AS portion
       )
       UPDATE plan_items SET grams = changed.grams FROM changed
       WHERE plan_items.id = changed.id AND account_id = :memberId AND local_day = :localDay
         AND (SELECT count(*) FROM changed) = (
           SELECT count(*) FROM plan_items found JOIN changed wanted ON wanted.id = found.id
           WHERE found.account_id = :memberId AND found.local_day = :localDay
             AND NOT EXISTS (SELECT 1 FROM plan_outcomes closed
               WHERE closed.account_id = found.account_id AND closed.local_day = found.local_day
                 AND closed.meal_slot = found.meal_slot))
       RETURNING plan_items.id`,
        { memberId, localDay, portions: JSON.stringify(portions) },
      );
    });
    return rows.length > 0;
  }

  async close(
    memberId: string,
    meal: ClosedMeal,
    entries: readonly DiaryEntry[],
  ): Promise<boolean> {
    return this.#locked(memberId, async (transaction) => {
      const closed = await this.#run(
        transaction,
        `SELECT 1 FROM plan_outcomes WHERE ${oneMeal}`,
        { memberId, ...meal },
      );
      if (closed.length > 0) {
        return false;
      }
      const ids = await this.#diary.appendIn(transaction, entries);
      await this.#run(
        transaction,
        `INSERT INTO plan_outcomes (account_id, local_day, meal_slot, outcome, entry_ids)
         VALUES (:memberId, :localDay, :mealSlot, :outcome, CAST(:ids AS jsonb))`,
        { memberId, ...meal, ids: JSON.stringify(ids) },
      );
      return true;
    });
  }

  async reopen(memberId: string, meal: MealKey): Promise<boolean> {
    return this.#locked(memberId, async (transaction) => {
      const reopened = await this.#run(
        transaction,
        `WITH reopened AS (DELETE FROM plan_outcomes WHERE ${oneMeal} RETURNING entry_ids),
         removed AS (
           DELETE FROM diary_entries WHERE account_id = :memberId AND id IN (
             SELECT written::uuid FROM reopened, jsonb_array_elements_text(entry_ids) AS written)
         )
         SELECT 1 FROM reopened`,
        { memberId, ...meal },
      );
      return reopened.length > 0;
    });
  }

  async adherence(memberId: string, from: string, to: string): Promise<PlanAdherence> {
    const rows = await this.#query<{ planned: string; eaten: string }>(
      memberId,
      `SELECT count(*) AS planned, count(*) FILTER (WHERE outcome = 'eaten') AS eaten
       FROM (SELECT DISTINCT account_id, local_day, meal_slot FROM plan_items
             WHERE ${inRange}) meals
       LEFT JOIN plan_outcomes USING (account_id, local_day, meal_slot)`,
      { from, to },
    );
    return { planned: Number(rows[0]!.planned), eaten: Number(rows[0]!.eaten) };
  }

  async ticks(memberId: string, weekStart: string): Promise<Set<string>> {
    const rows = await this.#query<{ food_key: string }>(
      memberId,
      'SELECT food_key FROM shopping_ticks WHERE account_id = :memberId AND week_start = :weekStart',
      { weekStart },
    );
    return new Set(rows.map((row) => row.food_key));
  }

  async tick(memberId: string, weekStart: string, key: string, ticked: boolean): Promise<void> {
    await this.#query(
      memberId,
      ticked
        ? `INSERT INTO shopping_ticks (account_id, week_start, food_key)
           VALUES (:memberId, :weekStart, :key) ON CONFLICT DO NOTHING`
        : `DELETE FROM shopping_ticks
           WHERE account_id = :memberId AND week_start = :weekStart AND food_key = :key`,
      { weekStart, key },
    );
  }

  async exportRows(memberId: string): Promise<PlanRows> {
    const items = await this.#items(memberId, 'account_id = :memberId', {});
    const outcomes = await this.#query<OutcomeRow>(
      memberId,
      `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, meal_slot, outcome
       FROM plan_outcomes WHERE account_id = :memberId ORDER BY local_day, created_at`,
    );
    const ticks = await this.#query<TickRow>(
      memberId,
      `SELECT to_char(week_start, 'YYYY-MM-DD') AS week_start, food_key
       FROM shopping_ticks WHERE account_id = :memberId ORDER BY week_start, food_key`,
    );
    return {
      items,
      outcomes: outcomes.map(outcomeOf),
      shopping: ticks.map((row) => ({ weekStart: row.week_start, foodKey: row.food_key })),
    };
  }

  async purge(memberId: string): Promise<void> {
    await ['shopping_ticks', 'plan_outcomes', 'plan_items'].reduce(async (previous, table) => {
      await previous;
      await this.#query(memberId, `DELETE FROM ${table} WHERE account_id = :memberId`);
    }, Promise.resolve());
  }

  async #items(
    memberId: string,
    where: string,
    replacements: Record<string, unknown>,
  ): Promise<PlanItem[]> {
    const rows = await this.#query<ItemRow>(
      memberId,
      `SELECT ${itemColumns} FROM plan_items WHERE ${where}
       ORDER BY local_day, meal_slot, position`,
      replacements,
    );
    return rows.map((row) => ({
      id: row.id,
      localDay: row.day,
      mealSlot: row.meal_slot,
      foodId: row.food_id,
      ownFoodId: row.own_food_id,
      foodName: row.food_name,
      grams: Number(row.grams),
    }));
  }

  /**
   * Whether these foods are exactly the expected ones. The rows stay locked until the write that
   * follows ends, because setGrams changes them without the lock of the account.
   */
  async #holds(
    transaction: Transaction,
    where: string,
    replacements: Record<string, unknown>,
    expected: readonly PlanPortion[],
  ): Promise<boolean> {
    const held = await this.#run<{ id: string; grams: string }>(
      transaction,
      `SELECT id, grams FROM plan_items WHERE account_id = :memberId AND ${where}
       ORDER BY id FOR UPDATE`,
      replacements,
    );
    const grams = new Map(expected.map((one) => [one.id, one.grams.toFixed(3)]));
    return held.length === grams.size
      && held.every((row) => grams.get(row.id) === Number(row.grams).toFixed(3));
  }

  /** One plan write of an account at a time, so closing and changing a meal never cross. */
  async #locked<Result>(
    memberId: string,
    work: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      await this.#run(
        transaction,
        "SELECT pg_advisory_xact_lock(hashtextextended('nutrition-plan:' || :memberId, 0))",
        { memberId },
      );
      return work(transaction);
    });
  }

  async #query<Row>(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<Row[]> {
    return withAccount(this.#sequelize, memberId, (transaction) => (
      this.#run<Row>(transaction, sql, { ...replacements, memberId })
    ));
  }

  async #run<Row>(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<Row[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as Row[];
  }
}
