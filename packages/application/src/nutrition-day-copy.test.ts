import {
  DiaryEntry, Food, type FoodProps,
} from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import LoggableFoods from './loggable-foods';
import LogMeal from './log-meal';
import NutritionDay from './nutrition-day';
import NutritionMember from './nutrition-member';
import type { LoggedEntry } from './log-meal';

const wheyProps: FoodProps = {
  id: 'food-sup',
  namePt: 'Whey isolado',
  nameEn: null,
  category: 'Suplementos',
  retired: false,
  flags: [],
  servingUnit: 'scoop',
  servingSizeGrams: 30,
  servingMarkedDefault: false,
  snapshotServingUnit: 'scoop',
  snapshotServingSizeGrams: 30,
  confirmedFields: [],
  snapshot: { calories: 110, protein: 25 },
  working: { calories: 110, protein: 25 },
};

const leftover = new Food({
  ...wheyProps, id: 'food-left', namePt: 'Leftover farmácia', leftoverPharmacopoeia: true,
});
const ordinary = new Food({ ...wheyProps, id: 'food-ok', namePt: 'Creatina lista' });

function logged(food: Food, localDay: string, grams = 100): LoggedEntry {
  return {
    id: `entry-${food.id}`,
    entry: DiaryEntry.log({
      memberId: 'member-1', localDay, food, grams, mealSlot: 'breakfast',
    }),
    category: food.category,
    glycemicIndex: null,
  };
}

function rig(foods: Food[], source: LoggedEntry[], mealFoods: Food[] = foods) {
  const saved: DiaryEntry[] = [];
  const meals = new LogMeal({
    foods: new LoggableFoods({
      async findByIds(ids) {
        return mealFoods.filter((food) => ids.includes(food.id));
      },
    }, {
      async findOwnByIds() {
        return [];
      },
    }),
    diary: {
      async append(entries) {
        saved.push(...entries);
        return entries.map((_entry, index) => `copied-${index}`);
      },
    },
  });
  const day = new NutritionDay({
    diary: {
      async listRows(_memberId, localDay) {
        return source.filter((row) => row.entry.localDay === localDay);
      },
      async caloriesByDay() {
        return new Map();
      },
      async previousMeals() {
        return {};
      },
    },
    foods: new LoggableFoods({
      async findByIds(ids) {
        return foods.filter((food) => ids.includes(food.id));
      },
    }, {
      async findOwnByIds() {
        return [];
      },
    }),
    meals,
    targets: {
      async upTo() {
        return null;
      },
      async between() {
        return [];
      },
      async record() {
        await Promise.resolve();
      },
    },
    water: {
      async day() {
        return { totalMl: 0, lastId: null };
      },
      async add() {
        await Promise.resolve();
      },
      async remove() {
        return false;
      },
      async goal() {
        return null;
      },
      async setGoal() {
        await Promise.resolve();
      },
    },
    member: new NutritionMember({
      profiles: {
        async read() {
          return {
            biologicalSex: null, birthDay: null, heightCm: null, activity: null,
          };
        },
        async save() {
          await Promise.resolve();
        },
      },
      settings: {
        async read() {
          return null;
        },
        async save() {
          await Promise.resolve();
        },
      },
      measurements: {
        async read() {
          return null;
        },
        async save() {
          await Promise.resolve();
        },
      },
      weights: {
        async latestReading() {
          return null;
        },
      },
    }),
  });
  return { saved, day };
}

describe('NutritionDay.copy leftover pharmacopoeia (008/FR-010, 014/FR-009)', () => {
  it('skips a leftover row, names it, and still copies a food the member can log', async () => {
    const fromDay = '2026-12-06';
    const { saved, day } = rig(
      [leftover, ordinary],
      [logged(leftover, fromDay), logged(ordinary, fromDay)],
    );
    expect(await day.copy({
      memberId: 'member-1',
      fromDay,
      toDay: '2026-12-07',
      today: '2026-12-07',
      mealSlot: null,
    })).toEqual({
      status: 'ok',
      logged: 1,
      ids: [expect.any(String)],
      skipped: ['Leftover farmácia'],
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.foodId).toBe('food-ok');
  });

  it('copies nothing and names the leftover when that meal has only the leftover row', async () => {
    const fromDay = '2026-12-06';
    const { saved, day } = rig([leftover], [logged(leftover, fromDay)]);
    expect(await day.copy({
      memberId: 'member-1',
      fromDay,
      toDay: '2026-12-07',
      today: '2026-12-07',
      mealSlot: null,
    })).toEqual({
      status: 'ok',
      logged: 0,
      ids: [],
      skipped: ['Leftover farmácia'],
    });
    expect(saved).toEqual([]);
  });

  it('skips a row the log can no longer write, names it, and still copies a food the member can log', async () => {
    const fromDay = '2026-12-06';
    const gone = new Food({ ...wheyProps, id: 'food-gone', namePt: 'Sumiu' });
    const { saved, day } = rig(
      [gone, ordinary],
      [logged(gone, fromDay), logged(ordinary, fromDay)],
      [ordinary],
    );
    expect(await day.copy({
      memberId: 'member-1',
      fromDay,
      toDay: '2026-12-07',
      today: '2026-12-07',
      mealSlot: null,
    })).toEqual({
      status: 'ok',
      logged: 1,
      ids: [expect.any(String)],
      skipped: ['Sumiu'],
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.foodId).toBe('food-ok');
  });

  it('skips a row whose saved grams cannot be logged, names it, and still copies a food the member can log', async () => {
    const fromDay = '2026-12-06';
    const empty = new Food({ ...wheyProps, id: 'food-empty', namePt: 'Porção vazia' });
    const { saved, day } = rig(
      [empty, ordinary],
      [logged(empty, fromDay, 0), logged(ordinary, fromDay)],
    );
    expect(await day.copy({
      memberId: 'member-1',
      fromDay,
      toDay: '2026-12-07',
      today: '2026-12-07',
      mealSlot: null,
    })).toEqual({
      status: 'ok',
      logged: 1,
      ids: [expect.any(String)],
      skipped: ['Porção vazia'],
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]?.foodId).toBe('food-ok');
  });
});
