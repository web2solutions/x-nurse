import { describe, expect, it } from 'vitest';
import { runOnce } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { createIdempotencyStore } from './idempotency-store';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const groupA = '11111111-1111-4111-8111-111111111111';
const now = new Date('2026-11-29T12:00:00.000Z');

describe('idempotency store', { timeout: 120_000 }, () => {
  it('does not deduct stock twice when the same confirmation is resent', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      const store = createIdempotencyStore(sequelize);
      let stock = 5;
      const confirm = () => runOnce({
        store,
        clock: { now: () => now },
        ttlMs: 60_000,
      }, {
        groupId: groupA,
        key: 'confirm-dose-1',
        run: async () => {
          stock -= 1;
          return { status: 'confirmed', stock };
        },
      });

      const first = await confirm();
      const second = await confirm();

      expect(stock).toBe(4);
      expect(second).toEqual(first);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});
