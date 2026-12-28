import { HomeKitchen, type Food, type OwnFood } from '@x-nurse/domain';
import type DishBook from './dish-book';
import type { Dish } from './dish-book';
import FoodShelf, { type ShelfFood } from './food-shelf';
import type LoggableFoods from './loggable-foods';
import type { FoodRef } from './loggable-foods';
import type { DishRef } from './nutrition-plan';

export interface HomeFoodStore {
  homeFoods(memberId: string): Promise<readonly FoodRef[]>;
  /** The whole set, in one transaction, so a repeated request changes nothing. */
  setHomeFoods(memberId: string, foods: readonly FoodRef[]): Promise<void>;
}

export type HomeFoodsView = {
  /** What the member has, the last one marked first. */
  readonly foods: readonly ShelfFood[];
  /** The foods of the dishes they can cook, and how many dishes use each. */
  readonly usual: readonly { readonly food: ShelfFood; readonly dishes: number }[];
};

export type KitchenDishView = DishRef & {
  readonly key: string;
  readonly name: string;
  readonly occasion: string | null;
  readonly minutes: number | null;
  readonly calories: number;
  /** The foods of one portion. */
  readonly foods: readonly {
    readonly food: ShelfFood; readonly grams: number; readonly atHome: boolean;
  }[];
  readonly missing: number;
};

export type KitchenPage = {
  readonly dishes: readonly KitchenDishView[];
  readonly total: number;
  /** How many dishes lack nothing. */
  readonly ready: number;
  /** The dish to ask the next page after; null on the last one. */
  readonly next: string | null;
};

/** The foods at home, and the dishes in the order they can be cooked (029/FR-030). */
export default class HomeFoods {
  readonly #store: HomeFoodStore;

  readonly #foods: LoggableFoods;

  readonly #book: DishBook;

  constructor(deps: { store: HomeFoodStore; foods: LoggableFoods; book: DishBook }) {
    this.#store = deps.store;
    this.#foods = deps.foods;
    this.#book = deps.book;
  }

  async view(memberId: string): Promise<HomeFoodsView> {
    const refs = await this.#store.homeFoods(memberId);
    const foods = await this.#foods.find(memberId, refs);
    const dishes = await this.#book.offered(memberId, null);
    const known = new Map(dishes.flatMap((dish) => dish.foods.map(({ food }) => [food.id, food])));
    return {
      // A food that left the catalog can no longer be cooked with, so it is not shown.
      foods: foods.flatMap((food) => (food === null ? [] : [FoodShelf.present(food)])),
      usual: HomeKitchen.usage(dishes.map(HomeFoods.#rule)).map(({ food, dishes: count }) => ({
        food: FoodShelf.present(known.get(food)!), dishes: count,
      })),
    };
  }

  /** False when one of the foods is not in the catalog or is not theirs; nothing is written. */
  async replace(memberId: string, refs: readonly FoodRef[]): Promise<boolean> {
    const once = [...new Map(refs.map((ref) => [ref.ownFoodId ?? ref.foodId, ref])).values()];
    if ((await this.#foods.find(memberId, once)).includes(null)) {
      return false;
    }
    await this.#store.setHomeFoods(memberId, once);
    return true;
  }

  /** One page of the dishes. Null when `after` names no dish of the list. */
  async kitchen(
    memberId: string,
    diet: string | null,
    page: { readonly limit: number; readonly after: string | null },
  ): Promise<KitchenPage | null> {
    const refs = await this.#store.homeFoods(memberId);
    const atHome = new Set(refs.map((ref) => ref.ownFoodId ?? ref.foodId ?? ''));
    const dishes = await this.#book.offered(memberId, diet);
    const ordered = HomeKitchen.order(dishes.map(HomeFoods.#rule), atHome);
    const last = ordered.findIndex(({ dish }) => dish.key === page.after);
    if (page.after !== null && last === -1) {
      return null;
    }
    const shown = ordered.slice(last + 1, last + 1 + page.limit);
    return {
      dishes: shown.map(({ dish: { dish }, missing }) => ({
        key: dish.key,
        recipeId: dish.recipeId,
        savedMealId: dish.savedMealId,
        name: dish.name,
        occasion: dish.occasion,
        minutes: dish.minutes,
        calories: dish.calories,
        foods: dish.foods.map(({ food, grams }) => ({
          food: FoodShelf.present(food), grams, atHome: atHome.has(food.id),
        })),
        missing: missing.length,
      })),
      total: ordered.length,
      ready: ordered.filter(({ missing }) => missing.length === 0).length,
      next: last + 1 + page.limit < ordered.length ? shown.at(-1)!.dish.key : null,
    };
  }

  static #rule(this: void, dish: Dish) {
    return {
      key: dish.key,
      name: dish.name,
      minutes: dish.minutes,
      foods: dish.foods.map(({ food }: { food: Food | OwnFood }) => food.id),
      dish,
    };
  }
}
