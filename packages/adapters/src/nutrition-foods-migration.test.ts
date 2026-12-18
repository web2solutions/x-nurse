import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import { migrateUp, migrationsDirectory } from './migrate';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const migration = createRequire(import.meta.url)(
  '../migrations/20261218100000-nutrition-foods.cjs',
) as Migration;

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foodId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const measureId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('nutrition foods migration (014/FR-045 to FR-048)', () => {
  let database: Sequelize;

  const as = (account: string, sql: string): Promise<unknown[]> => (
    withAccount(database, account, async (transaction) => {
      const [rows] = await database.query(sql, { transaction });
      return rows as unknown[];
    })
  );

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`INSERT INTO groups (id, group_id) VALUES ('${group}', '${group}')`);
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
         ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
    );
    await database.query(`INSERT INTO foods (id, name_pt, category) VALUES ('${foodId}', 'Arroz', 'Grãos')`);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('keeps every new table private to the account and shut to the operator', async () => {
    const inserts: Record<string, string> = {
      avoided_foods: `(account_id, food_id) VALUES ('${memberA}', '${foodId}')`,
      member_measures: `(id, account_id, food_id, label, grams)
        VALUES ('${measureId}', '${memberA}', '${foodId}', 'pote', 180)`,
    };
    await Object.entries(inserts).reduce(async (previous, [table, values]) => {
      await previous;
      await expect(as(memberB, `INSERT INTO ${table} ${values}`)).rejects.toThrow(/row-level security/u);
      await as(memberA, `INSERT INTO ${table} ${values}`);
      expect(await as(memberA, `SELECT account_id FROM ${table}`)).toHaveLength(1);
      expect(await as(memberB, `SELECT account_id FROM ${table}`)).toEqual([]);
      await expect(database.transaction(async (transaction) => {
        await database.query('SET LOCAL ROLE app_operator', { transaction });
        await database.query(`SELECT account_id FROM ${table}`, { transaction });
      })).rejects.toThrow(/permission denied/u);
    }, Promise.resolve());
  });

  it('publishes measures of known foods, each with its source and page, read-only', async () => {
    // The IBGE rows of this migration; spec 015 adds USDA rows with no page.
    const rows = await as(memberA, 'SELECT source_id, grams, source, page FROM published_measures WHERE page IS NOT NULL') as {
      source_id: string; grams: string; source: string; page: number;
    }[];
    const snapshot = JSON.parse(readFileSync(
      new URL('../../../tools/seed/data/foods.json', import.meta.url),
      'utf8',
    )) as { sourceId: string }[];
    const known = new Set(snapshot.map(({ sourceId }) => sourceId));
    expect(rows.length).toBeGreaterThan(80);
    rows.forEach((row) => {
      expect(known.has(row.source_id)).toBe(true);
      expect(Number(row.grams)).toBeGreaterThan(0);
      expect(row.source).toContain('IBGE');
      expect(row.page).toBeGreaterThan(0);
    });
    await expect(as(memberA, 'DELETE FROM published_measures')).rejects.toThrow(/permission denied/u);
  });

  it('undoes and applies itself again', async () => {
    const context = database.getQueryInterface();
    await migration.down({ context });
    await expect(as(memberA, 'SELECT 1 FROM member_measures')).rejects.toThrow(/does not exist/u);
    await migration.up({ context });
    expect(await as(memberA, 'SELECT 1 FROM member_measures')).toEqual([]);
  });
});
