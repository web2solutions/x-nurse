import { expect, test } from 'bun:test';

const hasDatabase = Boolean(process.env.MIGRATION_DATABASE_URL?.trim());
const lockKey = 700_029;

test.skipIf(!hasDatabase)(
  '029/T-022 a timed catalog lock wait ends the database session',
  async () => {
    process.env.E2E_PORT_OFFSET ??= '99';
    // eslint-disable-next-line import/extensions -- defer load until E2E_PORT_OFFSET is set
    const { db } = await import('../../../e2e/training-support');
    // eslint-disable-next-line import/extensions
    const { holdRecipeCatalog, recipeCatalogLockTimeout } = await import('../../../e2e/nutrition-support');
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
  },
);

test.skipIf(!hasDatabase)(
  '029/T-022 abort after grant keeps catalog lock until release()',
  async () => {
    process.env.E2E_PORT_OFFSET ??= '99';
    // eslint-disable-next-line import/extensions
    const { db } = await import('../../../e2e/training-support');
    // eslint-disable-next-line import/extensions
    const { holdRecipeCatalog } = await import('../../../e2e/nutrition-support');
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
  },
);
