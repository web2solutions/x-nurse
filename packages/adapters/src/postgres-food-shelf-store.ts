import type {
  FoodMeasure, FoodRef, FoodShelfStore, HomeFoodStore, MealTies, SavedMeal,
} from '@x-nurse/application';
import { Barcode, OwnFood, type LoggedNutrientValues } from '@x-nurse/domain';
import { type Sequelize, type Transaction, UniqueConstraintError } from 'sequelize';
import { withAccount } from './group-access';
import PlanLock from './plan-lock';

type OwnFoodRow = {
  id: string;
  name: string;
  brand: string | null;
  portion_grams: string;
  per_100: LoggedNutrientValues | string;
  barcode: string | null;
  label_saved_at: Date | string;
};

type ItemRow = {
  saved_meal_id: string;
  food_id: string | null;
  own_food_id: string | null;
  food_name: string;
  grams: string;
};

type MarkTable = 'favorite_foods' | 'avoided_foods' | 'home_foods';

type MeasureRow = {
  id: string | null;
  food_id: string | null;
  own_food_id: string | null;
  label: string;
  grams: string;
  source: string | null;
  page: number | null;
  reference: string | null;
};

const ownFood = (row: OwnFoodRow): OwnFood => new OwnFood({
  id: row.id,
  name: row.name,
  brand: row.brand,
  portionGrams: Number(row.portion_grams),
  per100: typeof row.per_100 === 'string'
    ? JSON.parse(row.per_100) as LoggedNutrientValues
    : row.per_100,
  barcode: row.barcode === null ? null : Barcode.parse(row.barcode),
  labelSavedAt: new Date(row.label_saved_at),
});

/**
 * Own foods, favorites, foods to avoid, foods at home, measures, saved meals, and recipes of one
 * account (014/FR-010 to FR-012, FR-045 to FR-047, 029/FR-030), read and written as app_customer
 * under the forced account policy. The published measures are shared and read-only.
 */
export default class PostgresFoodShelfStore implements FoodShelfStore, HomeFoodStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async findOwnByIds(memberId: string, ids: readonly string[]): Promise<OwnFood[]> {
    const rows = await this.#query<OwnFoodRow>(
      memberId,
      `SELECT id, name, brand, portion_grams, per_100, barcode, label_saved_at
       FROM own_foods
       WHERE id IN (:ids) AND account_id = :memberId`,
      { ids },
    );
    return rows.map(ownFood);
  }

  async ownFoods(memberId: string): Promise<OwnFood[]> {
    const rows = await this.#query<OwnFoodRow>(
      memberId,
      `SELECT id, name, brand, portion_grams, per_100, barcode, label_saved_at
       FROM own_foods
       WHERE account_id = :memberId ORDER BY lower(name), created_at`,
    );
    return rows.map(ownFood);
  }

  async saveOwnFood(memberId: string, food: OwnFood, moveBarcode: boolean): Promise<boolean> {
    const barcode = food.barcode?.code ?? null;
    try {
      await withAccount(this.#sequelize, memberId, async (transaction) => {
        if (barcode !== null && moveBarcode) {
          await this.#run(
            transaction,
            `UPDATE own_foods SET barcode = NULL
             WHERE account_id = :memberId AND barcode = :barcode AND id <> :id`,
            { memberId, barcode, id: food.id },
          );
        }
        await this.#run(
          transaction,
          `INSERT INTO own_foods
             (id, account_id, name, brand, portion_grams, per_100, barcode, label_saved_at)
           VALUES (:id, :memberId, :name, :brand, :portionGrams, :per100, :barcode, :labelSavedAt)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, brand = EXCLUDED.brand,
             portion_grams = EXCLUDED.portion_grams, per_100 = EXCLUDED.per_100,
             barcode = EXCLUDED.barcode, label_saved_at = EXCLUDED.label_saved_at`,
          {
            id: food.id,
            memberId,
            name: food.name,
            brand: food.brand,
            portionGrams: food.portionGrams,
            per100: JSON.stringify(food.working()),
            barcode,
            labelSavedAt: food.labelSavedAt,
          },
        );
      });
      return true;
    } catch (error) {
      // The id conflict is handled above, so the only unique rule left is the code.
      if (error instanceof UniqueConstraintError) {
        return false;
      }
      throw error;
    }
  }

  async deleteOwnFood(memberId: string, id: string): Promise<boolean> {
    return this.#delete(memberId, 'own_foods', id);
  }

  async favorites(memberId: string): Promise<FoodRef[]> {
    return this.#marked(memberId, 'favorite_foods');
  }

  async setFavorite(memberId: string, food: FoodRef, favorite: boolean): Promise<void> {
    await this.#mark(memberId, 'favorite_foods', food, favorite);
  }

  async avoided(memberId: string): Promise<FoodRef[]> {
    return this.#marked(memberId, 'avoided_foods');
  }

  async setAvoided(memberId: string, food: FoodRef, avoided: boolean): Promise<void> {
    await this.#mark(memberId, 'avoided_foods', food, avoided);
  }

  async homeFoods(memberId: string): Promise<FoodRef[]> {
    return this.#marked(memberId, 'home_foods');
  }

  async setHomeFoods(memberId: string, foods: readonly FoodRef[]): Promise<void> {
    const kept = {
      memberId,
      catalog: `{${foods.flatMap(({ foodId }) => foodId ?? []).join(',')}}`,
      own: `{${foods.flatMap(({ ownFoodId }) => ownFoodId ?? []).join(',')}}`,
    };
    await withAccount(this.#sequelize, memberId, async (transaction) => {
      await this.#run(
        transaction,
        `DELETE FROM home_foods WHERE account_id = :memberId
           AND (food_id IS NULL OR food_id <> ALL (CAST(:catalog AS uuid[])))
           AND (own_food_id IS NULL OR own_food_id <> ALL (CAST(:own AS uuid[])))`,
        kept,
      );
      await this.#run(
        transaction,
        `INSERT INTO home_foods (account_id, food_id, own_food_id)
         SELECT CAST(:memberId AS uuid), f, CAST(NULL AS uuid) FROM unnest(CAST(:catalog AS uuid[])) AS f
         UNION ALL SELECT CAST(:memberId AS uuid), NULL, o FROM unnest(CAST(:own AS uuid[])) AS o
         ON CONFLICT DO NOTHING`,
        kept,
      );
    });
  }

  async measures(memberId: string): Promise<FoodMeasure[]> {
    const rows = await this.#query<MeasureRow>(
      memberId,
      `SELECT id, food_id, own_food_id, label, grams, NULL AS source, NULL::integer AS page,
         NULL AS reference
       FROM member_measures WHERE account_id = :memberId
       UNION ALL
       SELECT NULL, s.food_id, NULL, m.label, m.grams, m.source, m.page, m.reference
       FROM published_measures m JOIN food_source_ids s ON s.source_id = m.source_id
       ORDER BY source NULLS FIRST, food_id, grams`,
    );
    return rows.map((row) => ({
      id: row.id,
      foodId: row.food_id,
      ownFoodId: row.own_food_id,
      label: row.label,
      grams: Number(row.grams),
      source: row.source === null ? null : {
        name: row.source,
        page: row.page === null ? null : Number(row.page),
        reference: row.reference,
      },
    }));
  }

  async addMeasure(memberId: string, measure: FoodMeasure & { id: string }): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO member_measures (id, account_id, food_id, own_food_id, label, grams)
       VALUES (:id, :memberId, :foodId, :ownFoodId, :label, :grams)`,
      {
        id: measure.id,
        foodId: measure.foodId,
        ownFoodId: measure.ownFoodId,
        label: measure.label,
        grams: measure.grams,
      },
    );
  }

  async deleteMeasure(memberId: string, id: string): Promise<boolean> {
    return this.#delete(memberId, 'member_measures', id);
  }

  async savedMeals(memberId: string): Promise<SavedMeal[]> {
    const meals = await this.#query<{ id: string; name: string; yield_portions: string | null }>(
      memberId,
      `SELECT id, name, yield_portions FROM saved_meals WHERE account_id = :memberId
       ORDER BY lower(name), created_at`,
    );
    const items = await this.#query<ItemRow>(
      memberId,
      `SELECT saved_meal_id, food_id, own_food_id, food_name, grams FROM saved_meal_items
       WHERE account_id = :memberId ORDER BY saved_meal_id, position`,
    );
    return meals.map((meal) => ({
      id: meal.id,
      name: meal.name,
      yieldPortions: meal.yield_portions === null ? null : Number(meal.yield_portions),
      items: items.filter((item) => item.saved_meal_id === meal.id).map((item) => ({
        foodId: item.food_id,
        ownFoodId: item.own_food_id,
        foodName: item.food_name,
        grams: Number(item.grams),
      })),
    }));
  }

  async addMeal(memberId: string, meal: SavedMeal): Promise<void> {
    await withAccount(this.#sequelize, memberId, async (transaction) => {
      await this.#insertMeal(transaction, memberId, meal);
      await this.#writeItems(transaction, memberId, meal);
    });
  }

  async restoreMeal(memberId: string, meal: SavedMeal, ties: MealTies): Promise<boolean> {
    return PlanLock.hold(this.#sequelize, memberId, async (transaction) => {
      if (!await this.#insertMeal(transaction, memberId, meal)) {
        const own = await this.#run(
          transaction,
          'SELECT 1 FROM saved_meals WHERE id = :id AND account_id = :memberId',
          { id: meal.id, memberId },
        );
        return own.length > 0;
      }
      await this.#writeItems(transaction, memberId, meal);
      await this.#run(
        transaction,
        `INSERT INTO saved_meal_diets (saved_meal_id, account_id, diet_slug)
         SELECT CAST(:id AS uuid), CAST(:memberId AS uuid), value
         FROM jsonb_array_elements_text(CAST(:diets AS jsonb)) ON CONFLICT DO NOTHING`,
        { id: meal.id, memberId, diets: JSON.stringify(ties.diets) },
      );
      // A space that took another dish since then keeps it.
      await this.#run(
        transaction,
        `UPDATE planned_dishes d SET saved_meal_id = :id
         FROM jsonb_to_recordset(CAST(:planned AS jsonb))
           AS p ("localDay" date, "mealSlot" text, name text)
         WHERE d.account_id = :memberId AND d.local_day = p."localDay"
           AND d.meal_slot = p."mealSlot" AND d.name = p.name
           AND d.recipe_id IS NULL AND d.saved_meal_id IS NULL`,
        { id: meal.id, memberId, planned: JSON.stringify(ties.planned) },
      );
      return true;
    });
  }

  async replaceMeal(memberId: string, meal: SavedMeal): Promise<boolean> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const rows = await this.#run(
        transaction,
        `UPDATE saved_meals SET name = :name, yield_portions = :yieldPortions
         WHERE id = :id AND account_id = :memberId RETURNING id`,
        {
          id: meal.id, memberId, name: meal.name, yieldPortions: meal.yieldPortions,
        },
      );
      if (rows.length === 0) {
        return false;
      }
      await this.#run(
        transaction,
        'DELETE FROM saved_meal_items WHERE saved_meal_id = :id',
        { id: meal.id },
      );
      await this.#writeItems(transaction, memberId, meal);
      return true;
    });
  }

  async deleteMeal(memberId: string, id: string): Promise<MealTies | null> {
    return PlanLock.hold(this.#sequelize, memberId, async (transaction) => {
      const mine = { id, memberId };
      const found = await this.#run(
        transaction,
        'SELECT 1 FROM saved_meals WHERE id = :id AND account_id = :memberId FOR UPDATE',
        mine,
      );
      if (found.length === 0) {
        return null;
      }
      const diets = await this.#run<{ diet_slug: string }>(
        transaction,
        `SELECT diet_slug FROM saved_meal_diets
         WHERE saved_meal_id = :id AND account_id = :memberId ORDER BY diet_slug`,
        mine,
      );
      const planned = await this.#run<MealTies['planned'][number]>(
        transaction,
        `SELECT to_char(local_day, 'YYYY-MM-DD') AS "localDay", meal_slot AS "mealSlot", name
         FROM planned_dishes WHERE saved_meal_id = :id AND account_id = :memberId
         ORDER BY local_day, meal_slot`,
        mine,
      );
      await this.#run(
        transaction,
        'DELETE FROM saved_meals WHERE id = :id AND account_id = :memberId',
        mine,
      );
      return { diets: diets.map((row) => row.diet_slug), planned };
    });
  }

  async purge(memberId: string): Promise<void> {
    await [
      'favorite_foods', 'avoided_foods', 'home_foods', 'member_measures', 'saved_meals',
      'own_foods',
    ].reduce(async (previous, table) => {
      await previous;
      await this.#query(memberId, `DELETE FROM ${table} WHERE account_id = :memberId`);
    }, Promise.resolve());
  }

  /** False when a meal already has the id. */
  async #insertMeal(
    transaction: Transaction,
    memberId: string,
    meal: SavedMeal,
  ): Promise<boolean> {
    const rows = await this.#run(
      transaction,
      `INSERT INTO saved_meals (id, account_id, name, yield_portions)
       VALUES (:id, :memberId, :name, :yieldPortions) ON CONFLICT (id) DO NOTHING RETURNING id`,
      {
        id: meal.id, memberId, name: meal.name, yieldPortions: meal.yieldPortions,
      },
    );
    return rows.length === 1;
  }

  async #writeItems(
    transaction: Transaction,
    memberId: string,
    meal: SavedMeal,
  ): Promise<void> {
    await meal.items.reduce(async (previous, item, position) => {
      await previous;
      await this.#run(
        transaction,
        `INSERT INTO saved_meal_items
           (saved_meal_id, position, account_id, food_id, own_food_id, food_name, grams)
         VALUES (:mealId, :position, :memberId, :foodId, :ownFoodId, :foodName, :grams)`,
        {
          mealId: meal.id, position, memberId, ...item,
        },
      );
    }, Promise.resolve());
  }

  async #marked(memberId: string, table: MarkTable): Promise<FoodRef[]> {
    const rows = await this.#query<{ food_id: string | null; own_food_id: string | null }>(
      memberId,
      `SELECT food_id, own_food_id FROM ${table} WHERE account_id = :memberId
       ORDER BY created_at DESC`,
    );
    return rows.map((row) => ({ foodId: row.food_id, ownFoodId: row.own_food_id }));
  }

  async #mark(memberId: string, table: MarkTable, food: FoodRef, on: boolean): Promise<void> {
    await this.#query(
      memberId,
      on
        ? `INSERT INTO ${table} (account_id, food_id, own_food_id)
           VALUES (:memberId, :foodId, :ownFoodId) ON CONFLICT DO NOTHING`
        : `DELETE FROM ${table} WHERE account_id = :memberId
             AND food_id IS NOT DISTINCT FROM CAST(:foodId AS uuid)
             AND own_food_id IS NOT DISTINCT FROM CAST(:ownFoodId AS uuid)`,
      { foodId: food.foodId, ownFoodId: food.ownFoodId },
    );
  }

  async #delete(
    memberId: string,
    table: 'own_foods' | 'member_measures',
    id: string,
  ): Promise<boolean> {
    const rows = await this.#query(
      memberId,
      `DELETE FROM ${table} WHERE id = :id AND account_id = :memberId RETURNING id`,
      { id },
    );
    return rows.length === 1;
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
