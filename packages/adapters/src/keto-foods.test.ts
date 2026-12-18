import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import {
  FoodImporter,
  foodCategories,
  nutrientKeys,
  type SnapshotFoodRow,
} from '@x-nurse/domain';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';

type ProvenanceValue = {
  value: number;
  fdcId: number;
  description: string;
  closest: boolean;
};

type BatchFood = {
  sourceId: string;
  namePt: string;
  nameEn: string;
  kitchen: string;
  category: string;
  fdcId: number;
  description: string;
  closest: string | null;
  values: Record<string, ProvenanceValue>;
  measures: { label: string; grams: number; portion: string }[];
};

type ProvenanceFile = {
  source: string;
  foods: BatchFood[];
};

const load = createRequire(import.meta.url);
const provenance = load('../data/keto-food-sources.json') as ProvenanceFile;
const batch = JSON.parse(readFileSync(
  new URL('../../../tools/seed/data/keto-foods.json', import.meta.url),
  'utf8',
)) as SnapshotFoodRow[];
const catalog = JSON.parse(readFileSync(
  new URL('../../../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotFoodRow[];
const existing = load('../data/food-corrections.json') as {
  foods: { sourceId: string; description: string }[];
};

const norm = (value: string): string => value
  .normalize('NFD')
  .replace(/\p{M}/gu, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/gu, ' ')
  .trim();

const bannedMeasure = /\b(oz|ounce|ounces|lb|lbs|pound|pounds|package|packages|yield|yields)\b/iu;

// AC-004.1: sugar, grain, legume, starchy root, sweetened product, fruit other than
// avocado, olive, lemon and lime, and a ready-made dish. Word boundaries keep
// "corned" and "grapeseed" out of the grain and fruit classes.
const bannedClass = /\b(sugar|sugars|honey|syrup|molasses|candy|chocolate|jam|jelly|wheat|rice|oats?|oatmeal|barley|rye|corn|maize|flour|bread|pasta|noodles?|cereal|quinoa|millet|buckwheat|couscous|beans?|lentils?|chickpeas?|peas|soybeans?|peanuts?|potatoes?|yams?|cassava|manioc|taro|plantains?|apples?|bananas?|oranges?|grapes?|mango|pineapple|strawberr(?:y|ies)|blueberr(?:y|ies)|coconut|peaches?|pears?|melons?|watermelon|papaya|kiwi|cherr(?:y|ies)|plums?|soup|stew|pizza|sandwich|casserole|pie|cake|cookies?|pancake|lasagna|risotto|burger)\b/iu;
const bannedName = /\b(acucar|arroz|trigo|aveia|milho|feijao|lentilha|batata|mandioca|inhame|banana|maca|laranja|coco|sopa|feijoada|farofa)\b/u;

const publishedValue = (food: BatchFood, nutrient: string): number => {
  const entry = food.values[nutrient];
  if (entry === undefined) {
    throw new Error(`${food.namePt} has no published ${nutrient}`);
  }
  return entry.value;
};

describe('keto batch file (017)', () => {
  it('AC-001.1, AC-002.1: at least 100 of each cuisine, none already in the catalog', () => {
    const kitchens = { br: 0, us: 0 };
    const names = new Set<string>();
    catalog.forEach((food) => {
      if (food.namePt) names.add(norm(food.namePt));
      if (food.nameEn) names.add(norm(food.nameEn));
    });
    const descriptions = new Set(existing.foods.map((food) => food.description));
    const sourceIds = new Set(catalog.map((food) => food.sourceId));
    const seen = new Set<string>();
    provenance.foods.forEach((food) => {
      expect(food.kitchen === 'br' || food.kitchen === 'us').toBe(true);
      kitchens[food.kitchen as 'br' | 'us'] += 1;
      expect(seen.has(food.sourceId)).toBe(false);
      expect(seen.has(String(food.fdcId))).toBe(false);
      seen.add(food.sourceId);
      seen.add(String(food.fdcId));
      expect(names.has(norm(food.namePt))).toBe(false);
      expect(names.has(norm(food.nameEn))).toBe(false);
      expect(descriptions.has(food.description)).toBe(false);
      expect(sourceIds.has(food.sourceId)).toBe(false);
    });
    expect(kitchens.br).toBeGreaterThanOrEqual(100);
    expect(kitchens.us).toBeGreaterThanOrEqual(100);
    expect(provenance.foods).toHaveLength(batch.length);
  });

  it('AC-003.1, AC-004.1, AC-005.1: the gate, the allowlist, and empty collagen', () => {
    provenance.foods.forEach((food) => {
      const row = batch.find((item) => item.sourceId === food.sourceId);
      const carb = row?.nutrients.carbohydrate ?? null;
      const fiber = row?.nutrients.fiber ?? null;
      expect(carb).not.toBeNull();
      expect(fiber).not.toBeNull();
      const net = (carb ?? 0) - (fiber ?? 0);
      if (food.category === 'Óleos e Gorduras') {
        expect(carb ?? 0).toBeLessThanOrEqual(1);
      } else {
        expect(net).toBeLessThanOrEqual(10);
      }
      expect((foodCategories as readonly string[]).includes(food.category)).toBe(true);
      expect(row?.nutrients.collagen).toBeNull();
      expect(row?.nutrients.citrulline).toBeNull();
      Object.keys(row?.nutrients ?? {}).forEach((key) => {
        expect((nutrientKeys as readonly string[]).includes(key)).toBe(true);
      });
      if (food.category === 'Frutas') {
        expect(food.description).toMatch(/olive|lemon|lime/iu);
      }
      expect(food.description).not.toMatch(/\b(garlic|onion|tomato|sweetened|honey)\b/iu);
      expect(food.description).not.toMatch(bannedClass);
      expect(food.nameEn).not.toMatch(bannedClass);
      expect(norm(food.namePt)).not.toMatch(/\b(alho|cebola|tomate|feijoada|farofa)\b/u);
      expect(norm(food.namePt)).not.toMatch(bannedName);
      expect(norm(food.nameEn)).not.toMatch(bannedName);
    });
  });

  it('AC-006.1, AC-007.1, AC-008.1: provenance, measures, and the published calorie', () => {
    const plan = FoodImporter.plan(batch, []);
    provenance.foods.forEach((food) => {
      expect(food.sourceId.startsWith('usda-sr-legacy-')).toBe(true);
      expect(food.values.fiber).toBeDefined();
      expect(food.values.fiber?.description).toBe(food.description);
      expect(food.values.collagen).toBeUndefined();
      expect(food.values.citrulline).toBeUndefined();
      Object.entries(food.values).forEach(([nutrient, entry]) => {
        expect((nutrientKeys as readonly string[]).includes(nutrient)).toBe(true);
        expect(entry.value).toBeGreaterThanOrEqual(0);
        expect(entry.fdcId).toBe(food.fdcId);
        if (entry.closest) {
          expect(food.closest).toContain('SR Legacy');
          expect(food.closest).toContain('April 2018');
          expect(food.closest).toContain(`FDC ${food.fdcId}`);
        }
      });
      if (food.closest !== null) {
        expect(food.measures).toEqual([]);
      }
      food.measures.forEach((measure) => {
        expect(measure.grams).toBeGreaterThan(0);
        expect(measure.label).not.toMatch(bannedMeasure);
      });
      const row = batch.find((item) => item.sourceId === food.sourceId);
      expect(row?.nutrients.calories).toBe(food.values.calories?.value);
      expect(row?.nutrients.fiber).toBe(food.values.fiber?.value);
    });
    plan.upserts.forEach((draft) => {
      const row = batch.find((item) => item.sourceId === draft.sourceIds[0]);
      expect(draft.snapshot.calories).toBe(row?.nutrients.calories);
      const flagged = draft.flags.includes('calorie-mismatch');
      const reported = plan.report.calorieMismatches.some((item) => item.key === draft.key);
      expect(flagged).toBe(reported);
    });
    expect(plan.report.unknownCategories).toEqual([]);
  });
});

describe('keto import (017, 015/FR-007)', () => {
  let database: Sequelize;

  const working = async (sourceId: string, nutrient: string): Promise<number | null> => {
    const [rows] = await database.query(
      `SELECT n.working FROM food_nutrients n
       JOIN food_source_ids s ON s.food_id = n.food_id
       WHERE s.source_id = :sourceId AND n.nutrient = :nutrient`,
      { replacements: { sourceId, nutrient } },
    ) as [{ working: string | null }[], unknown];
    const found = rows[0];
    if (found === undefined || found.working === null) return null;
    return Number(found.working);
  };

  const importBatch = async (): Promise<void> => {
    const imports = new PostgresFoodImportStore(database);
    await imports.apply(FoodImporter.plan(
      batch,
      await imports.existingFoods(),
      await imports.publishedValues(),
    ));
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await importBatch();
  }, 120_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-009.1: a later import keeps the published value and a confirmed one', async () => {
    const lemon = provenance.foods.find((food) => food.namePt === 'Limão');
    const lard = provenance.foods.find((food) => food.namePt === 'Banha');
    const bass = provenance.foods.find((food) => food.namePt === 'Robalo');
    if (lemon === undefined || lard === undefined || bass === undefined) {
      throw new Error('the batch is missing Limão, Banha, or Robalo');
    }
    expect(await working(lemon.sourceId, 'vitaminC')).toBe(publishedValue(lemon, 'vitaminC'));
    expect(await working(lemon.sourceId, 'fiber')).toBe(publishedValue(lemon, 'fiber'));
    expect(await working(lard.sourceId, 'fiber')).toBe(0);
    expect(await working(bass.sourceId, 'protein')).toBe(publishedValue(bass, 'protein'));
    await database.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT food_id, 'fiber' FROM food_source_ids WHERE source_id = :sourceId`,
      { replacements: { sourceId: lemon.sourceId } },
    );
    await database.query(
      `UPDATE food_nutrients SET working = 9 WHERE nutrient = 'fiber'
       AND food_id = (SELECT food_id FROM food_source_ids WHERE source_id = :sourceId)`,
      { replacements: { sourceId: lemon.sourceId } },
    );
    await importBatch();
    expect(await working(lemon.sourceId, 'fiber')).toBe(9);
    expect(await working(lemon.sourceId, 'vitaminC')).toBe(publishedValue(lemon, 'vitaminC'));
    expect(await working(lard.sourceId, 'calories')).toBe(publishedValue(lard, 'calories'));
  });

  it('NFR-002: removing the batch leaves the 015 published rows in place', async () => {
    const lettuce = catalog.find((food) => food.namePt === 'Alface');
    if (lettuce === undefined) throw new Error('Alface is not in the catalog');
    const migration = load(
      '../migrations/20261221120000-keto-foods.cjs',
    ) as {
      up(input: { context: QueryInterface }): Promise<void>;
      down(input: { context: QueryInterface }): Promise<void>;
    };
    const context = database.getQueryInterface();
    const published = async (sourceId: string): Promise<number> => {
      const [rows] = await database.query(
        'SELECT count(*) AS n FROM published_nutrients WHERE source_id = :sourceId',
        { replacements: { sourceId } },
      ) as [{ n: string }[], unknown];
      return Number(rows[0]?.n ?? 0);
    };
    expect(await published(lettuce.sourceId)).toBeGreaterThan(0);
    const lemon = provenance.foods.find((food) => food.namePt === 'Limão');
    if (lemon === undefined) throw new Error('Limão is not in the batch');
    expect(await published(lemon.sourceId)).toBeGreaterThan(0);
    await migration.down({ context });
    expect(await published(lettuce.sourceId)).toBeGreaterThan(0);
    expect(await published(lemon.sourceId)).toBe(0);
    await migration.up({ context });
    expect(await published(lemon.sourceId)).toBeGreaterThan(0);
    expect(await working(lemon.sourceId, 'vitaminC')).toBe(publishedValue(lemon, 'vitaminC'));
  });
});
