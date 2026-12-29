import { randomUUID } from 'node:crypto';
import { OperationsDesk, type OperatorContext } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresOperationsStore from './postgres-operations-store';

const root: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000a1', roles: ['super admin'], origin: 'test',
};
const support: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000a2', roles: ['support'], origin: 'test',
};

// 003/FR-019, FR-020 (T-116, AC-019.1) on a real Postgres engine: job status with a run left
// open for over an hour read as failed, a re-run recorded with its operator and result, a failing
// re-run kept as failed with its error, and a manual rate that needs a reason and wins its hour.
describe('scheduled work and exchange rate on Postgres (003/FR-019, FR-020)', () => {
  let database: Sequelize;
  let now: Date;
  let outcome: () => Promise<{ affected: number; failures: number }>;
  let desk: OperationsDesk;
  let reported: unknown[];

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-11T10:20:00Z');
    reported = [];
    outcome = async () => ({ affected: 3, failures: 0 });
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
         (:root, 'root@example.com', 'x', ARRAY['super admin']),
         (:support, 'support@example.com', 'x', ARRAY['support']);
       INSERT INTO scheduled_runs (id, job, started_at, finished_at, affected, status)
         VALUES (:open, 'training-drafts', '2026-12-11T08:00:00Z', NULL, 0, 'running'),
                (:done, 'training-drafts', '2026-12-10T08:00:00Z', '2026-12-10T08:00:02Z', 4,
                 'succeeded');
       INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
         VALUES ('2026-12-11T10:00:00Z', 'automatic', 5.1, '2026-12-11T10:00:05Z'),
                ('2026-12-11T09:00:00Z', 'automatic', 5.0, '2026-12-11T09:00:05Z')`,
      {
        replacements: {
          root: root.operatorId,
          support: support.operatorId,
          open: randomUUID(),
          done: randomUUID(),
        },
      },
    );
    const audit = new PostgresAuditStore(database);
    let id = 0;
    const nextId = () => {
      id += 1;
      return `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
    };
    desk = new OperationsDesk({
      store: new PostgresOperationsStore(database),
      jobs: [{ name: 'training-drafts', run: () => outcome() }],
      ids: { next: nextId },
      clock: { now: () => now },
      saveAudit: (row) => audit.audit(row),
      report: (error) => { reported.push(error); },
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('reads stale runs as failed and records a re-run with its result (AC-019.1)', async () => {
    // An empty selection must not expose the history of all scheduled jobs.
    expect(await new PostgresOperationsStore(database).runs([], 1)).toEqual([]);
    const before = await desk.jobs(root);
    expect(before.status === 'ok' && before.jobs[0]?.last).toMatchObject({
      status: 'failed', error: 'Sem término depois de uma hora.',
    });
    expect((await desk.jobs(support)).status).toBe('denied');
    expect((await desk.rerun(root, 'unknown')).status).toBe('not_found');
    expect((await desk.rerun(support, 'training-drafts')).status).toBe('denied');

    const rerun = await desk.rerun(root, 'training-drafts');
    expect(rerun.status === 'ok' && rerun.run).toMatchObject({
      status: 'succeeded', affected: 3, failures: 0, triggeredByEmail: 'root@example.com',
    });
    expect(rerun.status === 'ok' && rerun.jobs[0]?.recent).toHaveLength(3);

    outcome = async () => ({ affected: 5, failures: 2 });
    const partial = await desk.rerun(root, 'training-drafts');
    expect(partial.status === 'ok' && partial.run).toMatchObject({ status: 'partial', failures: 2 });

    // The operator reads a failed run, and the error is kept for the panel (038/FR-003).
    expect(reported).toEqual([]);
    const lost = new Error('connection lost');
    outcome = async () => { throw lost; };
    const failed = await desk.rerun(root, 'training-drafts');
    expect(failed.status === 'ok' && failed.run).toMatchObject({
      status: 'failed', error: 'connection lost', affected: 0,
    });
    expect(reported).toEqual([lost]);
    const [audits] = await database.query(
      "SELECT target, result FROM audit_events WHERE action = 'operations:write' ORDER BY occurred_at, target",
    );
    expect(audits).toEqual(expect.arrayContaining([
      { target: 'job:training-drafts:rerun', result: 'allowed' },
      { target: 'job:training-drafts:rerun', result: 'rejected' },
    ]));
  });

  it('records a manual rate with a reason that wins over the automatic rate of its hour', async () => {
    const before = await desk.rates(root);
    expect(before.status === 'ok' && before.current).toMatchObject({ source: 'automatic', rate: 5.1 });
    expect((await desk.rates(support)).status).toBe('denied');
    expect(await desk.setManualRate(root, { rate: 0, reason: 'curto' }))
      .toEqual({ status: 'invalid', fields: ['rate', 'reason'] });
    expect((await desk.setManualRate(support, { rate: 5.2, reason: 'Fonte automática fora do ar' })).status)
      .toBe('denied');

    const saved = await desk.setManualRate(root, { rate: 5.2345678, reason: '  Fonte automática fora do ar  ' });
    expect(saved.status === 'ok' && saved.current).toMatchObject({
      source: 'manual', rate: 5.234568, reason: 'Fonte automática fora do ar',
    });
    expect(saved.status === 'ok' && saved.history.map((rate) => rate.source))
      .toEqual(['manual', 'automatic', 'automatic']);

    const again = await desk.setManualRate(root, { rate: 5.3, reason: 'Correção da cotação manual' });
    expect(again.status === 'ok' && again.history).toHaveLength(3);
    expect(again.status === 'ok' && again.current?.rate).toBe(5.3);

    // The audit row of the manual rate carries the reason as its justification (0019 item 5).
    const [audited] = await database.query(
      `SELECT justification FROM audit_events
       WHERE action = 'operations:write' AND target LIKE 'rate:%:manual' AND result = 'allowed'
       ORDER BY occurred_at`,
    ) as unknown as [{ justification: string | null }[]];
    expect(audited.map((row) => row.justification)).toEqual([
      'Fonte automática fora do ar',
      'Correção da cotação manual',
    ]);

    await expect(database.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
       VALUES ('2026-12-11T08:00:00Z', 'manual', 5, now())`,
    )).rejects.toThrow();
    await expect(database.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
       VALUES ('2026-12-11T08:30:00Z', 'automatic', 5, now())`,
    )).rejects.toThrow();
  });
});
