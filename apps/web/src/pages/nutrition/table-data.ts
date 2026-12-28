import {
  mealSlots, type DiaryEntryView, type MealSlot, type NutritionDayView, type OfferedDish,
  type ShelfFood,
} from '@x-nurse/contracts';
import { nutrientIn } from './amounts';
import { loggedIn, type PlanDay, type PlanMeal } from './plan-data';
import { say } from '../../say';

/** One meal of a day, as it goes on the plate. */
export type TableMeal = {
  /** Null for what was logged without a meal. */
  readonly slot: MealSlot | null;
  /** A suggested meal is a calculation: it is not in the diary or in the plan. */
  readonly state: 'logged' | 'planned' | 'suggested';
  /** The name of the dish, when the foods make one. */
  readonly dish: string | null;
  /** The size of the plate when it opens. */
  readonly size: number;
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

type LoggedFood = Pick<
DiaryEntryView,
'foodId' | 'ownFoodId' | 'foodName' | 'category' | 'glycemicIndex' | 'grams' | 'nutrients'
>;

/** A logged entry holds the values of its grams, so they go back to 100 g. */
function loggedPortion(entry: LoggedFood): TableMeal['portions'][number] {
  return {
    grams: entry.grams,
    food: {
      ...unknownFood(entry.foodName ?? say('Alimento')),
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
  dish: meal.dish?.name ?? null,
  size: 1,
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
        dish: null,
        size: 1,
        calories: entries.reduce((total, { nutrients }) => total + (nutrients.calories ?? 0), 0),
        portions: entries.map(loggedPortion),
        gone: [],
      }];
    }
    const planned = day.plan.find((meal) => meal.mealSlot === slot && meal.outcome === null);
    return planned === undefined ? [] : [plannedMeal(planned)];
  });
}

/** The meals of a day of the week. Today, what the diary has takes the place of the plan. */
export const tableOfPlan = (day: PlanDay): TableMeal[] => (
  [...mealSlots, null].flatMap((slot): TableMeal[] => {
    const logged = loggedIn(day, slot);
    if (logged !== undefined) {
      return [{
        slot,
        state: 'logged',
        dish: null,
        size: 1,
        calories: logged.calories,
        portions: logged.foods.map(loggedPortion),
        gone: [],
      }];
    }
    const meal = day.meals.find(({ mealSlot }) => mealSlot === slot);
    return meal === undefined ? [] : [plannedMeal(meal)];
  })
);

export const offeredKey = (dish: Pick<OfferedDish, 'recipeId' | 'savedMealId'>): string => (
  dish.recipeId ?? dish.savedMealId ?? ''
);

const portionEnergy = (dish: Pick<OfferedDish, 'foods'>): number => (
  dish.foods.reduce((sum, { food, grams }) => sum + nutrientIn(food, 'calories', grams), 0)
);

/** The energy of a dish at the size that fits the day. */
export const offeredEnergy = (dish: OfferedDish): number => portionEnergy(dish) * dish.scale;

/** A dish that fits a meal, as it goes on the plate (029/FR-010). */
export const tableOfDish = (slot: MealSlot, dish: OfferedDish): TableMeal => ({
  slot,
  state: 'suggested',
  dish: dish.name,
  size: dish.scale,
  calories: portionEnergy(dish),
  portions: dish.foods,
  gone: [],
});

/** The meals of the day with a dish in the place of one of them, in the order of the day. */
export const withDish = (meals: readonly TableMeal[], dish: TableMeal): TableMeal[] => (
  [...meals.filter(({ slot }) => slot !== dish.slot), dish].sort((left, right) => {
    const at = ({ slot }: TableMeal) => (
      slot === null ? mealSlots.length : mealSlots.indexOf(slot)
    );
    return at(left) - at(right);
  })
);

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
