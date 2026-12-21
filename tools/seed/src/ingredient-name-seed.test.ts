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
    expect(() => IngredientNameSeed.load([{ scientificName: 'Triticum aestivum L.' }]))
      .toThrow('no source id');
    expect(() => IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'Wheat, hard red winter',
      scientificName: 'Triticum aestivum L.',
      source: 'invented',
    }])).toThrow('no usable source');
    expect(() => IngredientNameSeed.load({})).toThrow('not a list');
    expect(() => IngredientNameSeed.load([null])).toThrow('not an object');
    expect(() => IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: '',
      scientificName: 'Triticum aestivum L.',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 168890',
    }])).toThrow('no ingredient');
    expect(() => IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'Wheat, hard red winter',
      scientificName: '',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 168890',
    }])).toThrow('no scientific name');
    const named = IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'Wheat, hard red winter',
      scientificName: 'Triticum aestivum L.',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 168890',
    }]);
    expect(named).toEqual([{
      sourceId: 'food-1',
      ingredient: 'Wheat, hard red winter',
      scientificName: 'Triticum aestivum L.',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 168890',
    }]);
    expect(() => IngredientNameSeed.load([named[0], named[0]])).toThrow('repeats');
  });
});
