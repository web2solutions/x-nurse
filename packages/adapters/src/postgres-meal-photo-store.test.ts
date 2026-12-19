import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresMealPhotoStore from './postgres-meal-photo-store';

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('PostgresMealPhotoStore (021/FR-013, FR-015, NFR-001)', () => {
  let database: Sequelize;
  let store: PostgresMealPhotoStore;

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`INSERT INTO groups (id, group_id) VALUES ('${group}', '${group}')`);
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
         ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
    );
    store = new PostgresMealPhotoStore(database);
  }, 60_000);

  afterAll(async () => {
    await database.close();
  });

  it('takes a use only after the notice, up to the limit of the day', async () => {
    expect(await store.read(memberA, '2026-12-19')).toEqual({ accepted: false, used: 0 });
    expect(await store.take(memberA, '2026-12-19', 2)).toBe('not_accepted');
    await store.setAccepted(memberA, true);
    expect(await store.take(memberA, '2026-12-19', 2)).toBe('taken');
    expect(await store.take(memberA, '2026-12-19', 2)).toBe('taken');
    expect(await store.take(memberA, '2026-12-19', 2)).toBe('limit');
    expect(await store.read(memberA, '2026-12-19')).toEqual({ accepted: true, used: 2 });
    // Another account has its own notice and its own count.
    expect(await store.take(memberB, '2026-12-19', 2)).toBe('not_accepted');
    // Deleting the data withdraws the notice and does not renew the day.
    await store.purge(memberA);
    expect(await store.take(memberA, '2026-12-19', 2)).toBe('not_accepted');
    await store.setAccepted(memberA, true);
    expect(await store.take(memberA, '2026-12-19', 2)).toBe('limit');
    expect(await store.take(memberA, '2026-12-20', 2)).toBe('taken');
    expect(await store.read(memberA, '2026-12-20')).toEqual({ accepted: true, used: 1 });
    await store.setAccepted(memberA, false);
    expect((await store.read(memberA, '2026-12-20')).accepted).toBe(false);
  });
});
