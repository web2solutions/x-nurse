import { createRequire } from 'node:module';
import { describe, expect, it } from 'bun:test';
import type { QueryInterface } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import { migrateUp, migrationsDirectory } from './migrate';

type Migration = Record<'up' | 'down', (input: { context: QueryInterface }) => Promise<void>>;

const migration = createRequire(import.meta.url)(
  '../migrations/20261217110000-nutrition-evolution.cjs',
) as Migration;

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('nutrition evolution migration (014/FR-026, NFR-001)', () => {
  it('keeps the marks of each account apart, and undoes itself', async () => {
    const database = await dryRunDatabase();
    try {
      await migrateUp(database, migrationsDirectory);
      await database.query(`INSERT INTO groups (id, group_id) VALUES ('${group}', '${group}')`);
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
           ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
           ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
      );
      const as = (account: string, sql: string): Promise<unknown[]> => (
        withAccount(database, account, async (transaction) => {
          const [rows] = await database.query(sql, { transaction });
          return rows as unknown[];
        })
      );
      const insert = (owner: string) => `INSERT INTO timeline_marks
        (id, account_id, local_day, text_sealed)
        VALUES (gen_random_uuid(), '${owner}', '2026-12-17', 'sealed')`;
      await as(memberA, insert(memberA));
      await expect(as(memberB, insert(memberA))).rejects.toThrow();
      expect(await as(memberB, 'SELECT id FROM timeline_marks')).toEqual([]);
      expect(await as(memberA, 'SELECT id FROM timeline_marks')).toHaveLength(1);
      await expect(as(memberA, `INSERT INTO nutrition_goals (account_id, weight_kg)
        VALUES ('${memberA}', 80)`)).rejects.toThrow();

      const context = database.getQueryInterface();
      await migration.down({ context });
      await expect(database.query('SELECT 1 FROM timeline_marks')).rejects.toThrow();
      await migration.up({ context });
      expect(await as(memberA, 'SELECT id FROM timeline_marks')).toEqual([]);
    } finally {
      await database.close();
    }
  }, 60_000);
});
