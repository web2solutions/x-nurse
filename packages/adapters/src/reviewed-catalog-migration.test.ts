import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const migration = createRequire(import.meta.url)(
  '../migrations/20270104100000-reviewed-catalog-recipes.cjs',
) as Migration;

const id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('reviewed catalog recipes migration (029/T-021)', () => {
  let database: Sequelize;

  const columns = async (): Promise<string[]> => {
    const [rows] = await database.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'catalog_recipes'
         AND column_name IN ('retired', 'reviewed_by', 'reviewed_on')
       ORDER BY column_name`,
    );
    return (rows as { column_name: string }[]).map((row) => row.column_name);
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('keeps the recipes written before it, listed and without a reviewer, and undoes itself', async () => {
    const context = database.getQueryInterface();
    await migration.down({ context });
    expect(await columns()).toEqual([]);
    await database.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES ('${id}', 'antiga', 'Antiga', 'meal', 1, '["Grelhe."]')`,
    );
    await migration.up({ context });
    expect(await columns()).toEqual(['retired', 'reviewed_by', 'reviewed_on']);
    const [rows] = await database.query(
      'SELECT retired, reviewed_by, reviewed_on, steps::text FROM catalog_recipes',
    );
    expect(rows).toEqual([{
      retired: false, reviewed_by: null, reviewed_on: null, steps: '["Grelhe."]',
    }]);
    await migration.down({ context });
    expect(await columns()).toEqual([]);
  });

  it('refuses a reviewer without a day, and a day without a reviewer', async () => {
    const write = (by: string, on: string): Promise<unknown> => database.query(
      `INSERT INTO catalog_recipes
         (id, slug, name, occasion, yield_portions, steps, reviewed_by, reviewed_on)
       VALUES ('${id}', 'nova', 'Nova', 'meal', 1, '[]', ${by}, ${on})`,
    );
    await expect(write("'Maria Souza'", 'NULL')).rejects.toThrow();
    await expect(write('NULL', "'2026-12-24'")).rejects.toThrow();
    await expect(write("' '", "'2026-12-24'")).rejects.toThrow();
    await write("'Maria Souza'", "'2026-12-24'");
  });
});
