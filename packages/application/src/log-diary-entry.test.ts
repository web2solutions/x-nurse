import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DiaryEntry, Food, type FoodProps } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import LogDiaryEntry, { type DiaryEntryStore, type DiaryFoodReader } from './log-diary-entry';

function suplemento(): Food {
  const props: FoodProps = {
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
  return new Food(props);
}

function recordingFoods(food: Food | null): DiaryFoodReader & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async findById(id: string) {
      calls.push(`findById:${id}`);
      return food;
    },
  };
}

function recordingDiary(): DiaryEntryStore & { calls: string[]; saved: DiaryEntry[] } {
  const calls: string[] = [];
  const saved: DiaryEntry[] = [];
  return {
    calls,
    saved,
    async append(entry: DiaryEntry) {
      calls.push('append');
      saved.push(entry);
    },
    async list(memberId: string, localDay: string) {
      calls.push(`list:${memberId}:${localDay}`);
      return saved;
    },
  };
}

describe('LogDiaryEntry (008/FR-010, T-017)', () => {
  it('AC-010.1: a Suplementos line stores nutrients and touches no stock, dose, or compound', async () => {
    const foods = recordingFoods(suplemento());
    const diary = recordingDiary();
    const useCase = new LogDiaryEntry(foods, diary);
    const result = await useCase.log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'food-sup', quantity: 1, unit: 'scoop',
    });
    expect(result.status).toBe('ok');
    const entry = diary.saved[0];
    expect(entry?.nutrient('protein')).toBe(7.5);
    expect(entry?.nutrient('calories')).toBeCloseTo(33, 5);
    expect(entry?.details().leucine).toBeCloseTo(0.81, 5);
    expect(foods.calls).toEqual(['findById:food-sup']);
    expect(diary.calls).toEqual(['append']);
    expect(Object.keys(entry ?? {})).not.toContain('productId');
    expect(Object.keys(entry ?? {})).not.toContain('compoundId');
    expect(Object.keys(entry ?? {})).not.toContain('doseId');
  });

  it('T-017: the use case module wires no inventory, protocol, or compound collaborator', () => {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'log-diary-entry.ts');
    const source = readFileSync(file, 'utf8');
    expect(source).not.toMatch(/inventory|protocol|compound|stock|dose/i);
    expect(LogDiaryEntry.length).toBeLessThanOrEqual(3);
  });

  it('XNU-131 links a Suplementos row only when that row names a product', async () => {
    const named = new Food({
      ...suplemento().props(),
      catalogProductId: '00000000-0000-4000-8000-0000000000c1',
    });
    const links: { productId: string }[] = [];
    const writer = {
      async link(input: { memberId: string; foodId: string; productId: string }) {
        links.push({ productId: input.productId });
      },
    };
    const namedLog = new LogDiaryEntry(recordingFoods(named), recordingDiary(), writer);
    const namedResult = await namedLog.log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'food-sup', quantity: 1, unit: 'scoop',
    });
    expect(namedResult.status).toBe('ok');
    expect(links).toEqual([{ productId: '00000000-0000-4000-8000-0000000000c1' }]);
    const silent: { productId: string }[] = [];
    await new LogDiaryEntry(recordingFoods(suplemento()), recordingDiary(), {
      async link(input: { productId: string }) { silent.push({ productId: input.productId }); },
    }).log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'food-sup', quantity: 1, unit: 'scoop',
    });
    expect(silent).toEqual([]);
    const meat = new Food({
      ...suplemento().props(),
      id: 'food-meat',
      namePt: 'Frango',
      category: 'Carnes',
      catalogProductId: '00000000-0000-4000-8000-0000000000c2',
    });
    const meatLinks: { productId: string }[] = [];
    await new LogDiaryEntry(recordingFoods(meat), recordingDiary(), {
      async link(input: { productId: string }) { meatLinks.push({ productId: input.productId }); },
    }).log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'food-meat', quantity: 1, unit: 'scoop',
    });
    expect(meatLinks).toEqual([]);
  });

  it('a missing food is not found and nothing is written', async () => {
    const foods = recordingFoods(null);
    const diary = recordingDiary();
    const result = await new LogDiaryEntry(foods, diary).log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'gone', quantity: 50, unit: 'g',
    });
    expect(result).toEqual({ status: 'not_found' });
    expect(diary.saved).toEqual([]);
  });

  it('a refused portion writes nothing', async () => {
    const foods = recordingFoods(suplemento());
    const diary = recordingDiary();
    const result = await new LogDiaryEntry(foods, diary).log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'food-sup', quantity: 0, unit: 'g',
    });
    expect(result).toEqual({ status: 'refused', reason: 'invalid-quantity' });
    expect(diary.saved).toEqual([]);
  });

  it('a retired food is refused and nothing is written', async () => {
    const retired = new Food({ ...suplemento().props(), retired: true });
    const foods = recordingFoods(retired);
    const diary = recordingDiary();
    const result = await new LogDiaryEntry(foods, diary).log({
      memberId: 'member-1', localDay: '2026-12-06', foodId: 'food-sup', quantity: 1, unit: 'scoop',
    });
    expect(result).toEqual({ status: 'refused', reason: 'food-retired' });
    expect(diary.saved).toEqual([]);
  });
});
