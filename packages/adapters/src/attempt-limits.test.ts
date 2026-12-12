import { AttemptLimits } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAttemptStore from './postgres-attempt-store';

const minute = 60 * 1000;

describe('sign-in attempt limits on Postgres (002/FR-021, AC-021.1, XNU-91)', () => {
  let database: Sequelize;
  let now: Date;
  let limits: AttemptLimits;
  let store: PostgresAttemptStore;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-07T10:00:00Z');
    store = new PostgresAttemptStore(database);
    limits = new AttemptLimits(store, { now: () => now });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('refuses the eleventh failed sign-in of an account for 15 minutes', async () => {
    await Array.from({ length: 10 }).reduce(async (previous) => {
      await previous;
      expect(await limits.allow('sign_in', '10.0.0.1', 'Ana@Example.com')).toBe(true);
      await limits.failed('sign_in', 'ana@example.com ');
    }, Promise.resolve());
    expect(await limits.allow('sign_in', '10.0.0.2', 'ana@example.com')).toBe(false);
    expect(await limits.allow('sign_in', '10.0.0.2', 'other@example.com')).toBe(true);

    now = new Date(now.getTime() + AttemptLimits.windowMs);
    expect(await limits.allow('sign_in', '10.0.0.2', 'ana@example.com')).toBe(true);
  });

  it('counts every request against its address, per action', async () => {
    await Array.from({ length: 20 }).reduce(async (previous) => {
      await previous;
      expect(await limits.allow('sign_up', '10.0.0.9')).toBe(true);
    }, Promise.resolve());
    expect(await limits.allow('sign_up', '10.0.0.9')).toBe(false);
    expect(await limits.allow('sign_up', '10.0.0.8')).toBe(true);
    expect(await limits.allow('confirm', '10.0.0.9')).toBe(true);

    now = new Date(now.getTime() + 16 * minute);
    expect(await limits.allow('sign_up', '10.0.0.9')).toBe(true);
    const [old] = await database.query(
      'SELECT count(*)::int AS n FROM auth_attempts WHERE attempted_at <= :since',
      { replacements: { since: new Date(now.getTime() - AttemptLimits.windowMs) } },
    );
    expect(old).toEqual([{ n: 0 }]);
  });

  it('stores only hashes of the keys', async () => {
    await limits.allow('operator_sign_in', '192.0.2.7', 'root@example.com');
    await limits.failed('operator_sign_in', 'root@example.com');
    await limits.failed('sign_up', 'nobody@example.com');
    const [rows] = await database.query('SELECT key_hash FROM auth_attempts');
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(/192\.0\.2\.7|root@example\.com/u);
  });
});
