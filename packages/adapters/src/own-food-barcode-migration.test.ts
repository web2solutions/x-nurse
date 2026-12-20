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
  '../migrations/20261223100000-own-food-barcode.cjs',
) as Migration;

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const code = '7891000315507';

describe('own food barcode migration (021/FR-003, NFR-001)', () => {
  let database: Sequelize;

  const as = (account: string, sql: string): Promise<unknown[]> => (
    withAccount(database, account, async (transaction) => {
      const [rows] = await database.query(sql, { transaction });
      return rows as unknown[];
    })
  );

  const insert = (account: string, id: string, barcode: string) => as(
    account,
    `INSERT INTO own_foods (id, account_id, name, portion_grams, per_100, barcode)
     VALUES ('${id}', '${account}', 'Iogurte', 170, '{}', '${barcode}')`,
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
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('keeps a code once per account and private to it', async () => {
    await insert(memberA, '00000000-0000-4000-8000-000000000001', code);
    await expect(insert(memberA, '00000000-0000-4000-8000-000000000002', code)).rejects.toThrow();
    await insert(memberB, '00000000-0000-4000-8000-000000000003', code);
    expect(await as(memberA, 'SELECT id FROM own_foods')).toHaveLength(1);
    await expect(insert(memberB, '00000000-0000-4000-8000-000000000004', '789')).rejects.toThrow();
  });

  it('gives an older food the moment it was created, and undoes itself', async () => {
    const context = database.getQueryInterface();
    await migration.down({ context });
    await as(
      memberA,
      `INSERT INTO own_foods (id, account_id, name, portion_grams, per_100, created_at)
       VALUES ('00000000-0000-4000-8000-000000000005', '${memberA}', 'Barra', 40, '{}', '2026-01-02T03:04:05Z')`,
    );
    await migration.up({ context });
    expect(await as(
      memberA,
      'SELECT barcode, label_saved_at = created_at AS same FROM own_foods',
    )).toEqual([{ barcode: null, same: true }]);
  });
});
