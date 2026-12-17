import { describe, expect, it } from 'bun:test';

import DiaryEntry from './diary-entry';
import Food, { aminoAcidKeys, type FoodProps } from './food';

function foodProps(working: FoodProps['working']): FoodProps {
  return {
    id: 'food-1',
    namePt: 'Frango',
    nameEn: 'Chicken',
    category: 'Carnes',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: false,
    snapshotServingUnit: 'g',
    snapshotServingSizeGrams: 100,
    confirmedFields: [],
    snapshot: working,
    working,
  };
}

describe('DiaryEntry (008/FR-003, FR-004, T-005)', () => {
  it('AC-003.1: a later catalog edit does not change the stored snapshot', () => {
    const food = new Food(foodProps({ calories: 100, protein: 20 }));
    const entry = DiaryEntry.log({
      memberId: 'member-1', localDay: '2026-12-06', food, grams: 150,
    });
    expect(entry.nutrient('calories')).toBe(150);
    const corrected = new Food(foodProps({ calories: 400, protein: 20 }));
    expect(corrected.workingValue('calories')).toBe(400);
    expect(entry.nutrient('calories')).toBe(150);
  });

  it('AC-004.1: amino acids and collagen are detail, never added to protein', () => {
    const food = new Food(foodProps({ protein: 20, leucine: 2, collagen: 5 }));
    const entry = DiaryEntry.log({
      memberId: 'member-1', localDay: '2026-12-06', food, grams: 100,
    });
    expect(entry.protein()).toBe(20);
    const details = entry.details();
    expect(details.leucine).toBe(2);
    expect(details.collagen).toBe(5);
    aminoAcidKeys.forEach((key) => {
      expect(Object.keys(details)).toContain(key);
    });
    expect(entry.protein()).not.toBe(27);
  });

  it('scales every nutrient by grams over 100 and keeps null and zero', () => {
    const food = new Food(foodProps({ protein: 20, vitaminC: 0, iron: null }));
    const entry = DiaryEntry.log({
      memberId: 'member-1', localDay: '2026-12-06', food, grams: 50,
    });
    expect(entry.nutrient('protein')).toBe(10);
    expect(entry.nutrient('vitaminC')).toBe(0);
    expect(entry.nutrient('iron')).toBeNull();
    expect(entry.grams).toBe(50);
    expect(entry.localDay).toBe('2026-12-06');
    expect(entry.foodId).toBe('food-1');
  });

  it('refuses a retired food; meals already saved still open', () => {
    const retired = new Food({ ...foodProps({ calories: 100 }), retired: true });
    expect(() => DiaryEntry.log({
      memberId: 'member-1', localDay: '2026-12-06', food: retired, grams: 100,
    })).toThrow(/retired/);
    const saved = DiaryEntry.log({
      memberId: 'member-1', localDay: '2026-12-05', food: new Food(foodProps({ calories: 100 })), grams: 100,
    });
    expect(saved.nutrient('calories')).toBe(100);
  });

  it('returns a copy of the snapshot so callers cannot rewrite history', () => {
    const entry = DiaryEntry.log({
      memberId: 'member-1',
      localDay: '2026-12-06',
      food: new Food(foodProps({ calories: 100 })),
      grams: 100,
    });
    const nutrients = entry.snapshot() as Record<string, number | null>;
    nutrients.calories = 1;
    expect(entry.nutrient('calories')).toBe(100);
  });

  it('restores a stored entry with its snapshot untouched', () => {
    const entry = DiaryEntry.restore({
      memberId: 'member-1',
      localDay: '2026-12-06',
      foodId: 'food-1',
      ownFoodId: null,
      foodName: 'Frango',
      grams: 150,
      nutrients: { calories: 150, protein: 30 },
      mealSlot: null,
      eatenAt: null,
    });
    expect(entry.memberId).toBe('member-1');
    expect(entry.grams).toBe(150);
    expect(entry.nutrient('calories')).toBe(150);
    expect(entry.protein()).toBe(30);
  });
});
