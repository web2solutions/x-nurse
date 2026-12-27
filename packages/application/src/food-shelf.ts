import {
  Barcode, Food, OwnFood, type LabelValues, type LoggedNutrientValues,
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
  /** Published glycemic index; an own food has none (029/FR-009). */
  readonly glycemicIndex: number | null;
  /** What only an own food has: its code and when its label was saved (021/FR-002). */
  readonly label: { readonly barcode: string | null; readonly savedAt: string } | null;
};

export type RecentFood = { readonly food: ShelfFood; readonly grams: number };

export type SavedMealItem = FoodRef & { readonly foodName: string; readonly grams: number };

export type SavedMeal = {
  readonly id: string;
  readonly name: string;
  /** How many portions it yields; only a recipe has it (014/FR-045). */
  readonly yieldPortions: number | null;
  readonly items: readonly SavedMealItem[];
};

/** A saved meal ready to load; `food` is null when it can no longer be logged. */
export type SavedMealView = {
  readonly id: string;
  readonly name: string;
  readonly yieldPortions: number | null;
  readonly items: readonly {
    readonly foodName: string;
    readonly grams: number;
    readonly food: ShelfFood | null;
  }[];
};

/** A named amount of one food in grams (014/FR-047): published with its source, or the member's. */
export type FoodMeasure = FoodRef & {
  readonly id: string | null;
  readonly label: string;
  readonly grams: number;
  readonly source: {
    readonly name: string;
    readonly page: number | null;
    readonly reference: string | null;
  } | null;
};

/** The diets of a saved meal, and the planned meals it is the dish of. */
export type MealTies = {
  readonly diets: readonly string[];
  readonly planned: readonly {
    readonly localDay: string; readonly mealSlot: string; readonly name: string;
  }[];
};

export type SavedMealInput = {
  readonly name: string;
  /** The meal was deleted and comes back, with the id and the ties it had. */
  readonly restored?: (MealTies & { readonly id: string }) | undefined;
  readonly yieldPortions: number | null;
  readonly items: readonly (FoodRef & { readonly grams: number })[];
};

export type SavedMealResult =
  | { readonly status: 'ok'; readonly id: string }
  | { readonly status: 'not_found'; readonly index: number | null };

export type ShelfView = {
  readonly recent: readonly RecentFood[];
  readonly favorites: readonly ShelfFood[];
  readonly avoided: readonly ShelfFood[];
  readonly savedMeals: readonly SavedMealView[];
  readonly ownFoods: readonly ShelfFood[];
  readonly measures: readonly FoodMeasure[];
};

export interface RecentFoodStore {
  /** The foods logged most recently, each once, with the grams of the last time. */
  recentFoods(memberId: string, limit: number): Promise<readonly (FoodRef & { grams: number })[]>;
}

export interface FoodShelfStore extends OwnFoodReader {
  ownFoods(memberId: string): Promise<readonly OwnFood[]>;
  /**
   * Writes the food. Its barcode leaves any other own food only when `moveBarcode` is true;
   * otherwise a code in use refuses the write with false (021/FR-003).
   */
  saveOwnFood(memberId: string, food: OwnFood, moveBarcode: boolean): Promise<boolean>;
  deleteOwnFood(memberId: string, id: string): Promise<boolean>;
  favorites(memberId: string): Promise<readonly FoodRef[]>;
  setFavorite(memberId: string, food: FoodRef, favorite: boolean): Promise<void>;
  avoided(memberId: string): Promise<readonly FoodRef[]>;
  setAvoided(memberId: string, food: FoodRef, avoided: boolean): Promise<void>;
  /** The published measures of the catalog and the member's own. */
  measures(memberId: string): Promise<readonly FoodMeasure[]>;
  addMeasure(memberId: string, measure: FoodMeasure & { readonly id: string }): Promise<void>;
  deleteMeasure(memberId: string, id: string): Promise<boolean>;
  savedMeals(memberId: string): Promise<readonly SavedMeal[]>;
  addMeal(memberId: string, meal: SavedMeal): Promise<void>;
  /**
   * Writes a deleted meal again with its ties, all of it or nothing. A meal that is already back
   * stays as it is; false when the id is not the member's.
   */
  restoreMeal(memberId: string, meal: SavedMeal, ties: MealTies): Promise<boolean>;
  /** Replaces a saved meal of the member; false when there is none with that id. */
  replaceMeal(memberId: string, meal: SavedMeal): Promise<boolean>;
  /** Deletes the meal and answers its ties; null when there is none with that id. */
  deleteMeal(memberId: string, id: string): Promise<MealTies | null>;
}

export type LabelInput = {
  readonly name: string;
  readonly brand: string | null;
  readonly portionGrams: number;
  readonly values: LabelValues;
  /** Absent keeps the code the food has; null removes it. */
  readonly barcode?: string | null | undefined;
  readonly moveBarcode?: boolean | undefined;
  /** The day of the label that an undo brings back; absent is now. */
  readonly savedAt?: string | undefined;
};

export type OwnFoodResult =
  | { readonly status: 'ok'; readonly food: ShelfFood }
  | { readonly status: 'not_found' }
  | { readonly status: 'barcode_taken' }
  | { readonly status: 'refused'; readonly reason: string };

const recentLimit = 12;

/**
 * Everything the member picks from when logging (014/FR-010 to FR-012, FR-045 to FR-047): recent
 * foods, favorites, saved meals and recipes, the foods they copied from a label, the foods they
 * marked to avoid, and the household measures of each.
 */
export default class FoodShelf {
  readonly #foods: LoggableFoods;

  readonly #shelf: FoodShelfStore;

  readonly #recent: RecentFoodStore;

  readonly #newId: () => string;

  readonly #now: () => Date;

  constructor(deps: {
    foods: LoggableFoods;
    shelf: FoodShelfStore;
    recent: RecentFoodStore;
    newId: () => string;
    now: () => Date;
  }) {
    this.#foods = deps.foods;
    this.#shelf = deps.shelf;
    this.#recent = deps.recent;
    this.#newId = deps.newId;
    this.#now = deps.now;
  }

  async view(memberId: string): Promise<ShelfView> {
    const recent = await this.#recent.recentFoods(memberId, recentLimit);
    const favorites = await this.#shelf.favorites(memberId);
    const avoided = await this.#shelf.avoided(memberId);
    const meals = await this.#shelf.savedMeals(memberId);
    const measures = await this.#shelf.measures(memberId);
    const ownFoods = (await this.#shelf.ownFoods(memberId)).map(FoodShelf.present);
    const refs: FoodRef[] = [
      ...recent, ...favorites, ...avoided, ...meals.flatMap((meal) => meal.items),
    ];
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
      avoided: avoided.flatMap((ref) => find(ref) ?? []),
      savedMeals: meals.map((meal) => ({
        id: meal.id,
        name: meal.name,
        yieldPortions: meal.yieldPortions,
        items: meal.items.map((item) => ({
          foodName: item.foodName, grams: item.grams, food: find(item),
        })),
      })),
      ownFoods,
      measures,
    };
  }

  /** Writes a new own food, or replaces the one the id names (014/FR-012, 021/FR-001). */
  async saveOwnFood(
    memberId: string,
    label: LabelInput,
    id: string | null = null,
  ): Promise<OwnFoodResult> {
    const stored = id === null ? null : (await this.#shelf.findOwnByIds(memberId, [id]))[0];
    if (stored === undefined) {
      return { status: 'not_found' };
    }
    const written = label.barcode ?? null;
    const typed = written === null ? null : Barcode.parse(written);
    if (written !== null && typed === null) {
      return { status: 'refused', reason: 'barcode-invalid' };
    }
    const made = OwnFood.fromLabel({
      ...label,
      id: id ?? this.#newId(),
      barcode: label.barcode === undefined ? stored?.barcode ?? null : typed,
      labelSavedAt: this.#labelDay(label.savedAt),
    });
    if (!made.ok) {
      return { status: 'refused', reason: made.reason };
    }
    return await this.#shelf.saveOwnFood(memberId, made.food, label.moveBarcode ?? false)
      ? { status: 'ok', food: FoodShelf.present(made.food) }
      : { status: 'barcode_taken' };
  }

  /** Now, or the earlier day of a label that an undo brings back (029/FR-005). */
  #labelDay(savedAt: string | undefined): Date {
    const now = this.#now();
    const earlier = savedAt === undefined ? now : new Date(savedAt);
    return earlier < now ? earlier : now;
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

  async setAvoided(memberId: string, ref: FoodRef, avoided: boolean): Promise<boolean> {
    if (!(await this.#known(memberId, ref))) {
      return false;
    }
    await this.#shelf.setAvoided(memberId, ref, avoided);
    return true;
  }

  /** Stores the member's own measure for a food; null when the food is not theirs to log. */
  async addMeasure(
    memberId: string,
    input: FoodRef & { readonly label: string; readonly grams: number },
  ): Promise<FoodMeasure | null> {
    if (!(await this.#known(memberId, input))) {
      return null;
    }
    const measure = { ...input, id: this.#newId(), source: null };
    await this.#shelf.addMeasure(memberId, measure);
    return measure;
  }

  async deleteMeasure(memberId: string, id: string): Promise<boolean> {
    return this.#shelf.deleteMeasure(memberId, id);
  }

  /**
   * Saves foods and grams under a name, as a new meal or in place of the one the id names. A
   * yield makes it a recipe (014/FR-045). A food that cannot be logged refuses it.
   */
  async saveMeal(
    memberId: string,
    input: SavedMealInput,
    id: string | null = null,
  ): Promise<SavedMealResult> {
    const foods = await this.#foods.find(memberId, input.items);
    const gone = foods.indexOf(null);
    if (gone !== -1) {
      return { status: 'not_found', index: gone };
    }
    const meal: SavedMeal = {
      id: id ?? input.restored?.id ?? this.#newId(),
      name: input.name,
      yieldPortions: input.yieldPortions,
      items: input.items.map((item, index) => ({
        foodId: item.foodId,
        ownFoodId: item.ownFoodId,
        foodName: FoodShelf.present(foods[index]!).name,
        grams: item.grams,
      })),
    };
    if (id === null && input.restored === undefined) {
      await this.#shelf.addMeal(memberId, meal);
      return { status: 'ok', id: meal.id };
    }
    const written = id === null
      ? await this.#shelf.restoreMeal(memberId, meal, input.restored!)
      : await this.#shelf.replaceMeal(memberId, meal);
    return written ? { status: 'ok', id: meal.id } : { status: 'not_found', index: null };
  }

  async deleteMeal(memberId: string, id: string): Promise<MealTies | null> {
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
        glycemicIndex: null,
        label: {
          barcode: food.barcode?.code ?? null, savedAt: food.labelSavedAt.toISOString(),
        },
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
      glycemicIndex: food.glycemicIndex,
      label: null,
    };
  }
}
