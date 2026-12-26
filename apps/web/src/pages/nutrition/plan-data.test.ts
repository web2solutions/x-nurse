import { describe, expect, test } from 'bun:test';
import {
  adherenceText, canAdjust, massText, mealCount, nextWeekPairs, restorable, shoppingGroups,
  type PlanDay, type PlanMeal,
} from './plan-data';

const none = {
  calories: 0, protein: 0, carbohydrate: 0, fat: 0,
};
const day = (localDay: string, planned = true): PlanDay => ({
  localDay,
  planned: none,
  target: null,
  logged: null,
  meals: planned ? [{
    mealSlot: 'lunch', outcome: null, calories: 0, dish: null, items: [],
  }] : [],
});

describe('the plan on the screen', () => {
  test('a week goes to the next one without its free days and the days already gone', () => {
    const week = [day('2026-12-07'), day('2026-12-10', false), day('2026-12-11')];
    expect(nextWeekPairs(week, '2026-12-17')).toEqual([
      { fromDay: '2026-12-11', toDay: '2026-12-18' },
    ]);
    expect(nextWeekPairs([], '2026-12-17')).toEqual([]);
  });

  test('portions adjust only on an open day that still has a catalog food', () => {
    const open: PlanDay = {
      ...day('2026-12-19'),
      target: { ...none, calories: 2_000 },
      meals: [{
        mealSlot: 'lunch',
        outcome: null,
        calories: 100,
        dish: null,
        items: [{
          id: '1',
          foodName: 'Arroz',
          grams: 100,
          food: {
            foodId: '00000000-0000-4000-8000-000000000001',
            ownFoodId: null,
            name: 'Arroz',
            brand: null,
            category: 'Grãos',
            serving: null,
            label: null,
            glycemicIndex: null,
            per100: none,
          },
        }],
      }],
    };
    expect(canAdjust(open, '2026-12-19')).toBe(true);
    expect(canAdjust(open, '2026-12-20')).toBe(false);
    expect(canAdjust({ ...open, target: null }, '2026-12-19')).toBe(false);
  });

  test('amounts to buy, counts, and adherence read well', () => {
    expect([999, 1_000, 1_250].map(massText)).toEqual(['999 g', '1,00 kg', '1,25 kg']);
    expect([1, 2].map(mealCount)).toEqual(['1 refeição', '2 refeições']);
    expect(adherenceText({ planned: 0, eaten: 0 })).toBe('sem plano');
    expect(adherenceText({ planned: 4, eaten: 3 })).toBe('3 de 4');
  });

  test('the list follows the food groups, with own foods under their own name', () => {
    const line = (foodName: string, category: string | null) => ({
      key: foodName, foodName, category, grams: 1, ticked: false,
    });
    expect(shoppingGroups([line('Barra', null), line('Arroz', 'Grãos'), line('Aveia', 'Grãos')])
      .map(({ name, lines }) => [name, lines.length])).toEqual([
      ['Grãos', 2], ['Meus alimentos e outros', 1],
    ]);
  });

  test('029/FR-005 a replaced meal goes back only when every food can be saved again', () => {
    const food = {
      foodId: '11111111-1111-4111-8111-111111111111', ownFoodId: null, name: 'Arroz',
    } as NonNullable<PlanMeal['items'][number]['food']>;
    const meal = (foods: readonly (typeof food | null)[]): PlanMeal => ({
      mealSlot: 'lunch',
      outcome: null,
      calories: 0,
      dish: null,
      items: foods.map((one, index) => ({
        id: String(index), foodName: 'Arroz', grams: 77, food: one,
      })),
    });
    expect(restorable(undefined)).toEqual([]);
    expect(restorable(meal([food]))).toEqual([{ foodId: food.foodId, ownFoodId: null, grams: 77 }]);
    expect(restorable(meal([food, null]))).toBeNull();
  });
});
