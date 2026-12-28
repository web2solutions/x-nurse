import { expect, test } from '@playwright/test';
import { holdRecipeCatalog, recipeCatalogLockTimeout } from './nutrition-support';
import { db } from './training-support';

// 029/T-022: the recipe catalog lock ends a timed wait and keeps the grant until release.
// Real Postgres advisory locks. GitHub verification has no MIGRATION_DATABASE_URL, so these
// cases run in the browser suite that already owns the database.

const lockKey = 700_029;

test('029/T-022 a timed catalog lock wait ends the database session', async () => {
  const holder = await db();
  await holder.query('SELECT pg_advisory_lock($1::bigint)', [lockKey]);
  const lockWait = recipeCatalogLockTimeout(50);
  await expect(holdRecipeCatalog(lockWait.signal)).rejects.toThrow(/timed out|aborted/iu);
  lockWait.cancel();
  await holder.query('SELECT pg_advisory_unlock($1::bigint)', [lockKey]);
  await holder.end();
  const retryWait = recipeCatalogLockTimeout(5_000);
  const release = await holdRecipeCatalog(retryWait.signal);
  retryWait.cancel();
  await release();
});

test('029/T-022 abort after grant keeps catalog lock until release()', async () => {
  const controller = new AbortController();
  const release = await holdRecipeCatalog(controller.signal);
  controller.abort(new Error('setup-phase abort'));
  await new Promise((resolve) => {
    setTimeout(resolve, 20);
  });
  const probe = await db();
  try {
    const tries = await probe.query('SELECT pg_try_advisory_lock($1::bigint)', [lockKey]);
    expect(tries.rows[0]?.pg_try_advisory_lock).toBe(false);
  } finally {
    await probe.end();
  }
  await release();
  const after = await db();
  try {
    const tries = await after.query('SELECT pg_try_advisory_lock($1::bigint)', [lockKey]);
    expect(tries.rows[0]?.pg_try_advisory_lock).toBe(true);
    await after.query('SELECT pg_advisory_unlock($1::bigint)', [lockKey]);
  } finally {
    await after.end();
  }
});
