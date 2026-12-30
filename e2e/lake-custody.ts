import { test as base } from '@playwright/test';
import pg from 'pg';

const lock = 34_010;

/**
 * 034/T-010 FR-012. The custody is one row and one private folder for the whole database, and the
 * files of the suite run at the same time. A test that consents, withdraws, or closes an account
 * waits here for the one that holds it. Postgres frees the lock when a worker stops.
 */
export const test = base.extend<{ custody: undefined }>({
  custody: [async ({}, use) => { // eslint-disable-line no-empty-pattern
    const holder = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await holder.connect();
    try {
      await holder.query('SELECT pg_advisory_lock($1)', [lock]);
      await use(undefined);
    } finally {
      await holder.end();
    }
  }, { auto: true, timeout: 600_000 }],
});
export { expect } from '@playwright/test';
