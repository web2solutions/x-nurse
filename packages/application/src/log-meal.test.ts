import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DiaryEntry, Food, OwnFood, type FoodProps,
} from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import LoggableFoods from './loggable-foods';
import LogMeal, { type CatalogLinkWriter, type MealItem } from './log-meal';

const productId = '00000000-0000-4000-8000-0000000000c1';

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
  snapshot: { calories: 110, protein: 25, leucine: 2.7 },
  working: { calories: 110, protein: 25, leucine: 2.7 },
};

const bar = new OwnFood({
  id: 'own-bar',
  name: 'Barra',
  brand: null,
  portionGrams: 40,
  per100: { calories: 400, fiber: 10 },
  barcode: null,
  labelSavedAt: new Date(0),
});

const item = (overrides: Partial<MealItem> = {}): MealItem => ({
  foodId: 'food-sup',
  ownFoodId: null,
  quantity: 1,
  unit: 'scoop',
  mealSlot: null,
  eatenAt: null,
  ...overrides,
});

/** The use case over recorded collaborators; `foods` is the whole catalog. */
function rig(foods: Food[], links?: CatalogLinkWriter) {
  const calls: string[] = [];
  const saved: DiaryEntry[] = [];
  const meals = new LogMeal({
    foods: new LoggableFoods({
      async findByIds(ids) {
        calls.push(`foods:${ids.join()}`);
        return foods.filter((food) => ids.includes(food.id));
      },
    }, {
      async findOwnByIds(memberId, ids) {
        calls.push(`own:${memberId}:${ids.join()}`);
        return [bar].filter((food) => ids.includes(food.id));
      },
    }),
    diary: {
      async append(entries) {
        calls.push(`append:${entries.length}`);
        saved.push(...entries);
        return entries.map((_entry, index) => `entry-${index}`);
      },
    },
    ...(links === undefined ? {} : { links }),
  });
  const log = (...items: MealItem[]) => (
    meals.log({ memberId: 'member-1', localDay: '2026-12-06', items })
  );
  return { calls, saved, log };
}

describe('LogMeal (008/FR-010, T-017; 014/FR-002)', () => {
  it('AC-010.1: a Suplementos line stores nutrients and touches no stock, dose, or compound', async () => {
    const { calls, saved, log } = rig([new Food(wheyProps)]);
    expect((await log(item())).status).toBe('ok');
    const entry = saved[0]!;
    expect(entry.nutrient('protein')).toBe(7.5);
    expect(entry.nutrient('calories')).toBeCloseTo(33, 5);
    expect(entry.details().leucine).toBeCloseTo(0.81, 5);
    expect(calls).toEqual(['foods:food-sup', 'append:1']);
    ['productId', 'compoundId', 'doseId'].forEach((key) => {
      expect(Object.keys(entry)).not.toContain(key);
    });
  });

  it('T-017: the use case module wires no inventory, protocol, or compound collaborator', () => {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'log-meal.ts');
    expect(readFileSync(file, 'utf8')).not.toMatch(/inventory|protocol|compound|stock|dose/i);
  });

  it('XNU-131 links a Suplementos row only when that row names a product', async () => {
    const links: string[] = [];
    const writer: CatalogLinkWriter = {
      async link(input) { links.push(`${input.foodId}:${input.productId}`); },
    };
    await rig([new Food(wheyProps)], writer).log(item());
    await rig([new Food({ ...wheyProps, category: 'Carnes', catalogProductId: productId })], writer)
      .log(item());
    expect(links).toEqual([]);
    await rig([new Food({ ...wheyProps, catalogProductId: productId })], writer)
      .log(item(), item({ foodId: null, ownFoodId: bar.id, unit: 'unit' }));
    expect(links).toEqual([`food-sup:${productId}`]);
  });

  it('logs a catalog food and an own food together, in the meal and at the time given', async () => {
    const { calls, saved, log } = rig([new Food(wheyProps)]);
    const result = await log(
      item({ mealSlot: 'lunch', eatenAt: '12:30' }),
      item({
        foodId: null, ownFoodId: bar.id, quantity: 2, unit: 'unit', mealSlot: 'lunch',
      }),
    );
    expect(result).toMatchObject({ status: 'ok', entries: [{ id: 'entry-0' }, { id: 'entry-1' }] });
    expect(calls.at(-1)).toBe('append:2');
    expect(saved[0]).toMatchObject({ mealSlot: 'lunch', eatenAt: '12:30', foodName: 'Whey isolado' });
    expect(saved[1]).toMatchObject({ ownFoodId: bar.id, grams: 80, foodName: 'Barra' });
    expect(saved[1]!.nutrient('fiber')).toBe(8);
  });

  it('writes nothing when one item cannot be logged, and names that item', async () => {
    const { saved, log } = rig([
      new Food(wheyProps), new Food({ ...wheyProps, id: 'food-old', retired: true }),
    ]);
    expect(await log(item(), item({ foodId: 'gone' }))).toEqual({ status: 'not_found', index: 1 });
    expect(await log(item(), item({ foodId: null }))).toEqual({ status: 'not_found', index: 1 });
    expect(await log(item(), item({ quantity: 0, unit: 'g' }))).toEqual({
      status: 'refused', index: 1, reason: 'invalid-quantity',
    });
    expect(await log(item({ foodId: 'food-old' }))).toEqual({
      status: 'refused', index: 0, reason: 'food-retired',
    });
    expect(saved).toEqual([]);
  });

  it('008/FR-010: refuses a new log of a leftover pharmacopoeia food row', async () => {
    const { saved, log } = rig([
      new Food({ ...wheyProps, id: 'food-left', leftoverPharmacopoeia: true }),
    ]);
    expect(await log(item({ foodId: 'food-left' }))).toEqual({
      status: 'refused', index: 0, reason: 'food-leftover',
    });
    expect(saved).toEqual([]);
  });
});
