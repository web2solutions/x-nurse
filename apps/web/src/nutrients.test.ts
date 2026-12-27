import { describe, expect, test } from 'bun:test';
import { isSummed, nutrientSheet } from './nutrients';

const value = (per100: Record<string, number | null>, catalog: boolean, key: string) => (
  nutrientSheet(per100, catalog).flatMap(({ lines }) => lines).find((line) => line.key === key)
);

describe('the sheet of a food (014/AC-046.3)', () => {
  test('a nutrient without a value has no data, and a real zero stays zero', () => {
    const egg = { sodium: 70, calcium: 0, vitaminC: 0 };
    expect(value(egg, true, 'sodium')).toMatchObject({ per100: 70, unit: 'mg', label: 'Sódio' });
    expect(value(egg, true, 'calcium')!.per100).toBe(0);
    expect(value(egg, true, 'fiber')!.per100).toBeNull();
    expect(value(egg, true, 'collagen')).toBeUndefined();
  });

  test('four minerals all at zero are no data in the catalog and true in an own food', () => {
    const none = {
      calcium: 0, phosphorus: 0, potassium: 0, sodium: 0, iron: 0,
    };
    expect(value(none, true, 'sodium')!.per100).toBeNull();
    expect(value(none, true, 'iron')!.per100).toBe(0);
    expect(value(none, false, 'sodium')!.per100).toBe(0);
  });
});

test('029/AC-052.1 a chosen day has the nutrients that the evolution sums', () => {
  const day = ['protein', 'collagen', 'vitaminA', 'vitaminE', 'fiber', 'selenium', 'iron'];
  expect(day.filter(isSummed)).toEqual(['vitaminE', 'fiber', 'selenium', 'iron']);
});
