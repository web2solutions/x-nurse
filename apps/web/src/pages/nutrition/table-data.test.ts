import { describe, expect, test } from 'bun:test';
import type { NutritionDayView } from '@x-nurse/contracts';
import { mealOf } from './meal-data';
import { energyOf, type PlanDay } from './plan-data';
import { firstMeal, tableOfDay, tableOfPlan } from './table-data';

const entry = (mealSlot: string | null, change = {}) => ({
  id: String(mealSlot),
  foodId: 'f1',
  ownFoodId: null,
  foodName: 'Arroz',
  category: 'Grãos',
  glycemicIndex: 73,
  grams: 200,
  nutrients: {
    calories: 260, protein: 5, carbohydrate: 56, fat: 1, fiber: 0, zinc: null,
  },
  mealSlot,
  eatenAt: null,
  ...change,
});
const planned = (mealSlot: string, outcome: string | null = null) => ({
  mealSlot,
  outcome,
  calories: 100,
  items: [{
    id: 'i', foodName: 'Sumiu', grams: 50, food: null,
  }],
});
const day = (entries: object[], plan: object[]) => (
  { entries, plan } as unknown as NutritionDayView
);

describe('029/FR-016 the meals of a day on the plate', () => {
  test('what was eaten comes before the plan, and a food without a meal keeps its plate', () => {
    const meals = tableOfDay(day(
      [entry('lunch'), entry(null)],
      [planned('lunch'), planned('dinner'), planned('breakfast', 'eaten')],
    ));
    expect(meals.map(({ slot, state }) => [slot, state]))
      .toEqual([['lunch', 'logged'], ['dinner', 'planned'], [null, 'logged']]);
    expect(meals[1]!.gone).toEqual(['Sumiu']);
    expect(mealOf(meals[1]!.portions).calories).toBeNull();
  });

  test('029/FR-022 today in Semana the diary takes the place of the plan', () => {
    const today = {
      meals: [planned('lunch', 'eaten'), planned('dinner')],
      planned: { calories: 200 },
      logged: {
        consumed: { calories: 520 },
        ahead: 100,
        meals: [
          { mealSlot: 'breakfast', calories: 260, foods: [entry('breakfast')] },
          { mealSlot: 'lunch', calories: 260, foods: [entry('lunch')] },
          { mealSlot: null, calories: 260, foods: [entry(null)] },
        ],
      },
    } as unknown as PlanDay;
    const meals = tableOfPlan(today);
    expect(meals.map(({ slot, state }) => [slot, state])).toEqual([
      ['breakfast', 'logged'], ['lunch', 'logged'], ['dinner', 'planned'], [null, 'logged'],
    ]);
    expect(meals[1]!.portions[0]!.grams).toBe(200);
    expect(mealOf(meals[1]!.portions).calories).toBeCloseTo(260);
    expect(energyOf(today)).toBe(620);
    expect(energyOf({ ...today, logged: null })).toBe(200);
  });

  test('a logged entry gives back the values it was saved with', () => {
    const [lunch] = tableOfDay(day([entry('lunch')], []));
    const meal = mealOf(lunch!.portions);
    expect(meal.calories).toBeCloseTo(260);
    expect(meal.carbohydrate).toBeCloseTo(56);
    expect(meal.nutrients.zinc).toBeUndefined();
    expect(meal.glycemic).toMatchObject({ kind: 'value', value: 73 });
    const [none] = tableOfDay(day([entry('lunch', { grams: 0 })], []));
    expect(mealOf(none!.portions).calories).toBeNull();
  });

  test('starts at the next planned meal, then at the last one eaten', () => {
    const meals = tableOfDay(day([entry('morning-snack')], [planned('breakfast'), planned('dinner')]));
    expect(firstMeal(meals, 'lunch')?.slot).toBe('dinner');
    expect(firstMeal(meals, 'supper')?.slot).toBe('morning-snack');
    expect(firstMeal(meals, null)?.slot).toBe('breakfast');
    expect(firstMeal([], 'lunch')).toBeUndefined();
  });
});
