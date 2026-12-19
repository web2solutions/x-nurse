import {
  migrateUp, migrationsDirectory, PostgresFoodStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import SeedCli from './seed-cli.ts';

// 019/T-003, T-004, AC-001.1, AC-002.1, AC-006.1: a production seed of the committed
// catalog lists public foods by catalog id, including Truta and Limão, and writes no
// test account and no demo health row.

describe('hosted catalog public list (019)', () => {
  it('019/AC-001.1 019/AC-002.1 019/AC-006.1 lists committed foods by id and writes catalog only', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const cli = new SeedCli(() => database, async () => {});
      const result = await cli.run({
        DATABASE_URL: 'postgres://unused',
        APP_ENV: 'production',
      });
      expect(result.code, result.out).toBe(0);
      const report = JSON.parse(result.out) as {
        demo: { skipped: string | null; accounts: number };
        modules: { skipped?: string | null };
      };
      expect(report.demo).toMatchObject({ skipped: 'production', accounts: 0 });

      const [accounts] = await database.query(
        "SELECT count(*)::int AS n FROM accounts WHERE email LIKE '%@x-nurse.test'",
      ) as [{ n: number }[], unknown];
      expect(accounts[0]?.n).toBe(0);
      const [operators] = await database.query(
        "SELECT count(*)::int AS n FROM operators WHERE email LIKE '%@x-nurse.test'",
      ) as [{ n: number }[], unknown];
      expect(operators[0]?.n).toBe(0);
      const [diary] = await database.query(
        'SELECT count(*)::int AS n FROM diary_entries',
      ) as [{ n: number }[], unknown];
      expect(diary[0]?.n).toBe(0);

      const listed = await new PostgresFoodStore(database).listPublic();
      const lemon = listed.find((food) => food.namePt === 'Limão');
      const trout = listed.find((food) => food.namePt === 'Truta');
      expect(lemon?.id).toBeTruthy();
      expect(trout?.id).toBeTruthy();
      expect(lemon?.id).not.toBe(trout?.id);

      const [counts] = await database.query(
        `SELECT count(*)::int AS rows,
                count(DISTINCT name_pt)::int AS names
         FROM foods WHERE retired = false`,
      ) as [{ rows: number; names: number }[], unknown];
      const foodCounts = counts[0];
      expect(foodCounts).toBeDefined();
      expect(foodCounts?.rows).toBe(listed.length);
      expect(listed.length).toBeGreaterThan(foodCounts?.names ?? 0);
      expect(listed.length).not.toBe(448);
    } finally {
      await database.close();
    }
  }, 300_000);
});
