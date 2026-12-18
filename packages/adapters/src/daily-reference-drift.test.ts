import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { NutrientReference, referencedNutrients } from '@x-nurse/domain';

// 008/AC-014.8: the public sheet copies the 19-to-30 column of NutrientReference.
// The site cannot import the domain package, so this test reads the copied table.

const siteTable = readFileSync(
  new URL('../../../apps/site/src/lib/daily-reference.ts', import.meta.url),
  'utf8',
);

const rowOf = (key: string): { male: number; female: number; kind: string } => {
  const match = siteTable.match(new RegExp(
    `${key}: vitamin\\('[^']+', '[^']+', '(rda|ai)', ([0-9.]+), ([0-9.]+)\\)`,
    'u',
  ));
  if (match === null) {
    throw new Error(`the public table has no row for ${key}`);
  }
  return { kind: match[1]!, male: Number(match[2]), female: Number(match[3]) };
};

describe('public daily reference (008/AC-014.8)', () => {
  it('matches NutrientReference for every referenced nutrient at ages 19 to 30', () => {
    referencedNutrients.forEach((key) => {
      const row = rowOf(key);
      const male = NutrientReference.of(key, { sex: 'male', ageYears: 25 });
      const female = NutrientReference.of(key, { sex: 'female', ageYears: 25 });
      expect(male, key).not.toBeNull();
      expect(female, key).not.toBeNull();
      expect(row.male).toBe(male!.amount);
      expect(row.female).toBe(female!.amount);
      expect(row.kind).toBe(male!.kind);
    });
  });
});
