import { migrateUp, migrationsDirectory, PostgresRoutineStore } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import { TrainingWeek } from '@x-nurse/domain';
import TrainerDemo, {
  demoPlans, missedWeek, planWeeks, switchWeek,
} from './trainer-demo.ts';

// 016/FR-019, FR-020: the trainer demo writes an earlier plan, the active plan, and their
// calendar weeks on the plans' weekdays, once per account.

const group = '11111111-1111-4111-8111-111111111111';
const account = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const missing = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
// A Wednesday, so this week holds Monday's session and nothing after it.
const now = Date.parse('2026-12-16T15:00:00Z');

async function database() {
  const db = await dryRunDatabase();
  await migrateUp(db, migrationsDirectory);
  await db.query('INSERT INTO groups (id, group_id) VALUES (:group, :group)', { replacements: { group } });
  await db.query(
    `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
     VALUES (:account, :group, 'a@example.com', 'America/Sao_Paulo', now())`,
    { replacements: { account, group } },
  );
  return db;
}

let ids = 0;
const counter = {
  next: () => {
    ids += 1;
    return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`;
  },
};

describe('trainer demo (016/FR-019)', () => {
  it('writes the plan and the trained weeks once, leaving the missed week empty', async () => {
    const db = await database();
    try {
      const demo = new TrainerDemo(counter, () => now);
      await expect(demo.apply(db, account, 3)).resolves.toBe(true);
      const [weeks] = await db.query(
        `SELECT date_trunc('week', local_day)::date::text AS week, count(*)::int AS sessions
         FROM training_sessions WHERE account_id = :account AND status = 'completed'
         GROUP BY 1 ORDER BY 1`,
        { replacements: { account } },
      );
      const rows = weeks as { week: string; sessions: number }[];
      expect(rows).toHaveLength(planWeeks);
      const loaded = demoPlans.filter((plan) => plan.equipment === 'gym' && plan.goal !== demoPlans[3]!.goal);
      const earlier = loaded[3 % loaded.length]!.daysPerWeek;
      const current = demoPlans[3]!.daysPerWeek;
      // Twelve weeks before this one start on 2026-09-21; the seventh, 2026-11-02, is missed.
      expect(rows[0]!.week).toBe('2026-09-21');
      expect(rows.at(-1)).toEqual({ week: '2026-12-14', sessions: 1 });
      expect(missedWeek).toBe(6);
      expect(switchWeek).toBe(6);
      expect(rows.map((row) => row.week)).not.toContain('2026-11-02');
      expect(rows.slice(0, switchWeek).every((row) => row.sessions === earlier)).toBe(true);
      expect(rows.slice(switchWeek, -1).every((row) => row.sessions === current)).toBe(true);
      // Sessions fall on the plans' weekdays only.
      const expected = [...new Set([
        ...TrainingWeek.defaultWeekdays(earlier), ...TrainingWeek.defaultWeekdays(current),
      ])].sort();
      const [days] = await db.query(
        `SELECT DISTINCT extract(isodow FROM local_day)::int AS weekday FROM training_sessions
         WHERE account_id = :account ORDER BY 1`,
        { replacements: { account } },
      );
      expect((days as { weekday: number }[]).map((row) => row.weekday)).toEqual(expected);
      const [stretches] = await db.query(
        `SELECT ended_at IS NULL AS open FROM routine_activations
         WHERE account_id = :account ORDER BY started_at`,
        { replacements: { account } },
      );
      expect(stretches).toEqual([{ open: false }, { open: true }]);
      await expect(demo.apply(db, account, 3)).resolves.toBe(false);
    } finally {
      await db.close();
    }
  }, 120_000);

  it('still writes the trainer plans when an own routine is already active (007/FR-002)', async () => {
    const db = await database();
    try {
      const ownId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      await new PostgresRoutineStore(db).replacePlan({
        id: ownId,
        memberId: account,
        title: 'Own routine',
        createdAt: new Date(now),
        origin: 'own',
        days: [{
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          label: 'A',
          lines: [{
            id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            exerciseName: 'Row',
            setCount: 3,
            repLow: 8,
            repHigh: 12,
            restSeconds: 90,
            targetLoadKg: null,
          }],
        }],
      }, new Date(now));
      const demo = new TrainerDemo(counter, () => now);
      await expect(demo.apply(db, account, 3)).resolves.toBe(true);
      const [counts] = await db.query(
        `SELECT
           (SELECT count(*)::int FROM routines WHERE account_id = :account) AS routines,
           (SELECT count(*)::int FROM routines WHERE account_id = :account AND origin = 'wizard')
             AS wizard,
           (SELECT routine_id FROM routine_activations
              WHERE account_id = :account AND ended_at IS NULL) AS active`,
        { replacements: { account } },
      );
      expect(counts).toMatchObject([{ routines: 3, wizard: 2 }]);
      expect((counts as { active: string }[])[0]?.active).not.toBe(ownId);
      await expect(demo.apply(db, account, 3)).resolves.toBe(false);
    } finally {
      await db.close();
    }
  }, 120_000);

  it('names a refused step', () => {
    expect(() => TrainerDemo.require('ok', 'step')).not.toThrow();
    expect(() => TrainerDemo.require('invalid', 'a plan set was refused'))
      .toThrow('seed: a plan set was refused (invalid).');
  });

  it('runs as a command against a database, and explains its usage', async () => {
    const write = process.stderr.write.bind(process.stderr);
    const lines: string[] = [];
    process.stderr.write = ((text: string) => {
      lines.push(text);
      return true;
    }) as typeof process.stderr.write;
    try {
      await expect(TrainerDemo.command(['bun', 'trainer-demo.ts'], {})).resolves.toBe(2);
    } finally {
      process.stderr.write = write;
    }
    expect(lines.join('')).toContain('usage:');

    const db = await database();
    const close = db.close.bind(db);
    let closed = false;
    const open = async () => Object.assign(db, {
      close: async () => {
        closed = true;
      },
    });
    await expect(TrainerDemo.command(
      ['bun', 'trainer-demo.ts', missing, '1'],
      { DATABASE_URL: 'postgres://local/test' },
      open,
    )).rejects.toThrow();
    expect(closed).toBe(true);
    await expect(TrainerDemo.command(
      ['bun', 'trainer-demo.ts', account],
      { DATABASE_URL: 'postgres://local/test' },
      open,
    )).resolves.toBe(0);
    await close();
  }, 120_000);
});
