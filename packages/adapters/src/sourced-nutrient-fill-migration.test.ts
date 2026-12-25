import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { FoodImporter, type SnapshotFoodRow } from '@x-nurse/domain';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const load = createRequire(import.meta.url);
const srFill = load('../migrations/20270103100000-sourced-nutrient-fill.cjs') as Migration;
const laterFill = load('../migrations/20270103110000-sourced-nutrient-fills.cjs') as Migration;
const laterFill2 = load('../migrations/20270103120000-sourced-nutrient-fills-2.cjs') as Migration;
const foods = JSON.parse(readFileSync(
  new URL('../../../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotFoodRow[];
const keto = JSON.parse(readFileSync(
  new URL('../../../tools/seed/data/keto-foods.json', import.meta.url),
  'utf8',
)) as SnapshotFoodRow[];

const flax = foods.find((food) => food.namePt === 'Semente de Linhaça');
const salami = keto.find((food) => food.namePt === 'Salame');
const lemon = keto.find((food) => food.namePt === 'Limão');
const lettuce = foods.find((food) => food.namePt === 'Alface');

const required = (food: SnapshotFoodRow | undefined, name: string): SnapshotFoodRow => {
  if (food === undefined) {
    throw new Error(`the catalog is missing ${name}`);
  }
  return food;
};

describe('sourced nutrient fill migrations (008/FR-019, 015/FR-007)', () => {
  let database: Sequelize;
  const flaxFood = required(flax, 'flax');
  const salamiFood = required(salami, 'salami');
  const lemonFood = required(lemon, 'lemon');
  const lettuceFood = required(lettuce, 'lettuce');

  const nutrient = async (
    sourceId: string,
    name: string,
  ): Promise<{ snapshot: number | null; working: number | null }> => {
    const [rows] = await database.query(
      `SELECT n.snapshot, n.working FROM food_nutrients n
       JOIN food_source_ids s ON s.food_id = n.food_id
       WHERE s.source_id = :sourceId AND n.nutrient = :nutrient`,
      { replacements: { sourceId, nutrient: name } },
    ) as [{ snapshot: string | null; working: string | null }[], unknown];
    const row = rows[0];
    return {
      snapshot: row?.snapshot === null || row?.snapshot === undefined ? null : Number(row.snapshot),
      working: row?.working === null || row?.working === undefined ? null : Number(row.working),
    };
  };

  const published = async (sourceId: string, name: string): Promise<number> => {
    const [rows] = await database.query(
      `SELECT count(*) AS n FROM published_nutrients
       WHERE source_id = :sourceId AND nutrient = :nutrient`,
      { replacements: { sourceId, nutrient: name } },
    ) as [{ n: string }[], unknown];
    return Number(rows[0]?.n ?? 0);
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const imports = new PostgresFoodImportStore(database);
    await imports.apply([...foods, ...keto], FoodImporter.plan);
  }, 120_000);

  afterEach(async () => {
    await database.close();
  });

  it('keeps the imported snapshot empty and writes the published working value', async () => {
    expect(flaxFood.nutrients.vitaminK).toBeNull();
    expect(salamiFood.nutrients.vitaminE).toBeNull();
    expect(await nutrient(flaxFood.sourceId, 'vitaminK')).toEqual({ snapshot: null, working: 4.3 });
    expect(await nutrient(salamiFood.sourceId, 'vitaminE')).toEqual({ snapshot: null, working: 0.22 });
    expect(await nutrient(salamiFood.sourceId, 'collagen')).toEqual({ snapshot: null, working: null });
    expect(lemonFood.nutrients.leucine).toBeNull();
    expect(await nutrient(lemonFood.sourceId, 'leucine')).toEqual({ snapshot: null, working: 0.0124 });
    expect((await nutrient(lettuceFood.sourceId, 'vitaminA')).working).toBe(370);
  });

  it('does not overwrite a working value whose snapshot is already present', async () => {
    await database.query(
      `UPDATE food_nutrients n SET snapshot = 9.9, working = 9.9
       FROM food_source_ids s
       WHERE s.food_id = n.food_id AND s.source_id = :sourceId AND n.nutrient = 'vitaminK'`,
      { replacements: { sourceId: flaxFood.sourceId } },
    );
    await srFill.up({ context: database.getQueryInterface() });
    expect(await nutrient(flaxFood.sourceId, 'vitaminK')).toEqual({ snapshot: 9.9, working: 9.9 });
  });

  it('refuses migrate unless SourcedNutrientFill.load accepts each fill file', () => {
    const validator = load('../../../tools/seed/src/sourced-nutrient-fill.ts') as {
      default: { load(payload: unknown): unknown[] };
    };
    const fillFiles = [
      '../data/sr-legacy-empty-fills.json',
      '../data/sourced-nutrient-fills.json',
      '../data/sourced-nutrient-fills-2.json',
    ];
    fillFiles.forEach((file) => {
      const payload: unknown = JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
      expect(validator.default.load(payload).length).toBeGreaterThan(0);
    });
    expect(() => validator.default.load({ fills: 'rejected' })).toThrow();
    expect(typeof srFill.up).toBe('function');
    expect(typeof laterFill.up).toBe('function');
    expect(typeof laterFill2.up).toBe('function');
  });

  it('undo restores the snapshot and leaves the earlier published corrections', async () => {
    const context = database.getQueryInterface();
    await laterFill2.down({ context });
    expect(await published(lemonFood.sourceId, 'leucine')).toBe(0);
    expect(await nutrient(lemonFood.sourceId, 'leucine')).toEqual({ snapshot: null, working: null });
    expect(await nutrient(salamiFood.sourceId, 'vitaminE')).toEqual({ snapshot: null, working: 0.22 });
    await laterFill2.up({ context });
    await laterFill.down({ context });
    expect(await published(salamiFood.sourceId, 'vitaminE')).toBe(0);
    expect(await nutrient(salamiFood.sourceId, 'vitaminE')).toEqual({ snapshot: null, working: null });
    expect(await nutrient(lemonFood.sourceId, 'leucine')).toEqual({ snapshot: null, working: 0.0124 });
    await laterFill2.down({ context });
    expect(await nutrient(lemonFood.sourceId, 'leucine')).toEqual({ snapshot: null, working: null });
    await laterFill2.up({ context });
    await laterFill.up({ context });
    await laterFill2.down({ context });
    expect((await nutrient(lettuceFood.sourceId, 'vitaminA')).working).toBe(370);
    expect(await nutrient(flaxFood.sourceId, 'vitaminK')).toEqual({ snapshot: null, working: 4.3 });

    await srFill.down({ context });
    expect(await published(flaxFood.sourceId, 'vitaminK')).toBe(0);
    expect(await nutrient(flaxFood.sourceId, 'vitaminK')).toEqual({ snapshot: null, working: null });
    expect((await nutrient(lettuceFood.sourceId, 'vitaminA')).working).toBe(370);

    await srFill.up({ context });
    await laterFill.up({ context });
    await laterFill2.up({ context });
    await new PostgresFoodImportStore(database).apply([...foods, ...keto], FoodImporter.plan);
    expect(await nutrient(flaxFood.sourceId, 'vitaminK')).toEqual({ snapshot: null, working: 4.3 });
    expect(await nutrient(salamiFood.sourceId, 'vitaminE')).toEqual({ snapshot: null, working: 0.22 });
    expect(await nutrient(lemonFood.sourceId, 'leucine')).toEqual({ snapshot: null, working: 0.0124 });
  });
});
