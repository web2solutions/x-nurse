import { readFileSync } from 'node:fs';
import { nutrientKeys, type SnapshotFoodRow } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import SourcedNutrientFill from './sourced-nutrient-fill.ts';

const srLegacyFile = new URL('../../../packages/adapters/data/sr-legacy-empty-fills.json', import.meta.url);
const fillsFile = new URL('../../../packages/adapters/data/sourced-nutrient-fills.json', import.meta.url);
const laterFillsFile = new URL('../../../packages/adapters/data/sourced-nutrient-fills-2.json', import.meta.url);
const foodsFile = new URL('../data/foods.json', import.meta.url);
const ketoFile = new URL('../data/keto-foods.json', import.meta.url);

describe('sourced nutrient fills (008, 017)', () => {
  it('accepts a same-food fill and leaves the imported snapshot empty', () => {
    const rows = [
      ...SourcedNutrientFill.load(JSON.parse(readFileSync(fillsFile, 'utf8'))),
      ...SourcedNutrientFill.load(JSON.parse(readFileSync(laterFillsFile, 'utf8'))),
    ];
    const catalog = [
      ...JSON.parse(readFileSync(foodsFile, 'utf8')) as SnapshotFoodRow[],
      ...JSON.parse(readFileSync(ketoFile, 'utf8')) as SnapshotFoodRow[],
    ];
    const byId = new Map(catalog.map((food) => [food.sourceId, food]));
    expect(rows.length).toBeGreaterThan(100);
    rows.forEach((row) => {
      const food = byId.get(row.sourceId);
      expect(food).toBeDefined();
      expect((nutrientKeys as readonly string[]).includes(row.nutrient)).toBe(true);
      expect(row.nutrient).not.toBe('collagen');
      expect(food?.nutrients[row.nutrient as keyof typeof food.nutrients]).toBeNull();
      expect(food?.nutrients.collagen).toBeNull();
    });
    const salami = catalog.find((food) => food.namePt === 'Salame');
    const sausage = catalog.find((food) => food.namePt === 'Salsicha matinal');
    const grouper = catalog.find((food) => food.namePt === 'Garoupa');
    expect(salami?.nutrients.vitaminE).toBeNull();
    expect(sausage?.nutrients.leucine).toBeNull();
    expect(grouper?.nutrients.vitaminE).toBeNull();
    expect(rows.find((row) => (
      row.sourceId === salami?.sourceId && row.nutrient === 'vitaminE'
    ))).toMatchObject({ value: 0.22, source: 'Canadian Nutrient File, 2026' });
    expect(rows.find((row) => (
      row.sourceId === sausage?.sourceId && row.nutrient === 'leucine'
    ))?.value).toBe(0.93);
    expect(rows.find((row) => (
      row.sourceId === grouper?.sourceId && row.nutrient === 'vitaminE'
    ))?.value).toBe(0.5);
    const lemon = catalog.find((food) => food.namePt === 'Limão');
    expect(rows.find((row) => (
      row.sourceId === lemon?.sourceId && row.nutrient === 'leucine'
    ))).toMatchObject({
      value: 0.0124,
      source: 'Danish Food Composition Database, Frida 6.1',
    });
    expect(rows.find((row) => (
      row.sourceId === salami?.sourceId && row.nutrient === 'vitaminK'
    ))).toBeUndefined();
  });

  it('refuses collagen, a closest row, and a source the validator does not accept', () => {
    const valid = {
      sourceId: 'usda-sr-legacy-174603',
      nutrient: 'vitaminE',
      value: 0.22,
      source: 'Canadian Nutrient File, 2026',
      reference: 'CNF 5684: Deli-meat, salami, Italian, pork',
      closest: false,
    };
    expect(SourcedNutrientFill.load({ fills: [valid] })).toHaveLength(1);
    expect(() => SourcedNutrientFill.load({ fills: [{ ...valid, nutrient: 'collagen' }] }))
      .toThrow('fills collagen');
    expect(() => SourcedNutrientFill.load({ fills: [{ ...valid, closest: true }] }))
      .toThrow('not the same food');
    expect(() => SourcedNutrientFill.load({
      fills: [{ ...valid, source: 'TACO, 2011' }],
    })).toThrow('no usable source');
    expect(SourcedNutrientFill.load({
      fills: [{
        ...valid,
        source: 'Danish Food Composition Database, Frida 6.1',
        reference: 'Frida 21: Lemon, raw',
      }],
    })).toHaveLength(1);
    expect(() => SourcedNutrientFill.load({ fills: [{ ...valid, value: -1 }] }))
      .toThrow('no published value');
    expect(() => SourcedNutrientFill.load({})).toThrow('no fills');
    expect(() => SourcedNutrientFill.load([])).toThrow('not an object');
    expect(SourcedNutrientFill.load({
      fills: [{
        ...valid,
        source: 'USDA FoodData Central, SR Legacy, April 2018',
        reference: 'FDC 169414: Seeds, flaxseed',
      }],
    })).toHaveLength(1);
  });

  it('accepts the committed SR Legacy fill file', () => {
    const rows = SourcedNutrientFill.load(JSON.parse(readFileSync(srLegacyFile, 'utf8')));
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((row) => {
      expect(row.source).toBe('USDA FoodData Central, SR Legacy, April 2018');
      expect(row.closest).toBe(false);
    });
  });
});
