import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import TrainerDemo, { demoPlans, missedWeek, planWeeks } from './trainer-demo.ts';

// 016/FR-019: the trainer demo writes one plan and its calendar weeks, once per account.

const group = '11111111-1111-4111-8111-111111111111';
const account = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const missing = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
// A Wednesday, so the current week has started and is left empty.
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
      expect(rows).toHaveLength(planWeeks - 1);
      rows.forEach((row) => expect(row.sessions).toBe(demoPlans[3]!.daysPerWeek));
      // Twelve weeks before this one start on 2026-09-21; the seventh, 2026-11-02, is missed.
      expect(rows[0]!.week).toBe('2026-09-21');
      expect(rows.at(-1)!.week).toBe('2026-12-07');
      expect(missedWeek).toBe(6);
      expect(rows.map((row) => row.week)).not.toContain('2026-11-02');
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
