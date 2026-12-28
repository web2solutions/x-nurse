import { describe, expect, test } from 'bun:test';
import type { ShelfFood } from '@x-nurse/contracts';
import { mealOf } from './meal-data';
import { goalsOf, roundOf, type Tray } from './plate-game-data';

const food = (name: string, category: string, change: Partial<ShelfFood> = {}): ShelfFood => ({
  foodId: name,
  ownFoodId: null,
  name,
  brand: null,
  category,
  serving: null,
  per100: {
    calories: 100, protein: 10, carbohydrate: 5, fat: 4,
  },
  glycemicIndex: null,
  label: null,
  ...change,
});

const many = (group: string, leftOut: boolean) => Array.from({ length: 12 }, (_, index) => ({
  food: food(`${group} ${index}`, group),
  grams: 100,
  leftOut,
  leaveOutReason: leftOut ? 'category' as const : null,
}));
const tray: Tray = {
  maxCarbohydrate: 10, foods: [...many('Vegetais', false), ...many('Frutas', false), ...many('Carnes', true)],
};
const names = (round: number, avoided = new Set<string | null>()) => (
  roundOf(tray, round, avoided).map((one) => one.food.name)
);

describe('029/FR-047 the foods of a round', () => {
  test('twelve foods, three left out, from more than one group, and the same for the same round', () => {
    const round = roundOf(tray, 0, new Set());
    expect(round).toHaveLength(12);
    expect(round.filter(({ leftOut }) => leftOut)).toHaveLength(3);
    expect(new Set(round.map((one) => one.food.category)).size).toBe(3);
    expect(names(0)).toEqual(names(0));
    expect(names(1)).not.toEqual(names(0));
  });

  test('029/AC-047.2 never offers what the member avoids, or a food that cannot be counted', () => {
    const avoided = new Set<string | null>(names(0).slice(0, 4));
    Array.from({ length: 20 }, (_, round) => round).forEach((round) => {
      expect(names(round, avoided).filter((name) => avoided.has(name))).toEqual([]);
    });
    const blank = {
      food: food('Sem dado', 'Outros', { per100: { calories: 10 } }),
      grams: 10,
      leftOut: false,
      leaveOutReason: null,
    };
    expect(roundOf({ ...tray, foods: [blank] }, 0, new Set())).toEqual([]);
  });

  test('a diet that leaves nothing out fills the round with what fits', () => {
    const open = { ...tray, foods: tray.foods.filter(({ leftOut }) => !leftOut) };
    expect(roundOf(open, 3, new Set())).toHaveLength(12);
  });
});

describe('029/FR-047 the goals of the plate', () => {
  const plate = (grams: number) => mealOf(['a', 'b', 'c'].map((name) => (
    { food: food(name, 'Vegetais'), grams }
  )));
  const met = (grams: number, left: number | null, maxCarbohydrate: number | null = null) => (
    goalsOf(plate(grams), { maxCarbohydrate, left })
      .filter((goal) => goal.met).map(({ key }) => key)
  );

  test('energy has a floor, and a ceiling only when a meal fits in what is left', () => {
    expect(met(83, null)).toEqual(['foods']);
    expect(met(84, null)).toEqual(['foods', 'energy']);
    expect(met(100, 299)).toEqual(['foods']);
    expect(met(100, 300)).toEqual(['foods', 'energy']);
    expect(met(100, 100)).toEqual(['foods', 'energy']);
  });

  test('carbohydrate counts only for a diet with a limit, and not on an empty plate', () => {
    expect(met(100, null, 15)).toEqual(['foods', 'energy', 'carbohydrate']);
    expect(met(100, null, 14)).toEqual(['foods', 'energy']);
    expect(goalsOf(mealOf([]), { maxCarbohydrate: 10, left: null }).some((goal) => goal.met))
      .toBe(false);
  });
});
