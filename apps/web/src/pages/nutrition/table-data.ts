import {
  mealSlots, type DiaryEntryView, type MealSlot, type NutritionDayView, type ShelfFood,
} from '@x-nurse/contracts';
import type { PlanDay, PlanMeal } from './plan-data';

/** One meal of a day, as it goes on the plate. */
export type TableMeal = {
  /** Null for what was logged without a meal. */
  readonly slot: MealSlot | null;
  readonly state: 'logged' | 'planned';
  readonly calories: number;
  readonly portions: readonly { readonly food: ShelfFood; readonly grams: number }[];
  /** The foods that left the catalog: they are named, and their values are unknown. */
  readonly gone: readonly string[];
};

const unknownFood = (name: string): ShelfFood => ({
  foodId: null,
  ownFoodId: null,
  name,
  brand: null,
  category: null,
  serving: null,
  per100: {},
  glycemicIndex: null,
  label: null,
});

/** A logged entry holds the values of its grams, so they go back to 100 g. */
function loggedPortion(entry: DiaryEntryView): TableMeal['portions'][number] {
  return {
    grams: entry.grams,
    food: {
      ...unknownFood(entry.foodName ?? 'Alimento'),
      foodId: entry.foodId,
      ownFoodId: entry.ownFoodId,
      category: entry.category,
      glycemicIndex: entry.glycemicIndex,
      per100: Object.fromEntries(Object.entries(entry.nutrients).map(([key, value]) => (
        [key, value === null || entry.grams === 0 ? null : (value * 100) / entry.grams]
      ))),
    },
  };
}

const plannedMeal = (meal: PlanMeal): TableMeal => ({
  slot: meal.mealSlot,
  state: 'planned',
  calories: meal.calories,
  portions: meal.items.map(({ food, foodName, grams }) => (
    { food: food ?? unknownFood(foodName), grams }
  )),
  gone: meal.items.filter(({ food }) => food === null).map(({ foodName }) => foodName),
});

/** The meals of a day that have food. What was eaten comes before what was planned. */
export function tableOfDay(day: NutritionDayView): TableMeal[] {
  return [...mealSlots, null].flatMap((slot): TableMeal[] => {
    const entries = day.entries.filter((entry) => entry.mealSlot === slot);
    if (entries.length > 0) {
      return [{
        slot,
        state: 'logged',
        calories: entries.reduce((total, { nutrients }) => total + (nutrients.calories ?? 0), 0),
        portions: entries.map(loggedPortion),
        gone: [],
      }];
    }
    const planned = day.plan.find((meal) => meal.mealSlot === slot && meal.outcome === null);
    return planned === undefined ? [] : [plannedMeal(planned)];
  });
}

export const tableOfPlan = (day: PlanDay): TableMeal[] => mealSlots.flatMap((slot) => {
  const meal = day.meals.find(({ mealSlot }) => mealSlot === slot);
  return meal === undefined ? [] : [plannedMeal(meal)];
});

/** The meal to show first: the next one still planned, then the last one eaten. */
export function firstMeal(
  meals: readonly TableMeal[],
  now: MealSlot | null,
): TableMeal | undefined {
  const from = now === null ? 0 : mealSlots.indexOf(now);
  return meals.find(({ slot, state }) => (
    state === 'planned' && slot !== null && mealSlots.indexOf(slot) >= from
  ))
    ?? [...meals].reverse().find(({ state }) => state === 'logged')
    ?? meals[0];
}
