import { expect, test } from 'bun:test';

const hasDatabase = Boolean(process.env.MIGRATION_DATABASE_URL?.trim());
const lockKey = 700_029;

function catalogLockWait(remainingMs: number) {
  return {
    timeout: remainingMs,
    _deadline: () => ({ deadline: performance.now() + remainingMs }),
  };
}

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
    const lockWait = recipeCatalogLockTimeout(catalogLockWait(50));
    await expect(holdRecipeCatalog(lockWait.signal)).rejects.toThrow(/timed out|aborted/iu);
    lockWait.cancel();
    await holder.query('SELECT pg_advisory_unlock($1::bigint)', [lockKey]);
    await holder.end();
    const retryWait = recipeCatalogLockTimeout(catalogLockWait(5_000));
    const release = await holdRecipeCatalog(retryWait.signal);
    retryWait.cancel();
    await release();
  },
);
