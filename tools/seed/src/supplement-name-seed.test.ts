import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import SupplementNameSeed from './supplement-name-seed.ts';

const names = new URL('../data/supplement-names.json', import.meta.url);
const compounds = new URL('../data/compounds.json', import.meta.url);

type CatalogProduct = { slug: string; type: string };

describe('supplement names (023/FR-011)', () => {
  it('stores a sourced name and leaves a blend unnamed', () => {
    const rows = SupplementNameSeed.load(JSON.parse(readFileSync(names, 'utf8')));
    const catalog = JSON.parse(readFileSync(compounds, 'utf8')) as CatalogProduct[];
    const supplements = new Set(
      catalog.filter((row) => row.type === 'supplement').map((row) => row.slug),
    );
    expect(rows.length).toBeGreaterThan(20);
    rows.forEach((row) => {
      expect(supplements.has(row.slug)).toBe(true);
      expect(row.scientificName.length).toBeGreaterThan(0);
    });
    expect(rows.find((row) => row.slug === 'vitamin-e')?.scientificName)
      .toBe('Vitamin-E');
    expect(rows.find((row) => row.slug === 'vitamin-c')?.scientificName)
      .toBe('L-Ascorbic Acid');
    expect(rows.find((row) => row.slug === 'vitamin-d3')?.scientificName)
      .toBe('Cholecalciferol');
    expect(rows.find((row) => row.slug === 'ashwagandha')?.scientificName)
      .toBe('Withania somnifera');
    expect(rows.find((row) => row.slug === 'omega-3')).toBeUndefined();
    expect(rows.find((row) => row.slug === 'cordyceps')).toBeUndefined();
    expect(rows.find((row) => row.slug === 'methylcobalamin')?.scientificName)
      .toBe('Methylcobalamin');
    expect(rows.find((row) => row.slug === 'serenoa')?.scientificName)
      .toBe('Serenoa repens');
    expect(rows.find((row) => row.slug === 'l-citrulline')?.scientificName)
      .toBe('Citrulline');
    expect(rows.find((row) => row.slug === '5-htp')?.scientificName)
      .toBe('Oxitriptan');
    expect(SupplementNameSeed.load([{
      slug: 'serenoa',
      scientificName: 'Serenoa repens',
      source: 'FoodOn, CC BY 4.0, FOODON_03414202; NCBI Taxonomy 4722',
    }])).toHaveLength(1);
  });

  it('refuses a row that has no source, name, or slug', () => {
    expect(() => SupplementNameSeed.load({})).toThrow('not a list');
    expect(() => SupplementNameSeed.load([null])).toThrow('not an object');
    expect(() => SupplementNameSeed.load([{ scientificName: 'Creatine' }]))
      .toThrow('slug');
    expect(() => SupplementNameSeed.load([{ slug: 'creatine' }]))
      .toThrow('scientific name');
    expect(() => SupplementNameSeed.load([{
      slug: 'creatine', scientificName: 'Creatine', source: 'invented',
    }])).toThrow('source');
    expect(() => SupplementNameSeed.load([
      {
        slug: 'creatine',
        scientificName: 'Creatine',
        source: 'PubChem, CID 586',
      },
      {
        slug: 'creatine',
        scientificName: 'Creatine',
        source: 'PubChem, CID 586',
      },
    ])).toThrow('repeats a slug');
  });
});
