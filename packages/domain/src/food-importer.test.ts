import { describe, expect, it } from 'bun:test';

import FoodImporter, { type SnapshotFoodRow } from './food-importer';

function row(patch: Partial<SnapshotFoodRow>): SnapshotFoodRow {
  return {
    sourceId: 'row-1',
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    servingUnit: null,
    servingSizeGrams: null,
    nutrients: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
    ...patch,
  };
}

describe('FoodImporter (008/FR-011, T-019)', () => {
  it('AC-011.1: identical twins collapse into one food with both source ids and English names', () => {
    const plan = FoodImporter.plan([
      row({ sourceId: 'a', nameEn: 'White rice' }),
      row({ sourceId: 'b', namePt: 'ARROZ  Branco', nameEn: 'Rice, white' }),
    ], []);
    expect(plan.upserts).toHaveLength(1);
    const [food] = plan.upserts;
    expect(food?.sourceIds).toEqual(['a', 'b']);
    expect(food?.nameEn).toBe('White rice');
    expect(food?.aliases).toEqual(['Rice, white']);
    expect(plan.report.collapsedTwins).toEqual([{ key: 'a', mergedSourceIds: ['a', 'b'] }]);
  });

  it.each([false, true])('008/AC-011.1, AC-011.2 rechecks merged rows in reverse=%s', (reverse) => {
    const a = row({ sourceId: 'a' });
    const b = row({ sourceId: 'b', nameEn: 'Rice, white' });
    const pair = reverse ? [b, a] : [a, b];
    const first = FoodImporter.plan(pair, []).upserts[0]!;
    const stored = [{ ...first, key: 'kept', confirmedFields: [] }];
    const unchanged = FoodImporter.plan([...pair].reverse(), stored);
    expect(unchanged.upserts).toHaveLength(1);
    expect(unchanged.upserts[0]).toMatchObject({
      key: 'kept', nameEn: 'White rice', aliases: ['Rice, white'], sourceIds: ['a', 'b'],
    });
    const changed = { ...b, nutrients: { ...b.nutrients, protein: 4 } };
    const split = FoodImporter.plan(reverse ? [changed, a] : [a, changed], stored);
    expect(split.upserts).toHaveLength(2);
    expect(split.upserts[0]).toMatchObject({
      key: 'kept', nameEn: 'White rice', sourceIds: ['a'], aliases: [], working: { protein: 2.7 },
    });
    expect(split.upserts[1]).toMatchObject({
      nameEn: 'Rice, white', sourceIds: ['b'], working: { protein: 4 },
    });
    expect(split.upserts[1]?.key).not.toBe('kept');
    expect(split.upserts.every((draft) => draft.flags.includes('duplicate-name'))).toBe(true);
    expect(split.report.nameConflicts).toHaveLength(1);
    const partial = FoodImporter.plan([changed], stored);
    expect(partial.upserts).toEqual(split.upserts);
    const published = FoodImporter.plan(pair, stored, new Map([['b', { fiber: 0 }]]));
    expect(published.upserts).toHaveLength(2);
    expect(published.upserts[0]?.working.fiber).toBeNull();
    expect(published.upserts[1]?.working.fiber).toBe(0);
  });

  it('008/AC-011.1 a partial refresh keeps a sibling with an equivalent published value', () => {
    const a = row({ sourceId: 'a', nutrients: { ...row({}).nutrients, fiber: null } });
    const b = row({
      sourceId: 'b', nameEn: 'Rice, white', nutrients: { ...a.nutrients, fiber: 2 },
    });
    const published = new Map([['a', { fiber: 2 }]]);
    const [food] = FoodImporter.plan([a, b], [], published).upserts;
    const stored = [{ ...food!, key: 'kept', confirmedFields: [] }];
    expect(FoodImporter.plan([a], stored, published).upserts).toHaveLength(1);
    const replay = FoodImporter.plan([b], stored, published);
    expect(replay.upserts).toHaveLength(1);
    expect(replay.upserts[0]?.snapshot.fiber).toBeNull();
    const changed = { ...a, nutrients: { ...a.nutrients, protein: 4 } };
    const split = FoodImporter.plan([changed], stored, published);
    expect(split.upserts).toHaveLength(2);
    expect(split.upserts[0]).toMatchObject({
      sourceIds: ['b'], key: 'kept', snapshot: { fiber: 2 }, working: { fiber: 2, protein: 2.7 },
    });
    expect(split.upserts[1]).toMatchObject({
      sourceIds: ['a'], snapshot: { fiber: null }, working: { fiber: 2, protein: 4 },
    });
    const confirmed = {
      ...stored[0]!, confirmedFields: ['fat'], working: { ...food!.working, fat: 3 },
    };
    const edited = FoodImporter.plan([changed], [confirmed], published);
    expect(edited.upserts[0]).toMatchObject({
      key: 'kept', snapshot: { fat: 0.3 }, working: { fiber: 2, fat: 3 },
    });
    expect(edited.upserts[1]).toMatchObject({
      sourceIds: ['a'], snapshot: { fat: 0.3 }, working: { fiber: 2, fat: 0.3 },
    });
  });

  it('008/T-123 separates the measured snapshot from a confirmation on that field', () => {
    [0, 2].forEach((fiber) => {
      const a = row({ sourceId: 'a', nutrients: { protein: 2.7, fiber: null } });
      const b = row({ sourceId: 'b', nutrients: { protein: 2.7, fiber } });
      const published = new Map([['a', { fiber }]]);
      const [food] = FoodImporter.plan([a, b], [], published).upserts;
      const stored = {
        ...food!, key: 'kept', confirmedFields: ['fiber'], working: { ...food!.working, fiber: 3 },
      };
      const changed = { ...a, nutrients: { protein: 4, fiber: null } };
      const split = FoodImporter.plan([changed], [stored], published);
      expect(split.upserts[0]).toMatchObject({
        sourceIds: ['b'], key: 'kept', snapshot: { fiber }, working: { fiber: 3, protein: 2.7 },
      });
      expect(split.upserts[1]).toMatchObject({
        sourceIds: ['a'], snapshot: { fiber: null }, working: { fiber, protein: 4 },
      });
    });
  });

  it('008/AC-011.5 an accepted zero retains its value when a negative raw source leaves', () => {
    const a = row({ sourceId: 'a', nutrients: { fiber: -1, iron: -1, protein: 1 } });
    const b = row({ sourceId: 'b', nutrients: { ...a.nutrients, fiber: 0 } });
    const published = new Map([['a', { fiber: 0 }]]);
    const [food] = FoodImporter.plan([a, b], [], published).upserts;
    const stored = [{ ...food!, confirmedFields: [], gaps: ['fiber', 'iron'] as const }];
    const changed = { ...a, nutrients: { ...a.nutrients, protein: 2 } };
    const split = FoodImporter.plan([changed], stored, published);
    expect(split.upserts[0]).toMatchObject({
      sourceIds: ['b'], working: { fiber: 0, iron: null }, gaps: ['iron'],
    });
    expect(split.upserts[1]).toMatchObject({
      sourceIds: ['a'], snapshot: { fiber: -1 }, working: { fiber: 0 },
    });
  });

  it('008/T-123, 015/T-007 applies accepted values before comparing new twins', () => {
    const pair = [row({ sourceId: 'a' }), row({ sourceId: 'b' })];
    const distinct = FoodImporter.plan(pair, [], new Map([
      ['a', { fiber: null }], ['b', { fiber: 0 }],
    ]));
    expect(distinct.upserts).toHaveLength(2);
    expect(distinct.upserts.every((draft) => draft.flags.includes('duplicate-name'))).toBe(true);
    const aliases = FoodImporter.plan(pair, [], new Map([
      ['a', { fiber: 0 }], ['b', { fiber: 0 }],
    ]));
    expect(aliases.upserts).toHaveLength(1);
    expect(aliases.upserts[0]?.working.fiber).toBe(0);
  });

  it('normalizes case, whitespace, and hyphens for the twin check', () => {
    expect(FoodImporter.normalizeName('  Arroz-Branco ')).toBe(FoodImporter.normalizeName('arroz  branco'));
    const plan = FoodImporter.plan([
      row({ sourceId: 'a', namePt: 'Arroz-branco' }),
      row({ sourceId: 'b', namePt: 'arroz branco' }),
    ], []);
    expect(plan.upserts).toHaveLength(1);
  });

  it('AC-011.2: same name with different nutrients stays as two flagged foods', () => {
    const plan = FoodImporter.plan([
      row({ sourceId: 'a', nutrients: { calories: 130, protein: 2.7 } }),
      row({ sourceId: 'b', nutrients: { calories: 130, protein: 3.1 } }),
    ], []);
    expect(plan.upserts).toHaveLength(2);
    plan.upserts.forEach((food) => {
      expect(food.flags).toContain('duplicate-name');
    });
    expect(plan.report.nameConflicts).toHaveLength(1);
    expect(plan.report.nameConflicts[0]?.keys).toEqual(['a', 'b']);
  });

  it('twins compare null equal to null', () => {
    const plan = FoodImporter.plan([
      row({ sourceId: 'a', nutrients: { calories: 130, iron: null } }),
      row({ sourceId: 'b', nutrients: { calories: 130 } }),
    ], []);
    expect(plan.upserts).toHaveLength(1);
    const different = FoodImporter.plan([
      row({ sourceId: 'a', nutrients: { calories: 130, iron: null } }),
      row({ sourceId: 'b', nutrients: { calories: 130, iron: 0 } }),
    ], []);
    expect(different.upserts).toHaveLength(2);
  });

  it('AC-011.3: an empty serving becomes working g/100 marked default; the snapshot stays empty', () => {
    const plan = FoodImporter.plan([row({})], []);
    const [food] = plan.upserts;
    expect(food?.servingUnit).toBe('g');
    expect(food?.servingSizeGrams).toBe(100);
    expect(food?.servingMarkedDefault).toBe(true);
    expect(food?.snapshotServingUnit).toBeNull();
    expect(food?.snapshotServingSizeGrams).toBeNull();
  });

  it('a measured serving is kept on both the snapshot and the working values', () => {
    const plan = FoodImporter.plan([row({ servingUnit: 'scoop', servingSizeGrams: 30 })], []);
    const [food] = plan.upserts;
    expect(food?.servingUnit).toBe('scoop');
    expect(food?.servingSizeGrams).toBe(30);
    expect(food?.servingMarkedDefault).toBe(false);
    expect(food?.snapshotServingUnit).toBe('scoop');
  });

  it('AC-011.4: a calorie mismatch is imported, flagged, and left on the original numbers', () => {
    const plan = FoodImporter.plan([row({
      nutrients: {
        calories: 500, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
    })], []);
    const [food] = plan.upserts;
    expect(food?.flags).toContain('calorie-mismatch');
    expect(food?.working.calories).toBe(500);
    expect(plan.report.calorieMismatches).toHaveLength(1);
    const within = FoodImporter.plan([row({
      nutrients: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
    })], []);
    expect(within.upserts[0]?.flags).not.toContain('calorie-mismatch');
  });

  it('calories of 0 mismatch when the macro energy is more than 30 kcal', () => {
    const plan = FoodImporter.plan([row({
      nutrients: {
        calories: 0, protein: 20, carbohydrate: 0, fat: 0,
      },
    })], []);
    expect(plan.upserts[0]?.flags).toContain('calorie-mismatch');
    const quiet = FoodImporter.plan([row({
      nutrients: {
        calories: 0, protein: 0, carbohydrate: 0, fat: 0,
      },
    })], []);
    expect(quiet.upserts[0]?.flags).not.toContain('calorie-mismatch');
  });

  it('AC-011.5: a negative nutrient is cleared on working, marked as a gap, kept on the snapshot', () => {
    const plan = FoodImporter.plan([row({ nutrients: { calories: 130, iron: -2 } })], []);
    const [food] = plan.upserts;
    expect(food?.working.iron).toBeNull();
    expect(food?.gaps).toContain('iron');
    expect(food?.snapshot.iron).toBe(-2);
    expect(plan.report.negativeGaps).toEqual([{ sourceId: 'row-1', nutrient: 'iron', value: -2 }]);
  });

  it('AC-001.2/AC-001.3: the import keeps a zero and a null as they are', () => {
    const plan = FoodImporter.plan([
      row({ nutrients: { calories: 130, vitaminC: 0, iron: null } }),
    ], []);
    expect(plan.upserts[0]?.working.vitaminC).toBe(0);
    expect(plan.upserts[0]?.working.iron).toBeNull();
  });

  it('AC-011.6: a later import refreshes the snapshot but never replaces a confirmed value', () => {
    const first = FoodImporter.plan([row({
      sourceId: 'a', nutrients: { calories: 130, protein: 2.7 },
    })], []);
    const existing = [{
      ...first.upserts[0]!,
      confirmedFields: ['protein'],
      working: { calories: 130, protein: 5 },
    }];
    const second = FoodImporter.plan([row({
      sourceId: 'a', nutrients: { calories: 140, protein: 3.3 },
    })], existing);
    const [food] = second.upserts;
    expect(food?.key).toBe(first.upserts[0]?.key);
    expect(food?.working.protein).toBe(5);
    expect(food?.working.calories).toBe(140);
    expect(food?.snapshot.protein).toBe(3.3);
  });

  it('015/AC-007.1: a published value wins over the snapshot, on a new food and on a later import', () => {
    const published = new Map([['a', { vitaminA: 370, fiber: 1.3 }]]);
    const first = FoodImporter.plan([row({
      sourceId: 'a', nutrients: { calories: 15, vitaminA: 7405 },
    })], [], published);
    expect(first.upserts[0]?.working.vitaminA).toBe(370);
    expect(first.upserts[0]?.working.fiber).toBe(1.3);
    expect(first.upserts[0]?.snapshot.vitaminA).toBe(7405);
    const second = FoodImporter.plan([row({
      sourceId: 'a', nutrients: { calories: 15, vitaminA: 7405 },
    })], [{ ...first.upserts[0]!, confirmedFields: [] }], published);
    expect(second.upserts[0]?.working.vitaminA).toBe(370);
    expect(second.upserts[0]?.working.fiber).toBe(1.3);
  });

  it('015/AC-007.1: a confirmed value wins over the published one', () => {
    const first = FoodImporter.plan([row({ sourceId: 'a', nutrients: { calories: 15 } })], []);
    const existing = [{
      ...first.upserts[0]!,
      confirmedFields: ['fiber'],
      working: { calories: 15, fiber: 2 },
    }];
    const plan = FoodImporter.plan(
      [row({ sourceId: 'a', nutrients: { calories: 15 } })],
      existing,
      new Map([['a', { fiber: 1.3, sodium: 28 }]]),
    );
    expect(plan.upserts[0]?.working.fiber).toBe(2);
    expect(plan.upserts[0]?.working.sodium).toBe(28);
  });

  it('015/FR-003: a published value fills a gap left by a negative snapshot number', () => {
    const plan = FoodImporter.plan(
      [row({ sourceId: 'a', nutrients: { calories: 15, sodium: -1 } })],
      [],
      new Map([['a', { sodium: 28 }]]),
    );
    expect(plan.upserts[0]?.working.sodium).toBe(28);
    expect(plan.upserts[0]?.gaps).toEqual([]);
    expect(plan.report.negativeGaps).toHaveLength(1);
  });

  it('a confirmed serving survives the next import', () => {
    const first = FoodImporter.plan([row({ sourceId: 'a' })], []);
    const existing = [{
      ...first.upserts[0]!,
      confirmedFields: ['serving'],
      servingUnit: 'unit' as const,
      servingSizeGrams: 45,
      servingMarkedDefault: false,
    }];
    const second = FoodImporter.plan([row({ sourceId: 'a', servingUnit: 'scoop', servingSizeGrams: 30 })], existing);
    expect(second.upserts[0]?.servingUnit).toBe('unit');
    expect(second.upserts[0]?.servingSizeGrams).toBe(45);
    expect(second.upserts[0]?.snapshotServingUnit).toBe('scoop');
  });

  it('AC-011.7: an unknown category is stored as Outros and flagged', () => {
    const plan = FoodImporter.plan([row({ category: 'Snacks' })], []);
    const [food] = plan.upserts;
    expect(food?.category).toBe('Outros');
    expect(food?.flags).toContain('unknown-category');
    expect(plan.report.unknownCategories).toEqual([{ sourceId: 'row-1', category: 'Snacks' }]);
  });

  it('upserts by the source row id, not by name', () => {
    const first = FoodImporter.plan([row({ sourceId: 'a', namePt: 'Arroz branco' })], []);
    const second = FoodImporter.plan([row({ sourceId: 'a', namePt: 'Arroz branco cozido' })], first.upserts.map((f) => ({ ...f, confirmedFields: [] })));
    expect(second.upserts).toHaveLength(1);
    expect(second.upserts[0]?.key).toBe(first.upserts[0]?.key);
  });

  it('AC-011.5: a refresh clears a new negative on working and reports the gap', () => {
    const first = FoodImporter.plan([row({ sourceId: 'a' })], []);
    const existing = [{ ...first.upserts[0]!, confirmedFields: [] }];
    const second = FoodImporter.plan([row({
      sourceId: 'a', nutrients: { calories: 130, iron: -3 },
    })], existing);
    expect(second.upserts[0]?.working.iron).toBeNull();
    expect(second.upserts[0]?.gaps).toContain('iron');
    expect(second.report.negativeGaps).toEqual([{ sourceId: 'a', nutrient: 'iron', value: -3 }]);
  });

  it('a refresh with an unknown category stores Outros and flags it again', () => {
    const first = FoodImporter.plan([row({ sourceId: 'a' })], []);
    const existing = [{ ...first.upserts[0]!, confirmedFields: [] }];
    const second = FoodImporter.plan([row({ sourceId: 'a', category: 'Snacks' })], existing);
    expect(second.upserts[0]?.category).toBe('Outros');
    expect(second.upserts[0]?.flags).toContain('unknown-category');
  });

  it('a row without calories runs no calorie check', () => {
    const plan = FoodImporter.plan([row({
      nutrients: { protein: 20, carbohydrate: 0, fat: 0 },
    })], []);
    expect(plan.upserts[0]?.flags).not.toContain('calorie-mismatch');
    expect(plan.report.calorieMismatches).toEqual([]);
    expect(FoodImporter.failsCalorieCheck({ calories: null, protein: 20 })).toBe(false);
  });
});
