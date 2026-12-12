import { describe, expect, it } from 'bun:test';

import Food, { type FoodProps } from './food';
import NutrientEstimate, { type NutrientEstimateRecord } from './nutrient-estimate';

function food(working: FoodProps['working']): Food {
  return new Food({
    id: 'food-1',
    namePt: 'Grão de bico',
    nameEn: null,
    category: 'Leguminosas',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: false,
    snapshotServingUnit: null,
    snapshotServingSizeGrams: null,
    confirmedFields: [],
    snapshot: working,
    working,
  });
}

describe('NutrientEstimate (008/FR-012, T-021)', () => {
  it('AC-012.1: an in-bounds estimate is stored apart; working stays null until accepted', () => {
    const target = food({
      calories: 164, protein: 9, carbohydrate: 27, fat: 2.6, vitaminB9: null,
    });
    const result = NutrientEstimate.submit(target, {
      nutrient: 'vitaminB9', value: 63, minimum: 50, maximum: 80,
    });
    expect(result.ok).toBe(true);
    const estimate = result.ok ? result.estimate : null;
    expect(estimate?.state).toBe('pending');
    expect(estimate?.label).toBe('estimate');
    expect(target.workingValue('vitaminB9')).toBeNull();
    const accepted = estimate ? NutrientEstimate.accept(target, estimate) : null;
    expect(accepted?.workingValue('vitaminB9')).toBe(63);
    expect(accepted?.snapshotValue('vitaminB9')).toBeNull();
  });

  it('AC-012.2: an estimate outside the operator bounds is refused', () => {
    const target = food({
      calories: 164, protein: 9, carbohydrate: 27, fat: 2.6, vitaminB9: null,
    });
    expect(NutrientEstimate.submit(target, {
      nutrient: 'vitaminB9', value: 90, minimum: 50, maximum: 80,
    })).toEqual({ ok: false, reason: 'outside-bounds' });
    expect(NutrientEstimate.submit(target, {
      nutrient: 'vitaminB9', value: 50, minimum: 50, maximum: 80,
    }).ok).toBe(true);
  });

  it('AC-012.2: an estimate that breaks the calorie check is refused', () => {
    const target = food({
      calories: 164, protein: null, carbohydrate: 27, fat: 2.6,
    });
    expect(NutrientEstimate.submit(target, {
      nutrient: 'protein', value: 100, minimum: 90, maximum: 110,
    })).toEqual({ ok: false, reason: 'calorie-mismatch' });
    expect(NutrientEstimate.submit(target, {
      nutrient: 'protein', value: 9, minimum: 5, maximum: 12,
    }).ok).toBe(true);
  });

  it('a negative estimate is refused', () => {
    const target = food({ calories: 164, vitaminB9: null });
    expect(NutrientEstimate.submit(target, {
      nutrient: 'vitaminB9', value: -1, minimum: -5, maximum: 80,
    })).toEqual({ ok: false, reason: 'negative' });
  });

  it('AC-001.2: a zero is never filled, and a present value is never overwritten', () => {
    const zero = food({ calories: 164, vitaminC: 0 });
    expect(NutrientEstimate.submit(zero, {
      nutrient: 'vitaminC', value: 10, minimum: 5, maximum: 15,
    })).toEqual({ ok: false, reason: 'not-a-gap' });
    const valued = food({ calories: 164, iron: 2 });
    expect(NutrientEstimate.submit(valued, {
      nutrient: 'iron', value: 3, minimum: 2, maximum: 4,
    })).toEqual({ ok: false, reason: 'not-a-gap' });
  });

  it('an inverted range is refused', () => {
    const target = food({ calories: 164, vitaminB9: null });
    expect(NutrientEstimate.submit(target, {
      nutrient: 'vitaminB9', value: 63, minimum: 80, maximum: 50,
    })).toEqual({ ok: false, reason: 'outside-bounds' });
  });

  it('only a pending estimate can be accepted', () => {
    const target = food({
      calories: 164, protein: 9, carbohydrate: 27, fat: 2.6, vitaminB9: null,
    });
    const submitted = NutrientEstimate.submit(target, {
      nutrient: 'vitaminB9', value: 63, minimum: 50, maximum: 80,
    });
    const estimate = submitted.ok ? submitted.estimate : null;
    expect(estimate?.state).toBe('pending');
    expect(() => NutrientEstimate.accept(target, {
      ...(estimate as NutrientEstimateRecord), state: 'accepted',
    })).toThrow(/pending/);
  });
});
