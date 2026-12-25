import type { RecipeSummaryView, ShelfFood } from '@x-nurse/contracts';
import { nutrientSheet } from '../../nutrients';
import { macros, type Macro } from './amounts';

/** A food in the sum of the glycemic index: its carbohydrate without fiber, and its own index. */
export type CarbohydrateSource = {
  readonly name: string; readonly carbohydrate: number | null; readonly index: number | null;
};

export type GlycemicEstimate =
  /** So little carbohydrate that an index says nothing. */
  | { readonly kind: 'little' }
  | { readonly kind: 'unknown'; readonly missing: readonly string[] }
  | {
    readonly kind: 'value'; readonly value: number;
    /** The part of the carbohydrate with a published index, from 0 to 1. */
    readonly share: number;
    readonly missing: readonly string[];
  };

/** Everything a whole meal supplies (029/FR-008). */
export type Meal = Readonly<Record<Macro | 'calories', number | null>> & {
  readonly foods: number;
  readonly nutrients: Readonly<Record<string, { readonly amount: number; readonly known: number }>>;
  readonly glycemic: GlycemicEstimate;
};

const leastCarbohydrate = 5;
const leastShare = 0.75;

/**
 * The index of a mixed meal: the published index of each food, weighted by its carbohydrate
 * without fiber. Below three quarters of the carbohydrate there is no number (029/FR-009).
 */
export function glycemicOf(sources: readonly CarbohydrateSource[]): GlycemicEstimate {
  const total = sources.reduce((sum, { carbohydrate }) => sum + (carbohydrate ?? 0), 0);
  const missing = sources
    .filter(({ carbohydrate, index }) => (
      carbohydrate === null || (index === null && carbohydrate >= 1)
    ))
    .map(({ name }) => name);
  if (sources.some(({ carbohydrate }) => carbohydrate === null)) {
    return { kind: 'unknown', missing };
  }
  if (total < leastCarbohydrate) {
    return { kind: 'little' };
  }
  const known = sources.filter(({ index }) => index !== null);
  const covered = known.reduce((sum, { carbohydrate }) => sum + carbohydrate!, 0);
  return covered / total < leastShare ? { kind: 'unknown', missing } : {
    kind: 'value',
    value: Math.round(
      known.reduce((sum, { carbohydrate, index }) => sum + carbohydrate! * index!, 0) / covered,
    ),
    share: covered / total,
    missing,
  };
}

type Portion = { readonly food: ShelfFood; readonly grams: number };

/** The meal of the foods and grams chosen so far. */
export function mealOf(portions: readonly Portion[]): Meal {
  const whole = (key: Macro | 'calories'): number | null => (
    portions.some(({ food }) => typeof food.per100[key] !== 'number')
      ? null
      : portions.reduce((sum, { food, grams }) => sum + (food.per100[key]! * grams) / 100, 0)
  );
  const nutrients: Record<string, { amount: number; known: number }> = {};
  portions.forEach(({ food, grams }) => {
    nutrientSheet(food.per100, food.ownFoodId === null).flatMap(({ lines }) => lines)
      .forEach(({ key, per100 }) => {
        if (per100 !== null) {
          const { amount = 0, known = 0 } = nutrients[key] ?? {};
          nutrients[key] = { amount: amount + (per100 * grams) / 100, known: known + 1 };
        }
      });
  });
  return {
    calories: whole('calories'),
    protein: whole('protein'),
    carbohydrate: whole('carbohydrate'),
    fat: whole('fat'),
    foods: portions.length,
    nutrients,
    glycemic: glycemicOf(portions.map(({ food, grams }) => ({
      name: food.name,
      carbohydrate: typeof food.per100.carbohydrate === 'number'
        ? (Math.max(0, food.per100.carbohydrate - (food.per100.fiber ?? 0)) * grams) / 100
        : null,
      index: food.glycemicIndex,
    }))),
  };
}

/** The meal of some portions of a catalog recipe. */
export function mealOfRecipe(recipe: RecipeSummaryView, portions = 1): Meal {
  const whole = (value: number | null) => (value === null ? null : value * portions);
  return {
    calories: whole(recipe.calories),
    protein: whole(recipe.protein),
    carbohydrate: whole(recipe.carbohydrate),
    fat: whole(recipe.fat),
    foods: recipe.plate.length,
    nutrients: Object.fromEntries(Object.entries(recipe.nutrients).map(([key, value]) => (
      [key, { ...value, amount: value.amount * portions }]
    ))),
    glycemic: glycemicOf(recipe.plate.map((food) => ({
      name: food.foodName,
      carbohydrate: whole(food.digestibleCarbohydrate),
      index: food.glycemicIndex,
    }))),
  };
}

/** The vitamins and minerals that cover most of the day, sodium aside: more of it is no merit. */
export function mostOfDay(
  meal: Meal,
  reference: Readonly<Record<string, number>>,
  count: number,
): { key: string; share: number }[] {
  return Object.entries(meal.nutrients)
    .flatMap(([key, { amount }]) => {
      const day = reference[key];
      return day === undefined || key === 'sodium' || key === 'fiber' ? [] : [{ key, share: amount / day }];
    })
    .sort((left, right) => right.share - left.share)
    .slice(0, count);
}

/** The macronutrients of several dishes together; null when one of them has no value. */
export function macrosOf(dishes: readonly RecipeSummaryView[]): Record<Macro, number | null> {
  const [protein, carbohydrate, fat] = macros.map((macro) => (
    dishes.some((dish) => dish[macro] === null)
      ? null
      : dishes.reduce((sum, dish) => sum + dish[macro]!, 0)
  ));
  return { protein: protein!, carbohydrate: carbohydrate!, fat: fat! };
}
