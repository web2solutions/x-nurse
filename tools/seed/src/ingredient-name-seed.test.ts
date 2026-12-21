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
    expect(() => IngredientNameSeed.load({})).toThrow('not a list');
    expect(() => IngredientNameSeed.load([null])).toThrow('not an object');
    expect(() => IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: '',
      scientificName: 'Triticum aestivum',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 172686',
    }])).toThrow('no ingredient');
    expect(() => IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'wheat flour',
      scientificName: '',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 172686',
    }])).toThrow('no scientific name');
    const named = IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'wheat flour',
      scientificName: 'Triticum aestivum',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 172686',
    }]);
    expect(named).toEqual([{
      sourceId: 'food-1',
      ingredient: 'wheat flour',
      scientificName: 'Triticum aestivum',
      source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 172686',
    }]);
    expect(() => IngredientNameSeed.load([named[0], named[0]])).toThrow('repeats');
  });
});
