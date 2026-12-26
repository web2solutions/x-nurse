import {
  DiaryEntry, OwnFood, Portion, type Food, type MealSlot, type PortionUnit,
} from '@x-nurse/domain';
import type LoggableFoods from './loggable-foods';
import type { FoodRef } from './loggable-foods';

/** Persists diary entries (008/FR-003). */
export interface DiaryEntryStore {
  /** Writes every entry or none (014/FR-002) and answers their ids in order. */
  append(entries: readonly DiaryEntry[]): Promise<readonly string[]>;
}

/** Writes the catalog link a Suplementos row already identifies (XNU-131). */
export interface CatalogLinkWriter {
  link(input: { memberId: string; foodId: string; productId: string }): Promise<void>;
}

/** One food of a meal. */
export type MealItem = FoodRef & {
  readonly quantity: number;
  readonly unit: PortionUnit;
  readonly mealSlot: MealSlot | null;
  readonly eatenAt: string | null;
};

export type LoggedEntry = {
  readonly id: string;
  readonly entry: DiaryEntry;
  /** The catalog group of the food; null for an own food or one that left the catalog. */
  readonly category: string | null;
  /** Published for the catalog food; null for the others (029/FR-009). */
  readonly glycemicIndex: number | null;
};

export type LogMealResult =
  | { readonly status: 'ok'; readonly entries: readonly LoggedEntry[] }
  | { readonly status: 'not_found'; readonly index: number }
  | { readonly status: 'refused'; readonly index: number; readonly reason: string };

/** The foods of a meal checked and turned into entries, with nothing written yet. */
export type PreparedMeal =
  | {
    readonly status: 'ok';
    readonly entries: readonly DiaryEntry[];
    readonly foods: readonly (Food | OwnFood)[];
  }
  | Exclude<LogMealResult, { status: 'ok' }>;

/**
 * Logs the foods of a meal in one step (014/FR-002). Every food is checked before the first
 * write, and the store writes them together, so a meal is never half saved.
 */
export default class LogMeal {
  readonly #foods: LoggableFoods;

  readonly #diary: DiaryEntryStore;

  readonly #links: CatalogLinkWriter | null;

  constructor(deps: {
    foods: LoggableFoods;
    diary: DiaryEntryStore;
    links?: CatalogLinkWriter | null;
  }) {
    this.#foods = deps.foods;
    this.#diary = deps.diary;
    this.#links = deps.links ?? null;
  }

  async prepare(input: {
    memberId: string;
    localDay: string;
    items: readonly MealItem[];
  }): Promise<PreparedMeal> {
    const { memberId, localDay, items } = input;
    const foods = await this.#foods.find(memberId, items);
    const entries: DiaryEntry[] = [];
    const ready: (Food | OwnFood)[] = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]!;
      const food = foods[index] ?? null;
      if (food === null) {
        return { status: 'not_found', index };
      }
      const grams = Portion.toGrams(item.quantity, item.unit, food instanceof OwnFood
        ? { sizeGrams: food.portionGrams, markedDefault: false }
        : { sizeGrams: food.servingSizeGrams, markedDefault: food.servingMarkedDefault });
      if (!grams.ok) {
        return { status: 'refused', index, reason: grams.reason };
      }
      if (!(food instanceof OwnFood) && food.retired) {
        return { status: 'refused', index, reason: 'food-retired' };
      }
      if (!(food instanceof OwnFood) && food.leftoverPharmacopoeia) {
        return { status: 'refused', index, reason: 'food-leftover' };
      }
      ready.push(food);
      entries.push(DiaryEntry.log({
        memberId,
        localDay,
        food,
        grams: grams.grams,
        mealSlot: item.mealSlot,
        eatenAt: item.eatenAt,
      }));
    }
    return { status: 'ok', entries, foods: ready };
  }

  async log(input: {
    memberId: string;
    localDay: string;
    items: readonly MealItem[];
  }): Promise<LogMealResult> {
    const meal = await this.prepare(input);
    if (meal.status !== 'ok') {
      return meal;
    }
    const { entries, foods } = meal;
    const ids = await this.#diary.append(entries);
    await this.link(input.memberId, foods);
    return {
      status: 'ok',
      entries: entries.map((entry, index) => {
        const food = foods[index]!;
        return {
          id: ids[index]!,
          entry,
          category: food instanceof OwnFood ? null : food.category,
          glycemicIndex: food instanceof OwnFood ? null : food.glycemicIndex,
        };
      }),
    };
  }

  /** A Suplementos food links to the catalog only when its row names a product (XNU-131). */
  async link(memberId: string, foods: readonly (Food | OwnFood)[]): Promise<void> {
    const links = this.#links;
    if (links === null) {
      return;
    }
    await foods.reduce(async (previous, food) => {
      await previous;
      if (food instanceof OwnFood || food.category !== 'Suplementos' || food.catalogProductId === null) {
        return;
      }
      await links.link({ memberId, foodId: food.id, productId: food.catalogProductId });
    }, Promise.resolve());
  }
}
