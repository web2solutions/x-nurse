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

const load = createRequire(import.meta.url);
const migration = load('../migrations/20261221100000-personal-trainer.cjs') as Migration;
const { exercises } = load('../data/exercises.json') as { exercises: { slug: string }[] };

describe('personal trainer migration (016/FR-001, FR-008)', () => {
  let database: Sequelize;

  const count = async (sql: string): Promise<number> => {
    const [rows] = await database.query(sql) as [{ n: string }[], unknown];
    return Number(rows[0]?.n ?? 0);
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
  }, 120_000);

  afterEach(async () => {
    await database.close();
  });

  it('loads every catalog exercise with its text and drawing', async () => {
    expect(await count('SELECT count(*) AS n FROM library_exercises WHERE slug IS NOT NULL'))
      .toBe(exercises.length);
    const [rows] = await database.query(
      `SELECT name, primary_muscle, array_to_string(secondary_muscles, ',') AS secondary_muscles, equipment,
         movement, cardinality(steps) AS steps
       FROM library_exercises WHERE slug = 'supino-reto'`,
    ) as [{
      name: string; primary_muscle: string; secondary_muscles: string; equipment: string;
      movement: string; steps: number;
    }[], unknown];
    expect({ ...rows[0], steps: Number(rows[0]?.steps) }).toEqual({
      name: 'Supino reto',
      primary_muscle: 'chest',
      secondary_muscles: 'arms,shoulders',
      equipment: 'barbell',
      movement: 'bench-press',
      steps: 3,
    });
  });

  it('completes a row that existed, keeps its id, and undo puts its values back', async () => {
    await migration.down({ context: database.getQueryInterface() });
    await database.query(
      `INSERT INTO library_exercises (id, name, normalized_name, primary_muscle, equipment)
       VALUES ('00000000-0000-4000-8000-000000000016', 'Agachamento', 'agachamento', NULL, 'rack')`,
    );
    await migration.up({ context: database.getQueryInterface() });
    const [after] = await database.query(
      `SELECT id, slug, primary_muscle, equipment FROM library_exercises
       WHERE normalized_name = 'agachamento'`,
    ) as [{ id: string; slug: string; primary_muscle: string; equipment: string }[], unknown];
    expect(after).toEqual([{
      id: '00000000-0000-4000-8000-000000000016',
      slug: 'agachamento',
      primary_muscle: 'legs',
      equipment: 'barbell',
    }]);

    await migration.down({ context: database.getQueryInterface() });
    const [before] = await database.query(
      "SELECT primary_muscle, equipment FROM library_exercises WHERE normalized_name = 'agachamento'",
    ) as [{ primary_muscle: string | null; equipment: string }[], unknown];
    expect(before).toEqual([{ primary_muscle: null, equipment: 'rack' }]);
    expect(await count('SELECT count(*) AS n FROM library_exercises')).toBe(1);
  });

  it('keeps a catalog row that an operator gave a video when undone', async () => {
    await database.query(
      `INSERT INTO exercise_videos (exercise_id, content_type, byte_length, sha256, body)
       SELECT id, 'video/mp4', 1, repeat('a', 64), '\\x00' FROM library_exercises WHERE slug = 'prancha'`,
    );
    await migration.down({ context: database.getQueryInterface() });
    expect(await count("SELECT count(*) AS n FROM library_exercises WHERE name = 'Prancha'")).toBe(1);
    expect(await count('SELECT count(*) AS n FROM library_exercises')).toBe(1);
  });

  it('allows one open activation per member, checks weekdays, and refuses a half-filled plan', async () => {
    const accountId = '00000000-0000-4000-8000-0000000000a1';
    await database.query(
      `INSERT INTO groups (id, group_id) VALUES (:accountId, :accountId);
       INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:accountId, :accountId, 'plan@example.test', 'UTC')`,
      { replacements: { accountId } },
    );
    const plan = (id: string) => database.query(
      `INSERT INTO routines (id, account_id, title, goal, days_per_week, session_minutes,
         equipment_set, level, origin)
       VALUES (:id, :accountId, 'Plano', 'strength', 3, 60, 'gym', 'beginner', 'wizard')`,
      { replacements: { id, accountId } },
    );
    const activation = (id: string, routineId: string, ended: string) => database.query(
      `INSERT INTO routine_activations (id, account_id, routine_id, started_at, ended_at)
       VALUES (:id, :accountId, :routineId, now() - interval '1 day', ${ended})`,
      { replacements: { id, accountId, routineId } },
    );
    await plan('00000000-0000-4000-8000-0000000000b1');
    await plan('00000000-0000-4000-8000-0000000000b2');
    await activation('00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000b1', 'now()');
    await activation('00000000-0000-4000-8000-0000000000c2', '00000000-0000-4000-8000-0000000000b2', 'NULL');
    let duplicate = false;
    await activation('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-0000000000b1', 'NULL')
      .catch(() => { duplicate = true; });
    expect(duplicate).toBe(true);
    const refused = async (sql: string) => {
      let failed = false;
      await database.query(sql, { replacements: { accountId } }).catch(() => { failed = true; });
      return failed;
    };
    expect(await refused(`UPDATE routines SET weekdays = '{8}'
      WHERE id = '00000000-0000-4000-8000-0000000000b1'`)).toBe(true);
    expect(await refused(`UPDATE routines SET weekdays = '{}'
      WHERE id = '00000000-0000-4000-8000-0000000000b1'`)).toBe(true);
    expect(await refused(`UPDATE routines SET weekdays = '{1,3,5}'
      WHERE id = '00000000-0000-4000-8000-0000000000b1'`)).toBe(false);
    expect(await refused(`UPDATE routines SET origin = 'shop'
      WHERE id = '00000000-0000-4000-8000-0000000000b1'`)).toBe(true);
    expect(await refused(`INSERT INTO routines (id, account_id, title, goal)
       VALUES ('00000000-0000-4000-8000-0000000000b4', :accountId, 'Meio', 'strength')`)).toBe(true);
  });

  it('makes the newest routine of a member who had routines the active plan (FR-020)', async () => {
    await migration.down({ context: database.getQueryInterface() });
    const accountId = '00000000-0000-4000-8000-0000000000a2';
    await database.query(
      `INSERT INTO groups (id, group_id) VALUES (:accountId, :accountId);
       INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:accountId, :accountId, 'old@example.test', 'UTC');
       INSERT INTO routines (id, account_id, title, created_at) VALUES
         ('00000000-0000-4000-8000-0000000000d1', :accountId, 'Antiga', '2026-11-01T10:00:00Z'),
         ('00000000-0000-4000-8000-0000000000d2', :accountId, 'Nova', '2026-12-01T10:00:00Z')`,
      { replacements: { accountId } },
    );
    await migration.up({ context: database.getQueryInterface() });
    const [rows] = await database.query(
      `SELECT routine_id, started_at, ended_at FROM routine_activations
       WHERE account_id = :accountId`,
      { replacements: { accountId } },
    ) as [{ routine_id: string; started_at: Date; ended_at: Date | null }[], unknown];
    expect(rows.map((row) => ({
      routine: row.routine_id,
      started: new Date(row.started_at).toISOString(),
      ended: row.ended_at,
    }))).toEqual([{
      routine: '00000000-0000-4000-8000-0000000000d2',
      started: '2026-12-01T10:00:00.000Z',
      ended: null,
    }]);
  });
});
