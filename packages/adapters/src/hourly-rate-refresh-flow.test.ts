import { HourlyRateRefresh, type RateSource } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresOperationsStore from './postgres-operations-store';

const now = new Date('2026-12-12T18:20:00Z');

// 002/FR-012, AC-012.1 on a real Postgres engine: a new bulletin writes one automatic rate
// row for its hour as the app_job role, a second bulletin of the same hour writes nothing,
// and a failed source keeps the last rate and its time.
describe('hourly rate refresh on Postgres (002/FR-012, AC-012.1)', () => {
  let database: Sequelize;
  let quote: { value: number; at: Date } | null;
  let store: PostgresOperationsStore;
  let refresh: HourlyRateRefresh;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    quote = null;
    store = new PostgresOperationsStore(database);
    const source: RateSource = { latest: async () => quote };
    refresh = new HourlyRateRefresh({ source, store, clock: { now: () => now } });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('writes one automatic row per hour and keeps the last rate when the source fails', async () => {
    quote = { value: 5.4321, at: new Date('2026-12-12T17:11:00.42-03:00') };
    await expect(refresh.run()).resolves.toEqual({ affected: 1, failures: 0 });
    // 17:11 Brasília is 20:11 UTC; the row hour is the bulletin hour (20:00Z).
    const rows = async () => {
      const [found] = await database.query(
        `SELECT effective_hour::text AS hour, source, rate::text AS rate
           FROM exchange_rates ORDER BY effective_hour`,
      );
      return found as { hour: string; source: string; rate: string }[];
    };
    expect(await rows()).toEqual([
      { hour: '2026-12-12 20:00:00+00', source: 'automatic', rate: '5.432100' },
    ]);

    // The same bulletin hour again: no new row, no failure.
    quote = { value: 5.44, at: new Date('2026-12-12T17:40:00-03:00') };
    await expect(refresh.run()).resolves.toEqual({ affected: 0, failures: 0 });
    expect(await rows()).toHaveLength(1);

    // The next hour: a new row; the previous one stays with its date.
    quote = { value: 5.4444, at: new Date('2026-12-12T18:11:00-03:00') };
    await expect(refresh.run()).resolves.toEqual({ affected: 1, failures: 0 });
    expect(await rows()).toEqual([
      { hour: '2026-12-12 20:00:00+00', source: 'automatic', rate: '5.432100' },
      { hour: '2026-12-12 21:00:00+00', source: 'automatic', rate: '5.444400' },
    ]);

    // The source fails: the last rate and its time stay, and the run reports the failure.
    quote = null;
    await expect(refresh.run()).resolves.toEqual({ affected: 0, failures: 1 });
    expect(await rows()).toHaveLength(2);
  });
});
