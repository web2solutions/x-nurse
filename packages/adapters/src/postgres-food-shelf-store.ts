import type { FoodRef, FoodShelfStore, SavedMeal } from '@x-nurse/application';
import { OwnFood, type LoggedNutrientValues } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

type OwnFoodRow = {
  id: string;
  name: string;
  brand: string | null;
  portion_grams: string;
  per_100: LoggedNutrientValues | string;
};

type ItemRow = {
  saved_meal_id: string;
  food_id: string | null;
  own_food_id: string | null;
  food_name: string;
  grams: string;
};

const ownFood = (row: OwnFoodRow): OwnFood => new OwnFood({
  id: row.id,
  name: row.name,
  brand: row.brand,
  portionGrams: Number(row.portion_grams),
  per100: typeof row.per_100 === 'string'
    ? JSON.parse(row.per_100) as LoggedNutrientValues
    : row.per_100,
});

/**
 * Own foods, favorites, and saved meals of one account (014/FR-010 to FR-012), read and
 * written as app_customer under the forced account policy.
 */
export default class PostgresFoodShelfStore implements FoodShelfStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async findOwnByIds(memberId: string, ids: readonly string[]): Promise<OwnFood[]> {
    const rows = await this.#query<OwnFoodRow>(
      memberId,
      `SELECT id, name, brand, portion_grams, per_100 FROM own_foods
       WHERE id IN (:ids) AND account_id = :memberId`,
      { ids },
    );
    return rows.map(ownFood);
  }

  async ownFoods(memberId: string): Promise<OwnFood[]> {
    const rows = await this.#query<OwnFoodRow>(
      memberId,
      `SELECT id, name, brand, portion_grams, per_100 FROM own_foods
       WHERE account_id = :memberId ORDER BY lower(name), created_at`,
    );
    return rows.map(ownFood);
  }

  async saveOwnFood(memberId: string, food: OwnFood): Promise<void> {
    await this.#query(
      memberId,
      `INSERT INTO own_foods (id, account_id, name, brand, portion_grams, per_100)
       VALUES (:id, :memberId, :name, :brand, :portionGrams, :per100)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, brand = EXCLUDED.brand,
         portion_grams = EXCLUDED.portion_grams, per_100 = EXCLUDED.per_100`,
      {
        id: food.id,
        name: food.name,
        brand: food.brand,
        portionGrams: food.portionGrams,
        per100: JSON.stringify(food.working()),
      },
    );
  }

  async deleteOwnFood(memberId: string, id: string): Promise<boolean> {
    return this.#delete(memberId, 'own_foods', id);
  }

  async favorites(memberId: string): Promise<FoodRef[]> {
    const rows = await this.#query<{ food_id: string | null; own_food_id: string | null }>(
      memberId,
      `SELECT food_id, own_food_id FROM favorite_foods WHERE account_id = :memberId
       ORDER BY created_at DESC`,
    );
    return rows.map((row) => ({ foodId: row.food_id, ownFoodId: row.own_food_id }));
  }

  async setFavorite(memberId: string, food: FoodRef, favorite: boolean): Promise<void> {
    await this.#query(
      memberId,
      favorite
        ? `INSERT INTO favorite_foods (account_id, food_id, own_food_id)
           VALUES (:memberId, :foodId, :ownFoodId) ON CONFLICT DO NOTHING`
        : `DELETE FROM favorite_foods WHERE account_id = :memberId
             AND food_id IS NOT DISTINCT FROM CAST(:foodId AS uuid)
             AND own_food_id IS NOT DISTINCT FROM CAST(:ownFoodId AS uuid)`,
      { foodId: food.foodId, ownFoodId: food.ownFoodId },
    );
  }

  async savedMeals(memberId: string): Promise<SavedMeal[]> {
    const meals = await this.#query<{ id: string; name: string }>(
      memberId,
      `SELECT id, name FROM saved_meals WHERE account_id = :memberId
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
      items: items.filter((item) => item.saved_meal_id === meal.id).map((item) => ({
        foodId: item.food_id,
        ownFoodId: item.own_food_id,
        foodName: item.food_name,
        grams: Number(item.grams),
      })),
    }));
  }

  async saveMeal(memberId: string, meal: SavedMeal): Promise<void> {
    await withAccount(this.#sequelize, memberId, async (transaction) => {
      await this.#run(
        transaction,
        'INSERT INTO saved_meals (id, account_id, name) VALUES (:id, :memberId, :name)',
        { id: meal.id, memberId, name: meal.name },
      );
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
    });
  }

  async deleteMeal(memberId: string, id: string): Promise<boolean> {
    return this.#delete(memberId, 'saved_meals', id);
  }

  async purge(memberId: string): Promise<void> {
    await ['favorite_foods', 'saved_meals', 'own_foods'].reduce(async (previous, table) => {
      await previous;
      await this.#query(memberId, `DELETE FROM ${table} WHERE account_id = :memberId`);
    }, Promise.resolve());
  }

  async #delete(
    memberId: string,
    table: 'own_foods' | 'saved_meals',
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
