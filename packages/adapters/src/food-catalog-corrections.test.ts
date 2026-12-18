import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { FoodImporter, nutrientKeys, type SnapshotFoodRow } from '@x-nurse/domain';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodStore from './postgres-food-store';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

type CorrectionValue = { value: number; fdcId: number; description: string; closest: boolean };

type Corrections = {
  source: string;
  foods: {
    sourceId: string;
    namePt: string;
    fdcId: number;
    closest: string | null;
    values: Record<string, CorrectionValue>;
    measures: { label: string; grams: number; portion: string }[];
  }[];
};

const load = createRequire(import.meta.url);
const migration = load('../migrations/20261220100000-food-catalog-corrections.cjs') as Migration;
const corrections = load('../data/food-corrections.json') as Corrections;
const snapshot = JSON.parse(readFileSync(
  new URL('../../../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotFoodRow[];

const idOf = (namePt: string): string => {
  const row = snapshot.find((food) => food.namePt === namePt);
  if (row === undefined) {
    throw new Error(`${namePt} is not in the snapshot`);
  }
  return row.sourceId;
};

describe('food catalog corrections (015, XNU-187)', () => {
  let database: Sequelize;

  const working = async (namePt: string, nutrient: string): Promise<number | null> => {
    const [rows] = await database.query(
      `SELECT n.working FROM food_nutrients n JOIN food_source_ids s ON s.food_id = n.food_id
       WHERE s.source_id = :sourceId AND n.nutrient = :nutrient`,
      { replacements: { sourceId: idOf(namePt), nutrient } },
    ) as [{ working: string | null }[], unknown];
    return rows[0] === undefined || rows[0].working === null ? null : Number(rows[0].working);
  };

  const importSnapshot = async (): Promise<void> => {
    const imports = new PostgresFoodImportStore(database);
    await imports.apply(FoodImporter.plan(
      snapshot,
      await imports.existingFoods(),
      await imports.publishedValues(),
    ));
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await importSnapshot();
  }, 120_000);

  afterEach(async () => {
    await database.close();
  });

  it('T-001: every catalog food has a published row and fiber; every value is cited', () => {
    expect(corrections.source).toBe('USDA FoodData Central, SR Legacy, April 2018');
    expect(corrections.foods.map((food) => food.sourceId).sort())
      .toEqual(snapshot.map((food) => food.sourceId).sort());
    corrections.foods.forEach((food) => {
      expect(food.values.fiber).toBeDefined();
      Object.entries(food.values).forEach(([nutrient, entry]) => {
        expect((nutrientKeys as readonly string[]).includes(nutrient)).toBe(true);
        expect(entry.value).toBeGreaterThanOrEqual(0);
        expect(entry.fdcId).toBeGreaterThan(0);
        expect(entry.description.length).toBeGreaterThan(0);
      });
      // A closest row gives no measure: another food's portion would mislead (015, section 10).
      if (food.closest !== null) {
        expect(food.measures).toEqual([]);
      }
    });
  });

  it('AC-001.1, AC-002.1, AC-003.1, FR-004: a fresh import takes the published values', async () => {
    expect(await working('Alface', 'vitaminA')).toBe(370);
    expect(await working('Fígado de Frango', 'vitaminB9')).toBe(588);
    expect(await working('Fígado de Frango', 'copper')).toBe(0.492);
    expect(await working('Queijo coalho', 'calcium')).toBe(690);
    expect(await working('Queijo coalho', 'sodium')).toBe(704);
    expect(await working('Azeite de Oliva', 'calcium')).toBe(1);
    const [rows] = await database.query(
      "SELECT count(*) AS missing FROM food_source_ids s WHERE NOT EXISTS (SELECT 1 FROM food_nutrients n WHERE n.food_id = s.food_id AND n.nutrient = 'fiber' AND n.working IS NOT NULL)",
    ) as [{ missing: string }[], unknown];
    expect(Number(rows[0]!.missing)).toBe(0);
  });

  it('AC-006.1: the editor store names the table, the row, and the closest mark', async () => {
    const [food] = await new PostgresFoodStore(database).search('coalho');
    const sources = await new PostgresFoodStore(database).publishedSources(food!.id);
    expect(sources.find((entry) => entry.field === 'calcium')).toMatchObject({
      value: 690,
      source: 'USDA FoodData Central, SR Legacy, April 2018',
      reference: 'FDC 172224: Cheese, white, queso blanco',
      closest: true,
      note: 'no coalho row; white fresh cheese',
    });
  });

  it('FR-005: adds USDA household measures with their row, next to the IBGE ones', async () => {
    const [rows] = await database.query(
      `SELECT label, grams, page, reference FROM published_measures
       WHERE source_id = :sourceId ORDER BY grams`,
      { replacements: { sourceId: idOf('Ovo de Galinha') } },
    ) as [{ label: string; grams: string; page: number | null; reference: string }[], unknown];
    expect(rows.map((row) => [row.label, Number(row.grams)])).toContainEqual(['unidade grande', 50]);
    rows.forEach((row) => {
      expect(row.page).toBeNull();
      expect(row.reference).toMatch(/^FDC \d+: /u);
    });
    await expect(database.query(
      "INSERT INTO published_measures (source_id, label, grams, source) VALUES ('x', 'y', 1, 'z')",
    )).rejects.toThrow(/published_measures_cited/u);
  });

  it('AC-007.1: a later import keeps every corrected value and a confirmed one', async () => {
    await database.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT food_id, 'fiber' FROM food_source_ids WHERE source_id = :sourceId`,
      { replacements: { sourceId: idOf('Alface') } },
    );
    await database.query(
      `UPDATE food_nutrients SET working = 2 WHERE nutrient = 'fiber'
       AND food_id = (SELECT food_id FROM food_source_ids WHERE source_id = :sourceId)`,
      { replacements: { sourceId: idOf('Alface') } },
    );
    await importSnapshot();
    expect(await working('Alface', 'vitaminA')).toBe(370);
    expect(await working('Alface', 'fiber')).toBe(2);
    expect(await working('Queijo coalho', 'calcium')).toBe(690);
  });

  it('NFR-002: undo restores the snapshot numbers; applying again corrects foods already imported', async () => {
    const context = database.getQueryInterface();
    // A fiber value written by hand after the migration is not the published one.
    await database.query(
      `UPDATE food_nutrients SET working = 0.5 WHERE nutrient = 'fiber'
       AND food_id = (SELECT food_id FROM food_source_ids WHERE source_id = :sourceId)`,
      { replacements: { sourceId: idOf('Queijo coalho') } },
    );
    await migration.down({ context });
    expect(await working('Queijo coalho', 'fiber')).toBe(0.5);
    expect(await working('Alface', 'vitaminA')).toBe(7405);
    expect(await working('Queijo coalho', 'calcium')).toBe(0);
    expect(await working('Alface', 'fiber')).toBeNull();
    const [measures] = await database.query(
      'SELECT count(*) AS usda FROM published_measures WHERE page IS NULL',
    ) as [{ usda: string }[], unknown];
    expect(Number(measures[0]!.usda)).toBe(0);
    await migration.up({ context });
    expect(await working('Alface', 'vitaminA')).toBe(370);
    expect(await working('Queijo coalho', 'calcium')).toBe(690);
    expect(await working('Alface', 'fiber')).toBe(1.3);
  });
});
