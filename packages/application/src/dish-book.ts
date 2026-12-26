import { DishFit, type Food, type OwnFood } from '@x-nurse/domain';
import type { SavedMeal, SavedMealItem } from './food-shelf';
import type LoggableFoods from './loggable-foods';
import type { FoodRef } from './loggable-foods';
import type { DishRef } from './nutrition-plan';

/** A published catalog recipe with all of its foods. */
export type CatalogDishRecord = {
  readonly id: string;
  readonly name: string;
  readonly occasion: string;
  readonly yieldPortions: number;
  readonly diets: readonly string[];
  /** The time of its steps together; null when no step says one. */
  readonly minutes: number | null;
  readonly items: readonly SavedMealItem[];
};

export interface DishCatalog {
  catalogDishes(memberId: string): Promise<readonly CatalogDishRecord[]>;
  tags(memberId: string): Promise<readonly { readonly id: string; readonly diets: string[] }[]>;
}

export interface MemberDishShelf {
  savedMeals(memberId: string): Promise<readonly SavedMeal[]>;
  avoided(memberId: string): Promise<readonly FoodRef[]>;
}

/** One portion of a dish that can be eaten now (029/FR-010). */
export type Dish = DishRef & {
  /** Names the dish in a choice: a recipe and a saved meal never share an id. */
  readonly key: string;
  readonly name: string;
  readonly occasion: string | null;
  readonly minutes: number | null;
  readonly calories: number;
  readonly foods: readonly { readonly food: Food | OwnFood; readonly grams: number }[];
};

type Source = Omit<Dish, 'foods' | 'calories'> & {
  readonly portions: number;
  readonly items: readonly SavedMealItem[];
};

/**
 * Every dish a member can be offered: the catalog recipes and their own saved meals, inside a
 * diet when there is one. A dish with a food the member avoids, with one that left the catalog,
 * with an unknown energy, or with an amount no scale can weigh is never offered. It can still be
 * opened and planned by hand.
 */
export default class DishBook {
  readonly #catalog: DishCatalog;

  readonly #shelf: MemberDishShelf;

  readonly #foods: LoggableFoods;

  constructor(deps: { catalog: DishCatalog; shelf: MemberDishShelf; foods: LoggableFoods }) {
    this.#catalog = deps.catalog;
    this.#shelf = deps.shelf;
    this.#foods = deps.foods;
  }

  async offered(memberId: string, diet: string | null): Promise<Dish[]> {
    // One read after another, so a screen holds one connection of the pool at a time.
    const catalog = await this.#catalog.catalogDishes(memberId);
    const saved = await this.#shelf.savedMeals(memberId);
    const tags = await this.#catalog.tags(memberId);
    const avoided = new Set((await this.#shelf.avoided(memberId)).map(DishBook.#keyOf));
    const sources: Source[] = [
      ...saved.filter(({ id }) => (
        diet === null || tags.some((tag) => tag.id === id && tag.diets.includes(diet))
      )).map((meal) => ({
        key: meal.id,
        recipeId: null,
        savedMealId: meal.id,
        name: meal.name,
        occasion: null,
        minutes: null,
        portions: meal.yieldPortions ?? 1,
        items: meal.items,
      })),
      ...catalog.filter(({ diets }) => diet === null || diets.includes(diet)).map((recipe) => ({
        key: recipe.id,
        recipeId: recipe.id,
        savedMealId: null,
        name: recipe.name,
        occasion: recipe.occasion,
        minutes: recipe.minutes,
        portions: recipe.yieldPortions,
        items: recipe.items,
      })),
    ].filter(({ items }) => (
      items.length > 0 && !items.some((item) => avoided.has(DishBook.#keyOf(item)))
    ));
    const found = await this.#foods.find(memberId, sources.flatMap(({ items }) => items));
    let from = 0;
    return sources.flatMap(({ items, portions, ...source }) => {
      const foods = items.map(({ grams }, index) => ({
        food: found[from + index] ?? null, grams: grams / portions,
      }));
      from += items.length;
      const known = foods.flatMap(({ food, grams }) => (food === null ? [] : [{ food, grams }]));
      const calories = DishBook.#calories(known);
      const weighed = known.length === items.length
        && known.every(({ grams }) => DishFit.measurable(grams));
      return !weighed || calories === null || calories <= 0
        ? []
        : [{ ...source, calories, foods: known }];
    });
  }

  static #keyOf(this: void, { foodId, ownFoodId }: FoodRef): string {
    return ownFoodId ?? foodId ?? '';
  }

  /** The energy of some foods; null when one of them has none published. */
  static #calories(foods: Dish['foods']): number | null {
    return foods.reduce<number | null>((sum, { food, grams }) => {
      const per100 = food.working().calories ?? null;
      return sum === null || per100 === null ? null : sum + (per100 * grams) / 100;
    }, 0);
  }
}
