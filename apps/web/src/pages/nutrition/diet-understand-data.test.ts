import { describe, expect, test } from 'bun:test';
import type { DietPageView, RecipeSummaryView } from '@x-nurse/contracts';
import {
  carbColumns, illustratedMeal, macroMeans, meanOf, menuEnergies,
} from './diet-understand-data';

const recipe = (
  name: string,
  change: Partial<RecipeSummaryView> = {},
): RecipeSummaryView => ({
  id: '11111111-1111-4111-8111-111111111111',
  slug: name,
  name,
  occasion: 'meal',
  yieldPortions: 1,
  diets: ['cetogenica'],
  calories: 400,
  protein: 20,
  carbohydrate: 8,
  fat: 30,
  phase: null,
  plate: [{
    foodName: 'Ovo', category: 'Ovos', grams: 100, glycemicIndex: null, carbohydrate: 1, digestibleCarbohydrate: 1,
  }],
  nutrients: {},
  ...change,
});

const page = (change: Partial<DietPageView> = {}): DietPageView => ({
  slug: 'cetogenica',
  name: 'Cetogênica',
  summary: 'Pouco carboidrato.',
  body: 'Um.\n\nDois.',
  quiz: [],
  recipes: [
    recipe('A', {
      protein: 10,
      carbohydrate: 6,
      fat: 20,
      plate: [{
        foodName: 'Ovo', category: 'Ovos', grams: 50, glycemicIndex: null, carbohydrate: 1, digestibleCarbohydrate: 1,
      }],
    }),
    recipe('B', {
      id: '22222222-2222-4222-8222-222222222222',
      protein: 30,
      carbohydrate: null,
      fat: 40,
      plate: [
        {
          foodName: 'Ovo', category: 'Ovos', grams: 50, glycemicIndex: null, carbohydrate: 1, digestibleCarbohydrate: 1,
        },
        {
          foodName: 'Folha', category: 'Vegetais', grams: 80, glycemicIndex: null, carbohydrate: 2, digestibleCarbohydrate: 1,
        },
      ],
    }),
    recipe('Doce', { occasion: 'dessert', protein: 99 }),
  ],
  menus: [],
  lowEnergyToday: false,
  tray: { maxCarbohydrate: 10, foods: [] },
  ...change,
});

describe('029/FR-046 catalog numbers of Entenda a dieta', () => {
  test('the mean ignores a missing nutrient, and all missing is a gap', () => {
    expect(meanOf(page().recipes.filter(({ occasion }) => occasion === 'meal'), 'protein')).toBe(20);
    expect(meanOf(page().recipes.filter(({ occasion }) => occasion === 'meal'), 'carbohydrate')).toBe(6);
    expect(meanOf([recipe('Sem', { fat: null })], 'fat')).toBeNull();
  });

  test('the illustrated meal is the meal with the most foods', () => {
    expect(illustratedMeal(page())?.name).toBe('B');
  });

  test('macro means use only meal recipes', () => {
    expect(macroMeans(page())).toEqual([
      { key: 'protein', grams: 20 },
      { key: 'carbohydrate', grams: 6 },
      { key: 'fat', grams: 30 },
    ]);
  });

  test('the carbohydrate ceiling appears only when the diet stores one', () => {
    expect(carbColumns(page())?.map(({ name, grams }) => [name, grams])).toEqual([
      ['A', 6],
      ['B', null],
    ]);
    expect(carbColumns(page({ tray: { maxCarbohydrate: null, foods: [] } }))).toBeNull();
    expect(carbColumns(page({ tray: null }))).toBeNull();
  });

  test('a menu in review or a dish without energy does not invent the day', () => {
    expect(menuEnergies(page())).toBeNull();
    const dish = recipe('Prato');
    const menus = (['training', 'rest'] as const).flatMap((dayKind) => (
      Array.from({ length: 6 }, (_, index) => ({
        dayKind,
        occasion: 'meal' as const,
        recipe: { ...dish, id: `${dayKind}-${index}`, calories: 200 },
        serveAt: null,
      }))
    ));
    expect(menuEnergies(page({ menus }))).toEqual([
      { kind: 'training', kcal: 1200 },
      { kind: 'rest', kcal: 1200 },
    ]);
    expect(menuEnergies(page({
      menus: menus.map((menu, index) => (
        index === 0 ? { ...menu, recipe: { ...menu.recipe, calories: null } } : menu
      )),
    }))?.[0]).toEqual({ kind: 'training', kcal: null });
  });
});
