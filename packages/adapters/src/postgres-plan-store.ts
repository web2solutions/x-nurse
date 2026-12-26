import type {
  ClosedMeal, DishRef, MealKey, PlanAdherence, PlanContents, PlanItem, PlannedDish, PlanOutcome,
  PlanPortion, PlanStore, WeekFillStore,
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

type DishRow = {
  day: string;
  meal_slot: MealSlot;
  name: string;
  recipe_id: string | null;
  saved_meal_id: string | null;
  scale: string;
  fill_id: string | null;
};

type TickRow = { week_start: string; food_key: string };

/** Everything the export of the plan holds (014/FR-048). */
export type PlanRows = {
  readonly items: readonly PlanItem[];
  readonly outcomes: readonly ClosedMeal[];
  readonly dishes: readonly PlannedDish[];
  readonly shopping: readonly { readonly weekStart: string; readonly foodKey: string }[];
};

const itemColumns = `id, to_char(local_day, 'YYYY-MM-DD') AS day, meal_slot, food_id, own_food_id,
  food_name, grams`;

const inRange = 'account_id = :memberId AND local_day BETWEEN :from AND :to';

const oneMeal = 'account_id = :memberId AND local_day = :localDay AND meal_slot = :mealSlot';

const dishColumns = `to_char(local_day, 'YYYY-MM-DD') AS day, meal_slot, name, recipe_id,
  saved_meal_id, scale, fill_id`;

/** The meals of a JSON list, in the parameter `keys`. */
const inMeals = `(local_day, meal_slot) IN (
  SELECT (meal->>'localDay')::date, meal->>'mealSlot'
  FROM jsonb_array_elements(CAST(:keys AS jsonb)) AS meal)`;

const itemOf = (row: ItemRow): PlanItem => ({
  id: row.id,
  localDay: row.day,
  mealSlot: row.meal_slot,
  foodId: row.food_id,
  ownFoodId: row.own_food_id,
  foodName: row.food_name,
  grams: Number(row.grams),
});

const dishOf = (row: DishRow): PlannedDish => ({
  localDay: row.day,
  mealSlot: row.meal_slot,
  name: row.name,
  recipeId: row.recipe_id,
  savedMealId: row.saved_meal_id,
  scale: Number(row.scale),
  fillId: row.fill_id,
});

const outcomeOf = (row: OutcomeRow): ClosedMeal => ({
  localDay: row.day, mealSlot: row.meal_slot, outcome: row.outcome,
});

/**
 * The plan of one account on Postgres (014/FR-041 to FR-044, FR-048), read and written as
 * app_customer under the forced account policy.
 */
export default class PostgresPlanStore implements PlanStore, WeekFillStore {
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

  async dishes(memberId: string, from: string, to: string): Promise<PlannedDish[]> {
    return this.#dishes(memberId, inRange, { from, to });
  }

  async dishName(memberId: string, { recipeId, savedMealId }: DishRef): Promise<string | null> {
    const [row] = await this.#query<{ name: string }>(
      memberId,
      `SELECT name FROM catalog_recipes WHERE id = CAST(:recipeId AS uuid)
       UNION ALL
       SELECT name FROM saved_meals
       WHERE id = CAST(:savedMealId AS uuid) AND account_id = :memberId`,
      { recipeId, savedMealId },
    );
    return row?.name ?? null;
  }

  async replace(
    memberId: string,
    meals: readonly MealKey[],
    items: readonly PlanItem[],
    expected?: readonly PlanPortion[],
    dishes: readonly PlannedDish[] = [],
  ): Promise<'written' | 'closed' | 'changed'> {
    return this.#locked(memberId, async (transaction) => {
      const keys = JSON.stringify(meals);
      if (await this.#anyClosed(transaction, memberId, keys)) {
        return 'closed';
      }
      if (expected !== undefined
        && !await this.#holds(transaction, inMeals, { memberId, keys }, expected)) {
        return 'changed';
      }
      await this.#clear(transaction, memberId, keys);
      await this.#insert(transaction, memberId, items, dishes);
      return 'written';
    });
  }

  async overwrite(
    memberId: string,
    days: readonly string[],
    write: (source: PlanContents) => PlanContents & { readonly meals: readonly MealKey[] },
  ): Promise<PlanContents | null> {
    return this.#locked(memberId, async (transaction) => {
      const { meals, items, dishes } = write(
        await this.#contents(transaction, 'local_day IN (:days)', { memberId, days }),
      );
      const keys = JSON.stringify(meals);
      if (await this.#anyClosed(transaction, memberId, keys)) {
        return null;
      }
      const before = await this.#contents(transaction, inMeals, { memberId, keys });
      await this.#clear(transaction, memberId, keys);
      await this.#insert(transaction, memberId, items, dishes);
      return before;
    });
  }

  /**
   * Fills the meals that are still free under the lock of the plan (029/FR-023). A meal planned,
   * closed, or logged since the choice was made keeps what it has.
   */
  async fill(
    memberId: string,
    items: readonly PlanItem[],
    dishes: readonly PlannedDish[],
  ): Promise<MealKey[]> {
    return this.#locked(memberId, async (transaction) => {
      const taken = await this.#run<{ day: string; meal_slot: MealSlot }>(
        transaction,
        `SELECT to_char(local_day, 'YYYY-MM-DD') AS day, meal_slot FROM (
           SELECT account_id, local_day, meal_slot FROM plan_items
           UNION SELECT account_id, local_day, meal_slot FROM plan_outcomes
           UNION SELECT account_id, local_day, meal_slot FROM diary_entries
         ) busy WHERE account_id = :memberId AND local_day IN (:days)`,
        { memberId, days: ['0001-01-01', ...dishes.map(({ localDay }) => localDay)] },
      );
      const free = ({ localDay, mealSlot }: MealKey): boolean => (
        !taken.some((row) => row.day === localDay && row.meal_slot === mealSlot)
      );
      const kept = dishes.filter(free);
      await this.#insert(transaction, memberId, items.filter(free), kept);
      return kept.map(({ localDay, mealSlot }) => ({ localDay, mealSlot }));
    });
  }

  /** Only a meal that still belongs to the fill at the deletion leaves the plan (029/FR-023). */
  async unfill(memberId: string, fillId: string): Promise<number | null> {
    return this.#locked(memberId, async (transaction) => {
      const found = await this.#run(
        transaction,
        'SELECT 1 FROM planned_dishes WHERE account_id = :memberId AND fill_id = :fillId LIMIT 1',
        { memberId, fillId },
      );
      if (found.length === 0) {
        return null;
      }
      const cleared = await this.#run(
        transaction,
        `WITH gone AS (
           DELETE FROM planned_dishes d WHERE d.account_id = :memberId AND d.fill_id = :fillId
             AND NOT EXISTS (SELECT 1 FROM plan_outcomes o WHERE o.account_id = d.account_id
               AND o.local_day = d.local_day AND o.meal_slot = d.meal_slot)
             AND NOT EXISTS (SELECT 1 FROM diary_entries e WHERE e.account_id = d.account_id
               AND e.local_day = d.local_day AND e.meal_slot = d.meal_slot)
           RETURNING d.account_id, d.local_day, d.meal_slot
         ), emptied AS (
           DELETE FROM plan_items i USING gone WHERE i.account_id = gone.account_id
             AND i.local_day = gone.local_day AND i.meal_slot = gone.meal_slot
         )
         SELECT 1 FROM gone`,
        { memberId, fillId },
      );
      return cleared.length;
    });
  }

  async setGrams(
    memberId: string,
    localDay: string,
    portions: readonly PlanPortion[],
    expected?: readonly PlanPortion[],
  ): Promise<boolean> {
    const rows = await this.#locked(memberId, async (transaction) => {
      const ids = JSON.stringify(expected?.map(({ id }) => id));
      const named = `local_day = :localDay
        AND id IN (SELECT value::uuid FROM jsonb_array_elements_text(CAST(:ids AS jsonb)))`;
      if (expected !== undefined
        && !await this.#holds(transaction, named, { memberId, localDay, ids }, expected)) {
        return [];
      }
      const written = await this.#run<{ meal_slot: MealSlot }>(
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
       RETURNING plan_items.meal_slot`,
        { memberId, localDay, portions: JSON.stringify(portions) },
      );
      if (written.length > 0) {
        // The member made the meal their own, so undoing a fill leaves it (029/FR-023).
        await this.#run(
          transaction,
          `UPDATE planned_dishes SET fill_id = NULL
           WHERE account_id = :memberId AND local_day = :localDay AND meal_slot IN (:slots)`,
          { memberId, localDay, slots: written.map((row) => row.meal_slot) },
        );
      }
      return written;
    });
    return rows.length > 0;
  }

  async close(
    memberId: string,
    meal: ClosedMeal,
    entries: readonly DiaryEntry[],
    expected: readonly PlanPortion[],
  ): Promise<'written' | 'closed' | 'changed'> {
    return this.#locked(memberId, async (transaction) => {
      const closed = await this.#run(
        transaction,
        `SELECT 1 FROM plan_outcomes WHERE ${oneMeal}`,
        { memberId, ...meal },
      );
      if (closed.length > 0) {
        return 'closed';
      }
      if (!await this.#holds(
        transaction,
        'local_day = :localDay AND meal_slot = :mealSlot',
        { memberId, ...meal },
        expected,
      )) {
        return 'changed';
      }
      const ids = await this.#diary.appendIn(transaction, entries);
      await this.#run(
        transaction,
        `INSERT INTO plan_outcomes (account_id, local_day, meal_slot, outcome, entry_ids)
         VALUES (:memberId, :localDay, :mealSlot, :outcome, CAST(:ids AS jsonb))`,
        { memberId, ...meal, ids: JSON.stringify(ids) },
      );
      return 'written';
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
      dishes: await this.#dishes(memberId, 'account_id = :memberId', {}),
      outcomes: outcomes.map(outcomeOf),
      shopping: ticks.map((row) => ({ weekStart: row.week_start, foodKey: row.food_key })),
    };
  }

  async purge(memberId: string): Promise<void> {
    await [
      'shopping_ticks', 'plan_outcomes', 'planned_dishes', 'plan_items',
    ].reduce(async (previous, table) => {
      await previous;
      await this.#query(memberId, `DELETE FROM ${table} WHERE account_id = :memberId`);
    }, Promise.resolve());
  }

  async #insert(
    transaction: Transaction,
    memberId: string,
    items: readonly PlanItem[],
    dishes: readonly PlannedDish[],
  ): Promise<void> {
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
    await dishes.reduce(async (previous, dish) => {
      await previous;
      await this.#run(
        transaction,
        `INSERT INTO planned_dishes (account_id, local_day, meal_slot, name, recipe_id,
                                     saved_meal_id, scale, fill_id)
         VALUES (:memberId, :localDay, :mealSlot, :name, :recipeId, :savedMealId, :scale,
                 :fillId)`,
        { ...dish, memberId },
      );
    }, Promise.resolve());
  }

  async #dishes(
    memberId: string,
    where: string,
    replacements: Record<string, unknown>,
  ): Promise<PlannedDish[]> {
    const rows = await this.#query<DishRow>(
      memberId,
      `SELECT ${dishColumns}
       FROM planned_dishes WHERE ${where} ORDER BY local_day, meal_slot`,
      replacements,
    );
    return rows.map(dishOf);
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
    return rows.map(itemOf);
  }

  /** The foods and dishes of some meals, under the lock of the plan. */
  async #contents(
    transaction: Transaction,
    where: string,
    replacements: Record<string, unknown>,
  ): Promise<PlanContents> {
    const items = await this.#run<ItemRow>(
      transaction,
      `SELECT ${itemColumns} FROM plan_items WHERE account_id = :memberId AND ${where}
       ORDER BY local_day, meal_slot, position`,
      replacements,
    );
    const dishes = await this.#run<DishRow>(
      transaction,
      `SELECT ${dishColumns} FROM planned_dishes WHERE account_id = :memberId AND ${where}`,
      replacements,
    );
    return { items: items.map(itemOf), dishes: dishes.map(dishOf) };
  }

  async #anyClosed(
    transaction: Transaction,
    memberId: string,
    keys: string,
  ): Promise<boolean> {
    const closed = await this.#run(
      transaction,
      `SELECT 1 FROM plan_outcomes WHERE account_id = :memberId AND ${inMeals} LIMIT 1`,
      { memberId, keys },
    );
    return closed.length > 0;
  }

  async #clear(transaction: Transaction, memberId: string, keys: string): Promise<void> {
    await ['plan_items', 'planned_dishes'].reduce(async (previous, table) => {
      await previous;
      await this.#run(
        transaction,
        `DELETE FROM ${table} WHERE account_id = :memberId AND ${inMeals}`,
        { memberId, keys },
      );
    }, Promise.resolve());
  }

  /** Whether these foods are exactly the expected ones, under the lock of the plan. */
  async #holds(
    transaction: Transaction,
    where: string,
    replacements: Record<string, unknown>,
    expected: readonly PlanPortion[],
  ): Promise<boolean> {
    const held = await this.#run<{ id: string; grams: string }>(
      transaction,
      `SELECT id, grams FROM plan_items WHERE account_id = :memberId AND ${where}`,
      replacements,
    );
    const grams = new Map(expected.map((one) => [one.id, one.grams.toFixed(3)]));
    return held.length === grams.size
      && held.every((row) => grams.get(row.id) === Number(row.grams).toFixed(3));
  }

  /** One plan write of an account at a time, so what a write checks holds until it ends. */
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
