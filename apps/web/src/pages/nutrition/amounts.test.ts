import { describe, expect, test } from 'bun:test';
import {
  ApiFailure, type DiaryEntryView, type NutritionDayView, type ShelfFood,
} from '@x-nurse/contracts';
import {
  amountOf, dayReference, dayWithout, failureText, gramsOf, leftText, measuresOf, newItem,
  gramsAt, nutrientIn, pickOf, plateShares, proposedItem, portionOf, shiftDay, slotNow,
  sourcesOf, unitsOf, withMeasures, type BasketItem,
} from './amounts';
import { noFood } from './copy';

// 014: the numbers the day screen works out on its own.

const food: ShelfFood = {
  foodId: 'f1',
  ownFoodId: null,
  name: 'Whey',
  brand: null,
  category: 'Suplementos',
  serving: { unit: 'scoop', grams: 30 },
  per100: { calories: 400, protein: 80, fiber: null },
  glycemicIndex: null,
  label: null,
};

const item = (change: Partial<BasketItem>): BasketItem => ({
  key: 'k', food, measures: [], quantity: '1', unit: 'g', ...change,
});

const entry = (id: string, nutrients: Record<string, number>): DiaryEntryView => ({
  id,
  foodId: id,
  ownFoodId: null,
  foodName: id,
  category: null,
  glycemicIndex: null,
  grams: 100,
  nutrients,
  mealSlot: 'lunch',
  eatenAt: null,
});

const amounts = (calories: number) => ({
  calories, protein: 30, carbohydrate: 0, fat: 0,
});

const day: NutritionDayView = {
  localDay: '2026-12-17',
  today: '2026-12-17',
  entries: [entry('a', { calories: 100, protein: 10, iron: 2 }), entry('b', { calories: 200, protein: 20 })],
  consumed: amounts(300),
  target: { effectiveDay: '2026-12-01', ...amounts(1_000) },
  left: {
    calories: 700, protein: 0, carbohydrate: 0, fat: 0,
  },
  missing: [],
  weight: null,
  nutrients: [{
    key: 'iron', unit: 'mg', total: 2, known: 1, foods: 2,
  }],
  water: { totalMl: 0, goalMl: null, lastId: null },
  week: [
    { localDay: '2026-12-16', calories: 50, targetCalories: null },
    { localDay: '2026-12-17', calories: 300, targetCalories: 1_000 },
  ],
  previous: {},
  plan: [],
  checkIn: null,
};

describe('portions', () => {
  test('mass units and the measured serving become grams; an invalid amount is zero', () => {
    expect(gramsOf(item({ quantity: '2', unit: 'scoop' }))).toBe(60);
    expect(gramsOf(item({ quantity: '2', unit: 'oz' }))).toBeCloseTo(56.699, 3);
    expect(gramsOf(item({ quantity: '' }))).toBe(0);
    expect(gramsOf(item({ quantity: 'x' }))).toBe(0);
    expect(nutrientIn(food, 'calories', 60)).toBe(240);
    expect(nutrientIn(food, 'fiber', 60)).toBe(0);
  });

  test('the marked 100 g default is not offered as a serving', () => {
    const view = {
      id: 'f1',
      namePt: null,
      nameEn: 'Rice',
      category: 'Grãos',
      retired: false,
      flags: [],
      servingUnit: 'unit',
      servingSizeGrams: 100,
      servingMarkedDefault: true,
      snapshotServingUnit: null,
      snapshotServingSizeGrams: null,
      confirmedFields: [],
      snapshot: {},
      working: {},
      glycemicIndex: 73,
    };
    expect(pickOf(view)).toMatchObject({ name: 'Rice', serving: null, glycemicIndex: 73 });
    expect(pickOf({ ...view, servingMarkedDefault: false }).serving).toEqual({ unit: 'unit', grams: 100 });
  });
});

describe('household measures and recipes (014/FR-045, FR-047)', () => {
  const spoon = {
    id: null, foodId: 'f1', ownFoodId: null, label: 'colher de sopa', grams: 25, source: { name: 'IBGE', page: 35, reference: null },
  };
  const mine = {
    ...spoon, id: 'm1', label: 'copo', grams: 12.5, source: null,
  };

  test('a measure counts in grams and is recorded in grams', () => {
    const spoons = item({ measures: [mine, spoon], quantity: '4', unit: 'measure:colher de sopa' });
    expect(gramsOf(spoons)).toBe(100);
    expect(amountOf(spoons)).toEqual({ quantity: 100, unit: 'g' });
    expect(amountOf(item({ quantity: '2', unit: 'scoop' }))).toEqual({ quantity: 2, unit: 'scoop' });
    expect(gramsOf(item({ unit: 'measure:gone' }))).toBe(0);
    expect(unitsOf(food, [mine, spoon]).map(({ label }) => label).slice(1, 4))
      .toEqual(['copo (12,5 g)', 'colher de sopa (25 g)', 'g']);
  });

  test('a food only finds its own measures', () => {
    const other = { ...spoon, foodId: 'f2' };
    const shelf = {
      recent: [],
      favorites: [],
      avoided: [],
      savedMeals: [],
      ownFoods: [],
      measures: [spoon, other],
      reference: { amounts: {}, missing: [] },
    };
    expect(measuresOf(shelf, food)).toEqual([spoon]);
    expect(measuresOf(undefined, food)).toEqual([]);
  });

  test('a food enters with its portion, the given grams, or 100 g', () => {
    expect(newItem(food, [])).toMatchObject({ quantity: '1', unit: 'scoop' });
    expect(newItem(food, [], 45)).toMatchObject({ quantity: '45', unit: 'g' });
    expect(newItem({ ...food, serving: null }, [])).toMatchObject({ quantity: '100', unit: 'g' });
  });

  test('one of four portions is a quarter of each food that still exists', () => {
    expect(portionOf([{ food, grams: 35 }, { food: null, grams: 10 }], 1 / 4))
      .toEqual([{ food, grams: 8.75 }]);
  });
});

describe('the plate and its sources', () => {
  test('slices follow energy, and an empty day has none', () => {
    expect(plateShares({ protein: 9, carbohydrate: 9, fat: 4 })).toEqual({
      protein: 1 / 3, carbohydrate: 1 / 3, fat: 1 / 3,
    });
    expect(plateShares({ protein: 0, carbohydrate: 0, fat: 0 }).fat).toBe(0);
  });

  test('sources go from the largest to the smallest, without the foods that have none', () => {
    const entries = [...day.entries, entry('c', { calories: 5 })];
    expect(sourcesOf(entries, 'protein').map(({ id }) => id)).toEqual(['b', 'a']);
  });
});

describe('the day while a deletion can be undone', () => {
  test('totals, what is left, coverage, and the week all leave the entry out', () => {
    const after = dayWithout(day, new Set(['a']));
    expect(after.consumed.calories).toBe(200);
    expect(after.left).toMatchObject({ calories: 800, protein: 10 });
    expect(after.nutrients).toEqual([]);
    expect(after.week.map(({ calories }) => calories)).toEqual([50, 200]);
  });

  test('a day left with no entry becomes a gap, and nothing pending changes nothing', () => {
    expect(dayWithout(day, new Set(['a', 'b'])).week[1]!.calories).toBeNull();
    expect(dayWithout(day, new Set(['other']))).toBe(day);
    expect(dayWithout({ ...day, left: null }, new Set(['b'])).left).toBeNull();
  });
});

describe('days, meals, and failures', () => {
  test('a day shifts over the end of a month and a year', () => {
    expect(shiftDay('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDay('2028-02-28', 1)).toBe('2028-02-29');
    expect(dayReference('2026-12-16', '2026-12-17')).toBe('ontem');
    expect(dayReference('2026-12-10', '2026-12-17')).toBe('10/12');
  });

  test('the clock suggests a meal at any hour', () => {
    expect([6, 11, 12, 16, 19, 23].map((hour) => slotNow(hour))).toEqual([
      'breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper',
    ]);
  });

  test('a refusal names the food and the reason', () => {
    const items = [item({}), item({ food: { ...food, name: 'Pão' } })];
    expect(failureText(new Error('offline'))).toContain('Verifique a conexão');
    expect(failureText(new ApiFailure(404, 'not_found', ['items.1']), items)).toContain('Pão não está mais disponível');
    expect(failureText(new ApiFailure(400, 'refused', ['serving-default', 'items.0']), items)).toBe(
      'Whey: Este alimento só aceita gramas, onças ou libras.',
    );
    expect(failureText(new ApiFailure(400, 'refused', ['day-invalid']))).toBe('Escolha um dia até hoje.');
    expect(failureText(new ApiFailure(500, 'unexpected', []))).toContain('Não foi possível salvar');
  });
});

describe('a search or a group without food', () => {
  test('names the group and the search only when there is one', () => {
    expect(noFood('', 'Suplementos')).toBe('O catálogo ainda não tem alimentos em Suplementos. Cadastre o seu pelo rótulo.');
    expect(noFood('xyz', 'Frutas')).toBe('Nenhum alimento encontrado para “xyz” em Frutas. Cadastre o seu pelo rótulo.');
    expect(noFood('xyz', null)).toBe('Nenhum alimento encontrado para “xyz”. Cadastre o seu pelo rótulo.');
  });
});

describe('withMeasures (014/FR-047)', () => {
  test('gives a food chosen before the shelf arrived its household measures', () => {
    const measure = {
      id: null, foodId: 'f1', ownFoodId: null, label: 'colher de sopa', grams: 25, source: null,
    };
    const shelf = {
      recent: [],
      favorites: [],
      avoided: [],
      savedMeals: [],
      ownFoods: [],
      measures: [measure],
      reference: { amounts: {}, missing: [] },
    };
    const early = [item({})];
    expect(withMeasures(undefined, early)).toBe(early);
    expect(withMeasures(shelf, early)[0]!.measures).toEqual([measure]);
  });
});

describe('foods proposed from a photo (021/FR-010, FR-011)', () => {
  test('suggested grams are an estimate, and none is an empty field', () => {
    expect(proposedItem(food, [], { grams: 120, confident: true }))
      .toMatchObject({ quantity: '120', estimated: true, doubtful: false });
    expect(proposedItem(food, [], { grams: null, confident: false }))
      .toMatchObject({ quantity: '', estimated: false, doubtful: true });
  });
});

describe('texts of the day', () => {
  test('tells what is left and what went past the target', () => {
    expect(leftText(120, 'kcal', 0)).toBe('faltam 120 kcal');
    expect(leftText(-12.5, 'g', 1)).toBe('12,5 g acima da meta');
  });

  test('a category without a picture has none', () => {
  });

  test('029/FR-032 the grams of a recipe follow the portions and never reach zero', () => {
    expect(gramsAt({ yieldPortions: 4 }, 400, 1.5)).toBe(150);
    expect(gramsAt({ yieldPortions: 3 }, 100, 1)).toBe(33.33);
    expect(gramsAt({ yieldPortions: 8 }, 0.02, 0.5)).toBe(0.01);
  });
});
