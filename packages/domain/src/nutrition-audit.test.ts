import { describe, expect, it } from 'bun:test';

import DiaryEntry from './diary-entry';
import Food from './food';
import Measurement from './measurement';
import NutritionLogRedactor from './nutrition-audit';

describe('NutritionLogRedactor (008/FR-015, NFR-002, T-027)', () => {
  it('AC-015.5: the log of a saved meal has neither the food name nor a nutrient amount', () => {
    const food = new Food({
      id: 'food-1',
      namePt: 'Salmão grelhado',
      nameEn: 'Grilled salmon',
      category: 'Carnes',
      retired: false,
      flags: [],
      servingUnit: 'g',
      servingSizeGrams: 100,
      servingMarkedDefault: false,
      snapshotServingUnit: 'g',
      snapshotServingSizeGrams: 100,
      confirmedFields: [],
      snapshot: { calories: 208, protein: 20.42 },
      working: { calories: 208, protein: 20.42 },
    });
    const entry = DiaryEntry.log({
      memberId: 'member-1', localDay: '2026-12-06', food, grams: 180,
    });

    const fields = NutritionLogRedactor.diaryEntryLogged('entry-9');
    const serialized = JSON.stringify(fields);
    expect(serialized).not.toContain('Salmão');
    expect(serialized).not.toContain('salmon');
    expect(serialized).not.toContain('20.42');
    expect(serialized).not.toContain('374.4');
    expect(serialized).not.toContain(String(entry.grams));
    expect(fields).toEqual({ action: 'diary-entry-logged', recordId: 'entry-9' });
  });

  it('scrub drops meal, nutrient, and measurement fields from any log line', () => {
    const clean = NutritionLogRedactor.scrub({
      action: 'measurement-saved',
      recordId: 'm-1',
      foodName: 'Salmão',
      protein: '20.42',
      grams: '180',
      waistCm: '91.5',
      nutrients: 'x',
    });
    expect(clean).toEqual({ action: 'measurement-saved', recordId: 'm-1' });
  });

  it('the measurement log line carries the action and the record id only', () => {
    const row = Measurement.empty('member-1', '2026-12-06');
    expect(row.value('waistCm')).toBeNull();
    expect(NutritionLogRedactor.measurementSaved('m-2')).toEqual({
      action: 'measurement-saved', recordId: 'm-2',
    });
  });
});
