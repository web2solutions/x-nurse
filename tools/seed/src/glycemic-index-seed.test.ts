import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import GlycemicIndexSeed from './glycemic-index-seed.ts';

const indices = new URL('../data/glycemic-indices.json', import.meta.url);
const foods = new URL('../data/foods.json', import.meta.url);

type CatalogFood = { sourceId: string; namePt: string };

describe('glycemic indices (023/FR-003)', () => {
  it('stores a published glucose-scale value and leaves shrimp empty', () => {
    const rows = GlycemicIndexSeed.load(JSON.parse(readFileSync(indices, 'utf8')));
    const catalog = JSON.parse(readFileSync(foods, 'utf8')) as CatalogFood[];
    const ids = new Set(catalog.map((food) => food.sourceId));
    expect(rows.length).toBeGreaterThan(10);
    rows.forEach((row) => {
      expect(ids.has(row.sourceId)).toBe(true);
      expect(row.glycemicIndex).toBeGreaterThan(0);
    });
    const banana = catalog.find((food) => food.namePt === 'Banana');
    const rice = catalog.find((food) => food.namePt === 'Arroz Branco');
    const shrimp = catalog.find((food) => food.namePt === 'Camarão');
    expect(rows.find((row) => row.sourceId === banana?.sourceId)?.glycemicIndex).toBe(51);
    expect(rows.find((row) => row.sourceId === rice?.sourceId)?.glycemicIndex).toBe(73);
    expect(rows.find((row) => row.sourceId === shrimp?.sourceId)).toBeUndefined();
    const soyMilk = catalog.find((food) => food.namePt === 'Leite de Soja');
    const cola = catalog.find((food) => food.namePt === 'Refrigerante Cola');
    expect(cola?.sourceId).toBe('538e1c57-321d-4361-8582-dd5783d197fb');
    expect(rows.find((row) => row.sourceId === soyMilk?.sourceId)?.glycemicIndex).toBe(34);
    expect(rows.find((row) => row.sourceId === cola?.sourceId)).toBeUndefined();
    expect(GlycemicIndexSeed.load([{
      sourceId: 'food-1',
      glycemicIndex: 34,
      source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table A1, Soy milk',
    }])).toHaveLength(1);
  });

  it('refuses a row that has no source, value, or source id', () => {
    expect(() => GlycemicIndexSeed.load({})).toThrow('not a list');
    expect(() => GlycemicIndexSeed.load([null])).toThrow('not an object');
    expect(() => GlycemicIndexSeed.load([{ glycemicIndex: 51 }])).toThrow('source id');
    expect(() => GlycemicIndexSeed.load([{ sourceId: 'food-1' }])).toThrow('published value');
    expect(() => GlycemicIndexSeed.load([{
      sourceId: 'food-1', glycemicIndex: 51, source: 'invented',
    }])).toThrow('source');
    expect(() => GlycemicIndexSeed.load([
      {
        sourceId: 'food-1',
        glycemicIndex: 51,
        source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table 1, Banana, raw',
      },
      {
        sourceId: 'food-1',
        glycemicIndex: 51,
        source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table 1, Banana, raw',
      },
    ])).toThrow('repeats a source id');
  });
});

it('023/T-021 matches the declared food and preparation and retains distinct sources', () => {
  const row = {
    sourceId: 'rice',
    food: 'Rice',
    preparation: 'boiled',
    sourceFood: 'Rice',
    sourcePreparation: 'boiled',
    rank: 'study',
    glycemicIndex: 73,
    source: 'Study',
  };
  expect(GlycemicIndexSeed.load([
    row, {
      ...row, source: 'Group', rank: 'community', published: '2014-05-21',
    },
    {
      ...row, source: 'Book', rank: 'table', published: '2009',
    },
    { ...row, sourcePreparation: 'fried' }, { ...row, sourceFood: 'Other' },
  ])).toHaveLength(3);
  expect(GlycemicIndexSeed.load([{
    ...row,
    source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, Table 1, Rice',
    sourcePreparation: 'fried',
  }])).toEqual([]);
  expect(() => GlycemicIndexSeed.load([{ ...row, source: ' ' }])).toThrow('source');
  expect(() => GlycemicIndexSeed.load([{ ...row, published: '2021-02-29' }])).toThrow('date');
  expect(() => GlycemicIndexSeed.load([{ ...row, sourceFood: '' }])).toThrow('match');
});
