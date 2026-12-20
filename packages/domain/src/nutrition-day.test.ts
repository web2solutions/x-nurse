import { describe, expect, it } from 'bun:test';

import DayBalance from './day-balance';
import DiaryEntry from './diary-entry';
import LocalDayMath from './local-day';
import NutrientUnit from './nutrient-unit';
import OwnFood from './own-food';

const label = {
  id: 'own-1', name: 'Barra', brand: 'Marca', portionGrams: 40, barcode: null, labelSavedAt: new Date(0),
};

const macros = {
  calories: 160, protein: 12, carbohydrate: 16, fat: 6,
};

describe('NutrientUnit (014/FR-008)', () => {
  it('names the unit each stored nutrient is written in', () => {
    expect(NutrientUnit.of('calories')).toBe('kcal');
    expect(NutrientUnit.of('protein')).toBe('g');
    expect(NutrientUnit.of('fiber')).toBe('g');
    expect(NutrientUnit.of('leucine')).toBe('g');
    expect(NutrientUnit.of('sodium')).toBe('mg');
    expect(NutrientUnit.of('vitaminC')).toBe('mg');
    expect(NutrientUnit.of('vitaminD')).toBe('µg');
    expect(NutrientUnit.of('selenium')).toBe('µg');
  });

  it('gives no unit to a value that has none proven', () => {
    expect(NutrientUnit.of('collagen')).toBeNull();
    expect(NutrientUnit.of('anything')).toBeNull();
  });
});

describe('LocalDayMath (014/FR-003)', () => {
  it('accepts only days that exist', () => {
    expect(LocalDayMath.isDay('2028-02-29')).toBe(true);
    expect(LocalDayMath.isDay('2026-02-30')).toBe(false);
    expect(LocalDayMath.isDay('2026-13-01')).toBe(false);
    expect(LocalDayMath.isDay('17/12/2026')).toBe(false);
  });

  it('crosses months and years, and starts the week on Monday', () => {
    expect(LocalDayMath.shift('2026-12-31', 1)).toBe('2027-01-01');
    expect(LocalDayMath.shift('2026-03-01', -1)).toBe('2026-02-28');
    const week = [
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
    ];
    expect(LocalDayMath.weekOf('2026-12-14')).toEqual(week);
    expect(LocalDayMath.weekOf('2026-12-20')).toEqual(week);
  });
});

describe('OwnFood (014/FR-012)', () => {
  it('turns the label portion into values per 100 g and leaves unknowns out', () => {
    const made = OwnFood.fromLabel({ ...label, values: { ...macros, fiber: 4, sodium: null } });
    if (!made.ok) {
      throw new Error(made.reason);
    }
    expect(made.food.working()).toEqual({
      calories: 400, protein: 30, carbohydrate: 40, fat: 15, fiber: 10,
    });
    const entry = DiaryEntry.log({
      memberId: 'm',
      localDay: '2026-12-17',
      food: made.food,
      grams: 20,
      mealSlot: 'lunch',
      eatenAt: '12:30',
    });
    expect(entry).toMatchObject({
      foodId: null, ownFoodId: 'own-1', foodName: 'Barra', mealSlot: 'lunch', eatenAt: '12:30',
    });
    expect(entry.nutrient('calories')).toBe(80);
    expect(entry.nutrient('fiber')).toBe(2);
  });

  it('refuses a label that cannot be right', () => {
    const refusal = (input: Partial<Parameters<typeof OwnFood.fromLabel>[0]>) => (
      OwnFood.fromLabel({ ...label, values: macros, ...input })
    );
    expect(refusal({ portionGrams: 0 })).toEqual({ ok: false, reason: 'portion-invalid' });
    expect(refusal({ values: { calories: 10 } })).toEqual({ ok: false, reason: 'nutrient-missing' });
    expect(refusal({ values: { ...macros, sodium: -1 } })).toEqual({ ok: false, reason: 'nutrient-invalid' });
    expect(refusal({ portionGrams: 30 })).toEqual({ ok: false, reason: 'macros-over-portion' });
    // A label rounds, so one gram over the portion still stands.
    expect(refusal({ portionGrams: 33 }).ok).toBe(true);
  });
});

describe('DayBalance (014/FR-005, FR-024)', () => {
  const balance = new DayBalance([
    {
      calories: 130.4,
      protein: 2.71,
      carbohydrate: 28,
      fat: 0.3,
      sodium: 1,
      iron: null,
      collagen: 4,
    },
    {
      calories: 70.2, protein: 6.3, carbohydrate: 0.4, fat: 5, sodium: 70, vitaminD: 1.1,
    },
  ]);

  it('adds the day and says what is left, negative when it went over', () => {
    expect(balance.consumed()).toEqual({
      calories: 201, protein: 9, carbohydrate: 28.4, fat: 5.3,
    });
    expect(balance.left({
      calories: 2000, protein: 150, carbohydrate: 20, fat: 60,
    })).toEqual({
      calories: 1799, protein: 141, carbohydrate: -8.4, fat: 54.7,
    });
  });

  it('counts the foods that had each value and hides what has no unit', () => {
    expect(balance.others()).toEqual([
      {
        key: 'vitaminD', unit: 'µg', total: 1.1, known: 1, foods: 2,
      },
      {
        key: 'sodium', unit: 'mg', total: 71, known: 2, foods: 2,
      },
    ]);
  });

  it('an empty day is zero consumed and has no nutrient line', () => {
    const empty = new DayBalance([]);
    expect(empty.consumed().calories).toBe(0);
    expect(empty.others()).toEqual([]);
  });
});
