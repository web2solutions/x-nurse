import {
  migrateUp, migrationsDirectory, PostgresFoodStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { LeftoverPharmacopoeiaFood } from '@x-nurse/domain';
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
      expect(report.modules.skipped).toBe('production');

      const [accounts] = await database.query(
        "SELECT count(*)::int AS n FROM accounts WHERE email LIKE '%@x-nurse.test'",
      ) as [{ n: number }[], unknown];
      expect(accounts[0]?.n).toBe(0);
      const [operators] = await database.query(
        "SELECT count(*)::int AS n FROM operators WHERE email LIKE '%@x-nurse.test'",
      ) as [{ n: number }[], unknown];
      expect(operators[0]?.n).toBe(0);
      // 006/FR-023 demo health rows stay out of a production refresh (019/AC-002.1).
      const [health] = await database.query(
        `SELECT
           (SELECT count(*)::int FROM diary_entries) AS diary,
           (SELECT count(*)::int FROM nutrition_settings) AS settings,
           (SELECT count(*)::int FROM nutrition_assessments) AS assessments,
           (SELECT count(*)::int FROM measurements) AS measurements,
           (SELECT count(*)::int FROM weight_records) AS weights,
           (SELECT count(*)::int FROM training_sessions) AS sessions,
           (SELECT count(*)::int FROM training_sets) AS sets,
           (SELECT count(*)::int FROM routines) AS routines,
           (SELECT count(*)::int FROM inventory_items) AS items,
           (SELECT count(*)::int FROM protocols) AS protocols,
           (SELECT count(*)::int FROM scheduled_doses) AS doses,
           (SELECT count(*)::int FROM own_foods) AS own_foods,
           (SELECT count(*)::int FROM saved_meals) AS saved_meals,
           (SELECT count(*)::int FROM avoided_foods) AS avoided,
           (SELECT count(*)::int FROM member_measures) AS measures,
           (SELECT count(*)::int FROM day_check_ins) AS checkins,
           (SELECT count(*)::int FROM plan_items) AS plan_items,
           (SELECT count(*)::int FROM recorded_targets) AS targets,
           (SELECT count(*)::int FROM water_entries) AS water`,
      ) as [Record<string, number>[], unknown];
      expect(health[0]).toEqual({
        diary: 0,
        settings: 0,
        assessments: 0,
        measurements: 0,
        weights: 0,
        sessions: 0,
        sets: 0,
        routines: 0,
        items: 0,
        protocols: 0,
        doses: 0,
        own_foods: 0,
        saved_meals: 0,
        avoided: 0,
        measures: 0,
        checkins: 0,
        plan_items: 0,
        targets: 0,
        water: 0,
      });

      const leftoverId = '40000000-0000-4000-8000-0000000000c1';
      await database.query(
        `INSERT INTO foods
           (id, name_pt, name_en, category, retired, flags, serving_unit, serving_size_grams,
            serving_marked_default, snapshot_serving_unit, snapshot_serving_size_grams)
         VALUES
           (:id, 'Leftover dual-import', 'Leftover dual-import', 'Suplementos', false, '{}',
            'g', 100, false, 'g', 100)`,
        { replacements: { id: leftoverId } },
      );
      await database.query(
        'INSERT INTO food_source_ids (source_id, food_id) VALUES (:sourceId, :foodId)',
        { replacements: { sourceId: 'api-i-hosted-list-leftover', foodId: leftoverId } },
      );

      const listed = await new PostgresFoodStore(database).listPublic();
      const lemon = listed.find((food) => food.namePt === 'Limão');
      const trout = listed.find((food) => food.namePt === 'Truta');
      expect(lemon?.id).toBeTruthy();
      expect(trout?.id).toBeTruthy();
      expect(lemon?.id).not.toBe(trout?.id);
      expect(listed.map((food) => food.id)).not.toContain(leftoverId);

      const [counts] = await database.query(
        `SELECT count(*)::int AS rows,
                count(DISTINCT name_pt)::int AS names
         FROM foods
         WHERE retired = false
           AND NOT EXISTS (
             SELECT 1 FROM food_source_ids leftover
             WHERE leftover.food_id = foods.id
               AND starts_with(leftover.source_id, :leftoverPrefix)
           )`,
        { replacements: { leftoverPrefix: LeftoverPharmacopoeiaFood.sourceIdPrefix } },
      ) as [{ rows: number; names: number }[], unknown];
      const foodCounts = counts[0];
      expect(foodCounts).toBeDefined();
      expect(foodCounts?.rows).toBe(listed.length);
      expect(listed.length).toBeGreaterThan(foodCounts?.names ?? 0);
      expect(listed.length).not.toBe(448);
      const [leftoverRows] = await database.query(
        'SELECT count(*)::int AS n FROM foods WHERE id = :id AND retired = false',
        { replacements: { id: leftoverId } },
      ) as [{ n: number }[], unknown];
      expect(leftoverRows[0]?.n).toBe(1);
    } finally {
      await database.close();
    }
  }, 300_000);
});
