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
    foodName: 'Aveia', category: 'Cereais', grams: 40, glycemicIndex: 55, carbohydrate: 24, digestibleCarbohydrate: 20,
  }],
  nutrients: { iron: { amount: 2, known: 1 } },
  ...change,
} as RecipeSummaryView);

describe('029/FR-009 the glycemic index of a meal', () => {
  test('weighs each index by its carbohydrate and names the foods without one', () => {
    expect(glycemicOf([
      {
        name: 'Arroz', whole: 30, carbohydrate: 30, index: 70,
      },
      {
        name: 'Banana', whole: 10, carbohydrate: 10, index: 50,
      },
      {
        name: 'Tomate', whole: 2, carbohydrate: 2, index: null,
      },
      {
        name: 'Azeite', whole: 0, carbohydrate: 0, index: null,
      },
    ])).toEqual({
      kind: 'value', value: 65, share: 40 / 42, missing: ['Tomate'],
    });
  });

  test('has a number at 75% of the carbohydrate, and none below it', () => {
    const at = (carbohydrate: number) => glycemicOf([
      {
        name: 'Arroz', whole: carbohydrate, carbohydrate, index: 70,
      },
      {
        name: 'Quinoa', whole: 100 - carbohydrate, carbohydrate: 100 - carbohydrate, index: null,
      },
    ]);
    expect(at(75).kind).toBe('value');
    expect(at(74)).toEqual({ kind: 'unknown', missing: ['Quinoa'] });
  });

  test('does not apply without carbohydrate, and is unknown when a food does not say', () => {
    expect(glycemicOf([])).toEqual({ kind: 'little' });
    expect(glycemicOf([{
      name: 'Couve', whole: 4.9, carbohydrate: 4.9, index: null,
    }])).toEqual({ kind: 'little' });
    expect(glycemicOf([
      {
        name: 'Arroz', whole: 40, carbohydrate: 40, index: 70,
      },
      {
        name: 'Barra', whole: null, carbohydrate: null, index: null,
      },
    ])).toEqual({ kind: 'unknown', missing: ['Barra'] });
  });

  // The same foods as a meal and as a recipe: both paths must say the same.
  const paths = (foods: readonly {
    name: string; carbohydrate: number; fiber: number | null; index: number | null;
  }[]) => [
    mealOf(foods.map(({
      name, carbohydrate, fiber, index,
    }) => ({
      food: food({ name, per100: { carbohydrate, fiber }, glycemicIndex: index }), grams: 100,
    }))).glycemic,
    mealOfRecipe(dish({
      plate: foods.map(({
        name, carbohydrate, fiber, index,
      }) => ({
        foodName: name,
        category: null,
        grams: 100,
        glycemicIndex: index,
        carbohydrate,
        digestibleCarbohydrate: fiber === null && carbohydrate > 0
          ? null : Math.max(0, carbohydrate - (fiber ?? 0)),
      })),
    })).glycemic,
  ];
  const rice = (carbohydrate: number) => ({
    name: 'Arroz', carbohydrate, fiber: 0, index: 70,
  });
  const trace = (name: string, carbohydrate: number) => ({
    name, carbohydrate, fiber: 0, index: null,
  });

  test('029/AC-009.1 names every fraction without an index, at, below, and above 75%', () => {
    const three = (each: number) => [trace('Alho', each), trace('Salsa', each), trace('Ovo', each)];
    const missing = ['Alho', 'Salsa', 'Ovo'];
    paths([rice(5), ...three(0.75)]).forEach((estimate) => {
      expect(estimate).toEqual({ kind: 'unknown', missing });
    });
    paths([rice(6.75), ...three(0.75)]).forEach((estimate) => {
      expect(estimate).toEqual({
        kind: 'value', value: 70, share: 0.75, missing,
      });
    });
    paths([rice(12), ...three(0.25)]).forEach((estimate) => {
      expect(estimate).toMatchObject({ kind: 'value', value: 70, missing });
    });
  });

  test('029/AC-009.2 counts a food of unknown fiber as not covered, and never as zero fiber', () => {
    const bread = (carbohydrate: number) => ({
      name: 'Pão', carbohydrate, fiber: null, index: 75,
    });
    paths([rice(30), bread(10)]).forEach((estimate) => {
      expect(estimate).toEqual({
        kind: 'value', value: 70, share: 0.75, missing: ['Pão'],
      });
    });
    paths([rice(30), bread(11)]).forEach((estimate) => {
      expect(estimate).toEqual({ kind: 'unknown', missing: ['Pão'] });
    });
    // It may be under 5 g without the fiber nobody knows.
    paths([rice(4.5), bread(1)]).forEach((estimate) => {
      expect(estimate).toEqual({ kind: 'unknown', missing: ['Pão'] });
    });
    paths([rice(3), bread(1)]).forEach((estimate) => {
      expect(estimate).toEqual({ kind: 'little' });
    });
    // No carbohydrate, no fiber to know.
    paths([rice(30), { ...bread(0), name: 'Frango' }]).forEach((estimate) => {
      expect(estimate).toMatchObject({ kind: 'value', share: 1, missing: [] });
    });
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
