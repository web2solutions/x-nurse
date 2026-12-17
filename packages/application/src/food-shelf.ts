import {
  Food, OwnFood, type LabelValues, type LoggedNutrientValues,
} from '@x-nurse/domain';
import type LoggableFoods from './loggable-foods';
import type { FoodRef, OwnFoodReader } from './loggable-foods';

/** A food ready to be chosen in the logger (014/FR-011). */
export type ShelfFood = FoodRef & {
  readonly name: string;
  readonly brand: string | null;
  readonly category: string | null;
  readonly serving: { readonly unit: 'scoop' | 'unit'; readonly grams: number } | null;
  readonly per100: LoggedNutrientValues;
};

export type RecentFood = { readonly food: ShelfFood; readonly grams: number };

export type SavedMealItem = FoodRef & { readonly foodName: string; readonly grams: number };

export type SavedMeal = {
  readonly id: string;
  readonly name: string;
  readonly items: readonly SavedMealItem[];
};

/** A saved meal ready to load; `food` is null when it can no longer be logged. */
export type SavedMealView = {
  readonly id: string;
  readonly name: string;
  readonly items: readonly {
    readonly foodName: string;
    readonly grams: number;
    readonly food: ShelfFood | null;
  }[];
};

export type ShelfView = {
  readonly recent: readonly RecentFood[];
  readonly favorites: readonly ShelfFood[];
  readonly savedMeals: readonly SavedMealView[];
  readonly ownFoods: readonly ShelfFood[];
};

export interface RecentFoodStore {
  /** The foods logged most recently, each once, with the grams of the last time. */
  recentFoods(memberId: string, limit: number): Promise<readonly (FoodRef & { grams: number })[]>;
}

export interface FoodShelfStore extends OwnFoodReader {
  ownFoods(memberId: string): Promise<readonly OwnFood[]>;
  saveOwnFood(memberId: string, food: OwnFood): Promise<void>;
  deleteOwnFood(memberId: string, id: string): Promise<boolean>;
  favorites(memberId: string): Promise<readonly FoodRef[]>;
  setFavorite(memberId: string, food: FoodRef, favorite: boolean): Promise<void>;
  savedMeals(memberId: string): Promise<readonly SavedMeal[]>;
  saveMeal(memberId: string, meal: SavedMeal): Promise<void>;
  deleteMeal(memberId: string, id: string): Promise<boolean>;
}

export type LabelInput = {
  readonly name: string;
  readonly brand: string | null;
  readonly portionGrams: number;
  readonly values: LabelValues;
};

export type OwnFoodResult =
  | { readonly status: 'ok'; readonly food: ShelfFood }
  | { readonly status: 'not_found' }
  | { readonly status: 'refused'; readonly reason: string };

const recentLimit = 12;

/**
 * Everything the member picks from when logging (014/FR-010 to FR-012): recent foods,
 * favorites, saved meals, and the foods they copied from a label.
 */
export default class FoodShelf {
  readonly #foods: LoggableFoods;

  readonly #shelf: FoodShelfStore;

  readonly #recent: RecentFoodStore;

  readonly #newId: () => string;

  constructor(deps: {
    foods: LoggableFoods; shelf: FoodShelfStore; recent: RecentFoodStore; newId: () => string;
  }) {
    this.#foods = deps.foods;
    this.#shelf = deps.shelf;
    this.#recent = deps.recent;
    this.#newId = deps.newId;
  }

  async view(memberId: string): Promise<ShelfView> {
    const recent = await this.#recent.recentFoods(memberId, recentLimit);
    const favorites = await this.#shelf.favorites(memberId);
    const meals = await this.#shelf.savedMeals(memberId);
    const ownFoods = (await this.#shelf.ownFoods(memberId)).map(FoodShelf.present);
    const refs: FoodRef[] = [...recent, ...favorites, ...meals.flatMap((meal) => meal.items)];
    const found = await this.#foods.find(memberId, refs);
    const known = new Map(found.flatMap((food) => (
      food === null ? [] : [[food.id, FoodShelf.present(food)]]
    )));
    const find = (ref: FoodRef): ShelfFood | null => (
      known.get(ref.ownFoodId ?? ref.foodId ?? '') ?? null
    );
    return {
      recent: recent.flatMap((ref) => {
        const food = find(ref);
        return food === null ? [] : [{ food, grams: ref.grams }];
      }),
      favorites: favorites.flatMap((ref) => find(ref) ?? []),
      savedMeals: meals.map((meal) => ({
        id: meal.id,
        name: meal.name,
        items: meal.items.map((item) => ({
          foodName: item.foodName, grams: item.grams, food: find(item),
        })),
      })),
      ownFoods,
    };
  }

  /** Writes a new own food, or replaces the one the id names (014/FR-012). */
  async saveOwnFood(
    memberId: string,
    label: LabelInput,
    id: string | null = null,
  ): Promise<OwnFoodResult> {
    if (id !== null && !(await this.#known(memberId, { foodId: null, ownFoodId: id }))) {
      return { status: 'not_found' };
    }
    const made = OwnFood.fromLabel({ ...label, id: id ?? this.#newId() });
    if (!made.ok) {
      return { status: 'refused', reason: made.reason };
    }
    await this.#shelf.saveOwnFood(memberId, made.food);
    return { status: 'ok', food: FoodShelf.present(made.food) };
  }

  async deleteOwnFood(memberId: string, id: string): Promise<boolean> {
    return this.#shelf.deleteOwnFood(memberId, id);
  }

  async setFavorite(memberId: string, ref: FoodRef, favorite: boolean): Promise<boolean> {
    if (!(await this.#known(memberId, ref))) {
      return false;
    }
    await this.#shelf.setFavorite(memberId, ref, favorite);
    return true;
  }

  /** Saves foods and grams under a name; a food that cannot be logged refuses it. */
  async saveMeal(
    memberId: string,
    name: string,
    items: readonly (FoodRef & { grams: number })[],
  ): Promise<{ status: 'ok'; id: string } | { status: 'not_found'; index: number }> {
    const foods = await this.#foods.find(memberId, items);
    const gone = foods.indexOf(null);
    if (gone !== -1) {
      return { status: 'not_found', index: gone };
    }
    const id = this.#newId();
    await this.#shelf.saveMeal(memberId, {
      id,
      name,
      items: items.map((item, index) => ({
        foodId: item.foodId,
        ownFoodId: item.ownFoodId,
        foodName: FoodShelf.present(foods[index]!).name,
        grams: item.grams,
      })),
    });
    return { status: 'ok', id };
  }

  async deleteMeal(memberId: string, id: string): Promise<boolean> {
    return this.#shelf.deleteMeal(memberId, id);
  }

  async #known(memberId: string, ref: FoodRef): Promise<boolean> {
    return (await this.#foods.find(memberId, [ref]))[0] !== null;
  }

  static present(food: Food | OwnFood): ShelfFood {
    if (food instanceof OwnFood) {
      return {
        foodId: null,
        ownFoodId: food.id,
        name: food.name,
        brand: food.brand,
        category: null,
        serving: { unit: 'unit', grams: food.portionGrams },
        per100: food.working(),
      };
    }
    const { servingUnit: unit, servingSizeGrams: grams } = food;
    // The marked 100 g default is not a measured portion (008/FR-011).
    const measured = unit !== null && unit !== 'g' && grams !== null && !food.servingMarkedDefault;
    return {
      foodId: food.id,
      ownFoodId: null,
      name: food.namePt ?? food.nameEn ?? '',
      brand: null,
      category: food.category,
      serving: measured ? { unit, grams } : null,
      per100: food.working(),
    };
  }
}
