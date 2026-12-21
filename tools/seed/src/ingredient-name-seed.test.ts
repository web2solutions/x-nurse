import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import IngredientNameSeed from './ingredient-name-seed.ts';

const names = new URL('../data/ingredient-names.json', import.meta.url);

describe('ingredient name seed (023/FR-011, AC-011.2)', () => {
  it('loads the committed list and refuses a row without a usable source', () => {
    const rows = IngredientNameSeed.load(JSON.parse(readFileSync(names, 'utf8')));
    expect(Array.isArray(rows)).toBe(true);
    rows.forEach((row) => {
      expect(row.scientificName.length).toBeGreaterThan(0);
      expect(row.source.length).toBeGreaterThan(0);
    });
    expect(() => IngredientNameSeed.load([{ scientificName: 'Triticum aestivum' }]))
      .toThrow('no source id');
    expect(() => IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'wheat flour',
      scientificName: 'Triticum aestivum',
      source: 'invented',
    }])).toThrow('no usable source');
  });
});
