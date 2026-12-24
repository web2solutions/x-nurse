import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import ScientificNameSeed from './scientific-name-seed.ts';

const names = new URL('../data/scientific-names.json', import.meta.url);
const foods = new URL('../data/foods.json', import.meta.url);
const keto = new URL('../data/keto-foods.json', import.meta.url);

type CatalogFood = { sourceId: string; namePt: string };

describe('scientific names (023/FR-011)', () => {
  it('stores a sourced name and leaves a prepared food unnamed', () => {
    const rows = ScientificNameSeed.load(JSON.parse(readFileSync(names, 'utf8')));
    const catalog = [
      ...JSON.parse(readFileSync(foods, 'utf8')) as CatalogFood[],
      ...JSON.parse(readFileSync(keto, 'utf8')) as CatalogFood[],
    ];
    const ids = new Set(catalog.map((food) => food.sourceId));
    expect(rows.length).toBeGreaterThan(200);
    rows.forEach((row) => {
      expect(ids.has(row.sourceId)).toBe(true);
      expect(row.scientificName.length).toBeGreaterThan(0);
    });
    const banana = catalog.find((food) => food.namePt === 'Banana');
    const rice = catalog.find((food) => food.namePt === 'Arroz Branco');
    const shrimp = catalog.find((food) => food.namePt === 'Camarão');
    const cookedShrimp = catalog.find((food) => food.namePt === 'Camarão Cozido');
    const frenchBread = catalog.find((food) => food.namePt === 'Pão francês');
    const splitPeas = catalog.find((food) => food.namePt === 'Ervilha Partida');
    const venison = catalog.find((food) => food.namePt === 'Carne de Veado');
    const scallops = catalog.filter((food) => food.namePt === 'Vieira');
    expect(rows.find((row) => row.sourceId === banana?.sourceId)?.scientificName)
      .toBe('Musa acuminata Colla');
    expect(rows.find((row) => row.sourceId === rice?.sourceId)?.scientificName)
      .toBe('Oryza sativa');
    const shrimpRow = rows.find((row) => row.sourceId === shrimp?.sourceId);
    expect(shrimpRow?.scientificName).toBe('Penaeidae and Pandalidae');
    expect(shrimpRow?.source).toBe(
      'USDA FoodData Central, SR Legacy, April 2018, FDC 174210',
    );
    expect(rows.find((row) => row.sourceId === splitPeas?.sourceId)?.scientificName)
      .toBe('Pisum sativum');
    expect(rows.find((row) => row.sourceId === venison?.sourceId)?.scientificName)
      .toBe('Odocoileus spp.');
    expect(scallops).toHaveLength(2);
    scallops.forEach((food) => {
      expect(rows.find((row) => row.sourceId === food.sourceId)?.scientificName)
        .toBe('Pectinidae');
    });
    expect(rows.find((row) => row.sourceId === cookedShrimp?.sourceId)).toBeUndefined();
    expect(rows.find((row) => row.sourceId === frenchBread?.sourceId)).toBeUndefined();
    expect(rows.find((row) => row.sourceId === 'usda-sr-legacy-175118')).toBeUndefined();
    expect(rows.find((row) => row.sourceId === 'usda-sr-legacy-174183')).toBeUndefined();
    expect(rows.find((row) => row.sourceId === 'usda-sr-legacy-173472')).toBeUndefined();
    const avocadoOil = catalog.find((food) => food.namePt === 'Óleo de Abacate');
    const canolaOil = catalog.find((food) => food.namePt === 'Óleo de Canola');
    const tilapia = catalog.find((food) => food.namePt === 'Tilápia crua');
    expect(rows.find((row) => row.sourceId === avocadoOil?.sourceId)?.scientificName)
      .toBe('Persea americana');
    expect(rows.find((row) => row.sourceId === canolaOil?.sourceId)?.scientificName)
      .toBe('Brassica napus var. napus');
    expect(rows.find((row) => row.sourceId === tilapia?.sourceId)?.scientificName)
      .toBe('Tilapia');
    expect(ScientificNameSeed.load([{
      sourceId: 'food-1',
      scientificName: 'Persea americana',
      source: 'NCBI Taxonomy 3435',
    }])).toHaveLength(1);
  });

  it('refuses a row that has no source, name, or source id', () => {
    expect(() => ScientificNameSeed.load({})).toThrow('not a list');
    expect(() => ScientificNameSeed.load([null])).toThrow('not an object');
    expect(() => ScientificNameSeed.load([{ scientificName: 'Musa acuminata' }]))
      .toThrow('source id');
    expect(() => ScientificNameSeed.load([{ sourceId: 'food-1' }])).toThrow('scientific name');
    expect(() => ScientificNameSeed.load([{
      sourceId: 'food-1', scientificName: 'Musa acuminata', source: 'invented',
    }])).toThrow('source');
    expect(() => ScientificNameSeed.load([
      {
        sourceId: 'food-1',
        scientificName: 'Musa acuminata',
        source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 173944',
      },
      {
        sourceId: 'food-1',
        scientificName: 'Musa acuminata',
        source: 'USDA FoodData Central, SR Legacy, April 2018, FDC 173944',
      },
    ])).toThrow('repeats a source id');
  });
});
