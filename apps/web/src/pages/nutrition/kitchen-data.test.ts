import { describe, expect, test } from 'bun:test';
import type { FoodShelfView, KitchenDish, ShelfFood } from '@x-nurse/contracts';
import { shelfWithout } from './amounts';
import {
  kitchenAnswer, lacksText, missingOf, pantryOf, shelfTitle, shelvesOf, withFood,
} from './kitchen-data';
import { labelOf } from './shelf-writes';

const food = (name: string, change: Partial<ShelfFood> = {}): ShelfFood => ({
  foodId: name,
  ownFoodId: null,
  name,
  brand: null,
  category: null,
  serving: null,
  per100: {},
  glycemicIndex: null,
  label: null,
  ...change,
});
const [egg, tomato, salt] = [food('Ovo'), food('Tomate'), food('Sal')];
const dish = (name: string, lacks: readonly ShelfFood[], has: readonly ShelfFood[] = []) => ({
  key: name,
  name,
  missing: lacks.length,
  foods: [
    ...lacks.map((one) => ({ food: one, grams: 10, atHome: false })),
    ...has.map((one) => ({ food: one, grams: 10, atHome: true })),
  ],
} as unknown as KitchenDish);

describe('029/FR-030 the kitchen', () => {
  test('puts one food in or out, once, and in its place', () => {
    expect(withFood([egg], tomato, true)).toEqual([tomato, egg]);
    expect(withFood([egg, tomato], tomato, true)).toEqual([egg, tomato]);
    expect(withFood([egg, tomato], egg, false)).toEqual([tomato]);
    expect(withFood([egg], salt, false)).toEqual([egg]);
  });

  test('shows after the foods of the dishes what no dish uses', () => {
    expect(pantryOf([{ food: egg, dishes: 4 }], [egg, salt]))
      .toEqual([{ food: egg, dishes: 4 }, { food: salt, dishes: null }]);
  });

  test('groups the dishes by what they lack and names each food once', () => {
    const [ready, near, far] = [dish('A', [], [egg]), dish('B', [egg]), dish('C', [egg, tomato])];
    expect(shelvesOf([ready, near, dish('D', [salt]), far]).map(({ missing, dishes }) => (
      [missing, dishes.map(({ key }) => key)]
    ))).toEqual([[0, ['A']], [1, ['B', 'D']], [2, ['C']]]);
    expect(missingOf(dish('E', [egg, egg], [salt]))).toEqual([egg]);
    expect([0, 1, 2].map(shelfTitle))
      .toEqual(['Você tem tudo', 'Falta 1 alimento', 'Faltam 2 alimentos']);
    expect(lacksText([egg])).toBe('Falta Ovo');
    expect(lacksText([egg, tomato, salt])).toBe('Faltam Ovo, Tomate e Sal');
  });

  test('answers first what can be cooked, and then what opens the nearest dish', () => {
    expect(kitchenAnswer(0, 0, dish('A', [egg]))).toBe('O que você tem em casa?');
    expect(kitchenAnswer(2, 0, undefined)).toBe('O que você tem em casa?');
    expect(kitchenAnswer(2, 1, undefined)).toBe('Dá para fazer 1 prato agora');
    expect(kitchenAnswer(2, 3, undefined)).toBe('Dá para fazer 3 pratos agora');
    expect(kitchenAnswer(2, 0, dish('Omelete', [egg]))).toBe('Falta só Ovo para Omelete');
    expect(kitchenAnswer(2, 0, dish('Omelete', [egg, tomato])))
      .toBe('Faltam 2 alimentos para o prato mais próximo');
  });
});

describe('029/FR-005 what an undo needs', () => {
  test('writes the label with the values of its portion, its code, and its day', () => {
    const savedAt = '2026-12-01T10:00:00.000Z';
    expect(labelOf(food('Barra', {
      serving: { unit: 'portion', grams: 30 } as unknown as ShelfFood['serving'],
      per100: {
        calories: 533.3333333333334, protein: 10, carbohydrate: 0, fat: 5,
      },
      label: { barcode: null, savedAt },
    }))).toEqual({
      name: 'Barra',
      brand: null,
      portionGrams: 30,
      values: {
        calories: 160,
        protein: 3,
        carbohydrate: 0,
        fat: 1.5,
        fiber: null,
        sodium: null,
        calcium: null,
      },
      barcode: null,
      savedAt,
    });
    expect(labelOf(egg)).toMatchObject({ portionGrams: 100, barcode: null });
  });

  test('a food on its way out is nowhere in the shelf', () => {
    const own = food('Barra', { foodId: null, ownFoodId: 'o1' });
    const shelf = {
      recent: [{ food: own, grams: 1 }, { food: egg, grams: 1 }],
      favorites: [own, egg],
      avoided: [own],
      ownFoods: [own],
      measures: [{ ownFoodId: 'o1' }, { ownFoodId: null }],
      savedMeals: [],
    } as unknown as FoodShelfView;
    expect(shelfWithout(shelf, new Set())).toBe(shelf);
    expect(shelfWithout(shelf, new Set(['o1']))).toMatchObject({
      recent: [{ food: egg }],
      favorites: [egg],
      avoided: [],
      ownFoods: [],
      measures: [{ ownFoodId: null }],
    });
  });
});
