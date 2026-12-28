import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { randomUUID } from 'node:crypto';
import { SiteRefresh } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresScheduledNews from './postgres-scheduled-news';
import PostgresSiteRefreshQueue from './postgres-site-refresh-queue';
import UuidSource from './uuid-source';

const at = (time: string) => new Date(`2026-12-28T${time}Z`);

// The timer of the server runs the job at each minute (xnurse-job@site-refresh.timer).
describe('a news item whose time comes, which no write announces (039/AC-002.3)', () => {
  let database: Sequelize;
  let now = at('10:00:00');
  const calls: string[] = [];
  let refresh: SiteRefresh;

  const run = (started: Date, status: string) => database.query(
    `INSERT INTO scheduled_runs (id, job, started_at, finished_at, status)
     VALUES (:id, 'site-refresh', :started, :started, :status)`,
    { replacements: { id: randomUUID(), started, status } },
  );
  const sweepAt = async (time: string) => {
    now = at(time);
    calls.length = 0;
    await refresh.sweep();
    return [...calls];
  };

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    refresh = new SiteRefresh(
      new PostgresSiteRefreshQueue(database, 'app_operator', new UuidSource()),
      { call: async (scope) => { calls.push(scope); } },
      { now: () => now },
      new PostgresScheduledNews(database),
    );
    await database.query(
      `INSERT INTO publications (id, kind, entry_id, version, snapshot, published_at, visible_from)
       VALUES (:id, 'news', :entry, 1, '{}', :published, :visible)`,
      {
        replacements: {
          id: randomUUID(), entry: randomUUID(), published: at('08:00:00'), visible: at('10:00:30'),
        },
      },
    );
  }, 60_000);

  afterAll(async () => { await database.close(); });

  it('refreshes the news at the first minute after the time, and only then', async () => {
    expect(await sweepAt('10:00:00')).toEqual([]);
    await run(at('10:00:00'), 'succeeded');
    // An operator started the job by hand: its own row, still open, hides nothing.
    await run(at('10:00:50'), 'running');
    expect(await sweepAt('10:00:51')).toEqual(['editorial:news']);
    // A run that failed told nobody.
    await run(at('10:00:55'), 'failed');
    expect(await sweepAt('10:01:00')).toEqual(['editorial:news']);
    await run(at('10:01:00'), 'succeeded');
    expect(await sweepAt('10:02:00')).toEqual([]);
  });
});
