import { describe, expect, it } from 'bun:test';

import Food, {
  aminoAcidKeys,
  foodCategories,
  mineralKeys,
  nutrientKeys,
  servingUnits,
  vitaminKeys,
  type FoodProps,
} from './food';

function baseProps(): FoodProps {
  return {
    id: 'food-1',
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: false,
    snapshotServingUnit: null,
    snapshotServingSizeGrams: null,
    confirmedFields: [],
    snapshot: {
      calories: 130, protein: 2.7, vitaminC: 0, iron: null,
    },
    working: {
      calories: 130, protein: 2.7, vitaminC: 0, iron: null,
    },
  };
}

describe('Food (008/FR-001, T-001)', () => {
  it('AC-001.1: stores each nutrient of the FR-001 allowlist', () => {
    const every = Object.fromEntries(nutrientKeys.map((key) => [key, 1]));
    const food = new Food({ ...baseProps(), working: every, snapshot: every });
    nutrientKeys.forEach((key) => {
      expect(food.workingValue(key)).toBe(1);
    });
    // 40 of 008/FR-001 plus fiber (015/FR-004).
    expect(nutrientKeys).toHaveLength(41);
    expect(aminoAcidKeys).toHaveLength(13);
    expect(vitaminKeys).toHaveLength(12);
    expect(mineralKeys).toHaveLength(10);
  });

  it('AC-001.1: refuses a nutrient the allowlist does not name', () => {
    const invented = { ...baseProps().working, vitaminB7: 3 };
    expect(() => new Food({ ...baseProps(), working: invented })).toThrow(/vitaminB7/);
    expect(() => new Food({ ...baseProps(), snapshot: invented })).toThrow(/vitaminB7/);
  });

  it('AC-001.2: a zero stays zero', () => {
    const food = new Food(baseProps());
    expect(food.workingValue('vitaminC')).toBe(0);
    expect(food.snapshotValue('vitaminC')).toBe(0);
  });

  it('AC-001.3: a null nutrient stays null', () => {
    const food = new Food(baseProps());
    expect(food.workingValue('iron')).toBeNull();
    expect(food.snapshotValue('iron')).toBeNull();
    expect(food.workingValue('protein')).toBe(2.7);
  });

  it('FR-001: category, serving unit, and names follow the spec lists', () => {
    expect(foodCategories).toHaveLength(14);
    expect(foodCategories).toContain('Ovos');
    expect(foodCategories).toContain('Suplementos');
    expect(foodCategories).toContain('Outros');
    expect(servingUnits).toEqual(['g', 'scoop', 'unit']);
    const oneLanguage = new Food({ ...baseProps(), nameEn: null });
    expect(oneLanguage.nameEn).toBeNull();
    expect(oneLanguage.namePt).toBe('Arroz branco');
    expect(() => new Food({ ...baseProps(), category: 'Snacks' as never })).toThrow(/category/);
    expect(() => new Food({ ...baseProps(), servingUnit: 'cup' as never })).toThrow(/serving/);
  });

  it('returns copies of the nutrient maps so callers cannot mutate the food', () => {
    const food = new Food(baseProps());
    const working = food.working() as Record<string, number | null>;
    working.calories = 999;
    expect(food.workingValue('calories')).toBe(130);
    const snapshot = food.snapshot() as Record<string, number | null>;
    snapshot.calories = 999;
    expect(food.snapshotValue('calories')).toBe(130);
  });

  it('tracks confirmed fields, flags, retirement, and the default-portion mark', () => {
    const food = new Food({
      ...baseProps(),
      confirmedFields: ['protein'],
      flags: ['calorie-mismatch'],
      retired: true,
      servingMarkedDefault: true,
    });
    expect(food.isConfirmed('protein')).toBe(true);
    expect(food.isConfirmed('calories')).toBe(false);
    expect(food.flags).toContain('calorie-mismatch');
    expect(food.retired).toBe(true);
    expect(food.servingMarkedDefault).toBe(true);
  });

  it('confirming the same field twice returns the same food, and a working copy edits one value', () => {
    const food = new Food(baseProps());
    const once = food.withConfirmedField('protein');
    expect(once.isConfirmed('protein')).toBe(true);
    expect(once.withConfirmedField('protein')).toBe(once);
    const edited = once.withWorkingValue('protein', 3);
    expect(edited.workingValue('protein')).toBe(3);
    expect(edited.snapshotValue('protein')).toBe(2.7);
  });

  it('XNU-172: the confirmation carries the operator and the copies keep it', () => {
    const food = new Food(baseProps());
    expect(food.confirmationOf('protein')).toBeNull();
    const confirmed = food.withConfirmedField('protein', 'op-1');
    expect(confirmed.confirmationOf('protein')).toEqual({
      field: 'protein',
      confirmedBy: 'op-1',
      confirmedByEmail: null,
      confirmedAt: null,
    });
    // The metadata survives the copy round-trip the stores do through props().
    const roundTrip = new Food(confirmed.props());
    expect(roundTrip.confirmationOf('protein')?.confirmedBy).toBe('op-1');
    const edited = confirmed.withWorkingValue('protein', 3);
    expect(edited.confirmationOf('protein')?.confirmedBy).toBe('op-1');
  });

  it('008/FR-010: a leftover pharmacopoeia flag survives the props round-trip', () => {
    const food = new Food({ ...baseProps(), leftoverPharmacopoeia: true });
    expect(food.leftoverPharmacopoeia).toBe(true);
    expect(new Food(food.props()).leftoverPharmacopoeia).toBe(true);
    expect(new Food(baseProps()).leftoverPharmacopoeia).toBe(false);
  });
});
