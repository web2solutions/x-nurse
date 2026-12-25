import { describe, expect, test } from 'bun:test';
import type { RecipeSummaryView, ShelfFood } from '@x-nurse/contracts';
import {
  glycemicOf, macrosOf, mealOf, mealOfRecipe, mostOfDay,
} from './meal-data';

const food = (change: Partial<ShelfFood>): ShelfFood => ({
  foodId: 'f1',
  ownFoodId: null,
  name: 'Arroz',
  brand: null,
  category: 'Cereais',
  serving: null,
  per100: {
    calories: 130, protein: 2, carbohydrate: 28, fat: 0, fiber: 2, iron: 1, sodium: 5,
  },
  glycemicIndex: 73,
  label: null,
  ...change,
});

const dish = (change: Partial<RecipeSummaryView>) => ({
  calories: 100,
  protein: 10,
  carbohydrate: 20,
  fat: 3,
  plate: [{
    foodName: 'Aveia', category: 'Cereais', grams: 40, glycemicIndex: 55, digestibleCarbohydrate: 20,
  }],
  nutrients: { iron: { amount: 2, known: 1 } },
  ...change,
} as RecipeSummaryView);

describe('029/FR-009 the glycemic index of a meal', () => {
  test('weighs each index by its carbohydrate and names the foods without one', () => {
    expect(glycemicOf([
      { name: 'Arroz', carbohydrate: 30, index: 70 },
      { name: 'Banana', carbohydrate: 10, index: 50 },
      { name: 'Tomate', carbohydrate: 2, index: null },
      { name: 'Azeite', carbohydrate: 0, index: null },
    ])).toEqual({
      kind: 'value', value: 65, share: 40 / 42, missing: ['Tomate'],
    });
  });

  test('has a number at 75% of the carbohydrate, and none below it', () => {
    const at = (carbohydrate: number) => glycemicOf([
      { name: 'Arroz', carbohydrate, index: 70 },
      { name: 'Quinoa', carbohydrate: 100 - carbohydrate, index: null },
    ]);
    expect(at(75).kind).toBe('value');
    expect(at(74)).toEqual({ kind: 'unknown', missing: ['Quinoa'] });
  });

  test('does not apply without carbohydrate, and is unknown when a food does not say', () => {
    expect(glycemicOf([])).toEqual({ kind: 'little' });
    expect(glycemicOf([{ name: 'Couve', carbohydrate: 4.9, index: null }])).toEqual({ kind: 'little' });
    expect(glycemicOf([
      { name: 'Arroz', carbohydrate: 40, index: 70 },
      { name: 'Barra', carbohydrate: null, index: null },
    ])).toEqual({ kind: 'unknown', missing: ['Barra'] });
  });
});

describe('029/FR-008 the whole meal', () => {
  test('adds the foods, and counts those that have each value', () => {
    const meal = mealOf([
      { food: food({}), grams: 200 },
      { food: food({ foodId: 'f2', name: 'Tofu', per100: { calories: 76, protein: 8 } }), grams: 50 },
    ]);
    expect(meal.calories).toBe(298);
    expect(meal.protein).toBe(8);
    expect(meal.carbohydrate).toBeNull();
    expect(meal.foods).toBe(2);
    expect(meal.nutrients.iron).toEqual({ amount: 2, known: 1 });
    expect(meal.nutrients.vitaminC).toBeUndefined();
    expect(meal.glycemic).toEqual({ kind: 'unknown', missing: ['Tofu'] });
    expect(mealOf([{ food: food({}), grams: 100 }]).glycemic)
      .toEqual({
        kind: 'value', value: 73, share: 1, missing: [],
      });
  });

  test('scales a recipe, and keeps an unknown value unknown', () => {
    const meal = mealOfRecipe(dish({ protein: null }), 2);
    expect([meal.calories, meal.protein, meal.fat]).toEqual([200, null, 6]);
    expect(meal.nutrients.iron).toEqual({ amount: 4, known: 1 });
    expect(meal.glycemic).toMatchObject({ kind: 'value', value: 55 });
  });

  test('names what covers most of the day, without sodium', () => {
    const per100 = { iron: 4, zinc: 1, sodium: 3000 };
    const meal = mealOf([{ food: food({ per100 }), grams: 100 }]);
    expect(mostOfDay(meal, { iron: 8, zinc: 10, sodium: 1500 }, 1)).toEqual([{ key: 'iron', share: 0.5 }]);
    expect(mostOfDay(meal, {}, 2)).toEqual([]);
  });

  test('adds the dishes of a day, and says when one has no value', () => {
    expect(macrosOf([dish({}), dish({ fat: null })]))
      .toEqual({ protein: 20, carbohydrate: 40, fat: null });
  });
});
