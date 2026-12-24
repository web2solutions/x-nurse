import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import IngredientNameSeed from './ingredient-name-seed.ts';

const names = new URL('../data/ingredient-names.json', import.meta.url);

describe('ingredient name seed (023/FR-011, AC-011.2)', () => {
  it('loads the committed list and refuses a row without a usable source', () => {
    const rows = IngredientNameSeed.load(JSON.parse(readFileSync(names, 'utf8')));
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((row) => {
      expect(row.scientificName.length).toBeGreaterThan(0);
      expect(row.source.length).toBeGreaterThan(0);
    });
    expect(rows.some((row) => row.scientificName === 'Malus domestica')).toBe(true);
    expect(rows.some((row) => row.scientificName === 'Secale cereale')).toBe(true);
    expect(rows.some((row) => row.scientificName === 'Theobroma cacao')).toBe(true);
    expect(rows.some((row) => (
      row.sourceId === 'usda-sr-legacy-171622' && row.scientificName === 'Sus scrofa'
    ))).toBe(true);
    expect(rows.some((row) => (
      row.sourceId === 'usda-sr-legacy-175118' && row.scientificName === 'Clupea harengus'
    ))).toBe(true);
    expect(rows.some((row) => (
      row.sourceId === 'usda-sr-legacy-174183'
      && row.scientificName === 'Engraulis encrasicolus'
    ))).toBe(true);
    expect(rows.some((row) => (
      row.sourceId === 'usda-sr-legacy-173472'
      && row.ingredient === 'horseradish'
      && row.scientificName === 'Armoracia rusticana'
    ))).toBe(true);
    expect(rows.filter((row) => (
      row.sourceId === '1abf0279-44ec-48d3-ba10-2344f965e850'
    ))).toEqual([{
      sourceId: '1abf0279-44ec-48d3-ba10-2344f965e850',
      ingredient: 'whole milk',
      scientificName: 'Bos taurus',
      source: 'NCBI Taxonomy 9913',
    }]);
    expect(IngredientNameSeed.load([{
      sourceId: 'food-1',
      ingredient: 'apple',
      scientificName: 'Malus domestica',
      source: 'NCBI Taxonomy 3750',
    }])).toHaveLength(1);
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
