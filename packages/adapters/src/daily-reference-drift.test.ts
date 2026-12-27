import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { NutrientReference, referencedNutrients } from '@x-nurse/domain';

// 008/AC-014.8: the public site copies the column of a man of 31 to 50 years of NutrientReference.
// The site cannot import the domain package, so this test reads the copied table.

const siteTable = readFileSync(
  new URL('../../../apps/site/src/lib/daily-reference.ts', import.meta.url),
  'utf8',
);

const valueOf = (key: string): number => {
  const match = siteTable.match(new RegExp(`${key}: \\{ label: '[^']+', unit: '[^']+', value: ([0-9.]+) \\}`, 'u'));
  if (match === null) {
    throw new Error(`the public table has no row for ${key}`);
  }
  return Number(match[1]);
};

describe('public daily reference (008/AC-014.8)', () => {
  it('matches NutrientReference for every referenced nutrient from 31 to 50 years', () => {
    referencedNutrients.forEach((key) => {
      [31, 50].forEach((ageYears) => {
        const row = NutrientReference.of(key, { sex: 'male', ageYears });
        expect([key, valueOf(key)]).toEqual([key, row!.amount]);
      });
    });
  });

  it('names that sex and that age', () => {
    expect(siteTable).toContain("[['Sexo', 'masculino'], ['Idade', '31 a 50 anos']]");
  });
});
