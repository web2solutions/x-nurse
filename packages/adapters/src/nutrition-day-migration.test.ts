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

const load = createRequire(import.meta.url);

const migration = load('../migrations/20261217100000-nutrition-day.cjs') as Migration;

/** Their tables point at the ones of this migration, so they are undone first, as in a rollback. */
const laterMigrations = [
  load('../migrations/20261218100000-nutrition-foods.cjs') as Migration,
  load('../migrations/20261218120000-nutrition-plan.cjs') as Migration,
  load('../migrations/20261223100000-diet-recipes.cjs') as Migration,
  load('../migrations/20270105100000-planned-dishes.cjs') as Migration,
  load('../migrations/20270106100000-recipe-review.cjs') as Migration,
  load('../migrations/20270106110000-catalog-dish-foods.cjs') as Migration,
  load('../migrations/20270107100000-home-foods.cjs') as Migration,
  load('../migrations/20270107110000-diet-window-start.cjs') as Migration,
];

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const foodId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const entryId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const ownId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const mealId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

describe('nutrition day migration (014/FR-001, FR-004, FR-015)', () => {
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

  it('names the entries written before it, and undoes itself', async () => {
    const context = database.getQueryInterface();
    await as(memberA, `INSERT INTO own_foods (id, account_id, name, portion_grams, per_100)
      VALUES ('${ownId}', '${memberA}', 'Barra', 40, '{}')`);
    await as(memberA, `INSERT INTO diary_entries (id, account_id, local_day, own_food_id, food_name, grams, nutrients)
      VALUES ('${mealId}', '${memberA}', '2026-12-07', '${ownId}', 'Barra', 40, '{}')`);
    await laterMigrations.reduceRight(async (previous, later) => {
      await previous;
      await later.down({ context });
    }, Promise.resolve());
    await migration.down({ context });
    // The older shape cannot hold an own food, so only catalog entries stay.
    expect(await as(memberA, 'SELECT id FROM diary_entries')).toEqual([]);
    await as(memberA, `INSERT INTO diary_entries (id, account_id, local_day, food_id, grams, nutrients)
      VALUES ('${entryId}', '${memberA}', '2026-12-07', '${foodId}', 150, '{"calories": 195}')`);
    await migration.up({ context });
    expect(await as(memberA, 'SELECT food_name, meal_slot, eaten_at FROM diary_entries')).toEqual([
      { food_name: 'Arroz', meal_slot: null, eaten_at: null },
    ]);
    // The policy is forced again after the backfill.
    const [forced] = await database.query("SELECT relforcerowsecurity AS forced FROM pg_class WHERE relname = 'diary_entries'");
    expect(forced).toEqual([{ forced: true }]);
  });

  it('keeps every new table private to the account and shut to the operator', async () => {
    const inserts: Record<string, string> = {
      own_foods: `(id, account_id, name, portion_grams, per_100)
        VALUES ('${ownId}', '${memberA}', 'Barra', 40, '{}')`,
      recorded_targets: `VALUES ('${memberA}', '2026-12-07', 2000, 150, 220, 60)`,
      favorite_foods: `(account_id, food_id) VALUES ('${memberA}', '${foodId}')`,
      saved_meals: `(id, account_id, name) VALUES ('${mealId}', '${memberA}', 'Almoço')`,
      saved_meal_items: `(saved_meal_id, position, account_id, food_id, food_name, grams)
        VALUES ('${mealId}', 0, '${memberA}', '${foodId}', 'Arroz', 100)`,
      water_entries: `(id, account_id, local_day, millilitres)
        VALUES ('${entryId}', '${memberA}', '2026-12-07', 250)`,
      nutrition_goals: `VALUES ('${memberA}', 2500)`,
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

  it('refuses a meal outside the six and an entry with two foods', async () => {
    await as(memberA, `INSERT INTO own_foods (id, account_id, name, portion_grams, per_100)
      VALUES ('${ownId}', '${memberA}', 'Barra', 40, '{}')`);
    const entry = (columns: string, values: string) => as(memberA, `INSERT INTO diary_entries
      (id, account_id, local_day, grams, nutrients, ${columns})
      VALUES ('${entryId}', '${memberA}', '2026-12-07', 10, '{}', ${values})`);
    await expect(entry('meal_slot', "'brunch'")).rejects.toThrow(/meal_slot/u);
    await expect(entry('food_id, own_food_id', `'${foodId}', '${ownId}'`)).rejects.toThrow(/one_food/u);
  });
});
