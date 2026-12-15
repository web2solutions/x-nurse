import { describe, expect, it } from 'bun:test';
import { runOnce } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { createIdempotencyStore } from './idempotency-store';
import { migrateDown, migrateUp } from './migrate';

const migrationsDirectory = new URL('../migrations/', import.meta.url);
const groupA = '11111111-1111-4111-8111-111111111111';
const now = new Date('2026-11-29T12:00:00.000Z');

// 002/T-109 and decision 0019 item 8 on a real Postgres engine: the replay answers the stored
// response, the same key with a different request is a conflict that saves nothing, and the
// expiry stays anchored to the first request.
describe('idempotency store', () => {
  it('does not deduct stock twice when the same confirmation is resent', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrationsDirectory);
      const store = createIdempotencyStore(sequelize);
      let stock = 5;
      const confirm = (requestHash: string) => runOnce({
        store,
        clock: { now: () => now },
        ttlMs: 60_000,
      }, {
        groupId: groupA,
        key: 'confirm-dose-1',
        requestHash,
        run: async () => {
          stock -= 1;
          return { status: 'confirmed', stock };
        },
      });
      // The table forces row-level security even on its owner, so the direct assertions read
      // through the same group scope the store uses.
      const storedRow = async () => sequelize.transaction(async (transaction) => {
        await sequelize.query('SET LOCAL ROLE app_customer', { transaction });
        await sequelize.query(
          'SELECT set_config(\'app.group_id\', :groupId, true)',
          { replacements: { groupId: groupA }, transaction },
        );
        const [rows] = await sequelize.query(
          `SELECT request_hash, expires_at FROM idempotency_keys
           WHERE group_id = :groupId AND idempotency_key = 'confirm-dose-1'`,
          { replacements: { groupId: groupA }, transaction },
        );
        return rows as { request_hash: string; expires_at: string | Date }[];
      });

      const first = await confirm('hash-of-the-confirm');
      const second = await confirm('hash-of-the-confirm');

      expect(stock).toBe(4);
      expect(first).toEqual({ status: 'ran', value: { status: 'confirmed', stock: 4 } });
      expect(second).toEqual({ status: 'replayed', value: { status: 'confirmed', stock: 4 } });

      // The row keeps the request hash and the expiry of the first request (0019 item 8).
      expect((await storedRow()).map((row) => ({
        request_hash: row.request_hash,
        expires_at: (row.expires_at instanceof Date
          ? row.expires_at
          : new Date(row.expires_at)).toISOString(),
      }))).toEqual([{
        request_hash: 'hash-of-the-confirm',
        expires_at: '2026-11-29T12:01:00.000Z',
      }]);

      // The same key carrying another request conflicts and saves nothing.
      const conflict = await confirm('hash-of-another-request');
      expect(conflict).toEqual({ status: 'conflict' });
      expect(stock).toBe(4);
      expect((await storedRow()).map((row) => row.request_hash)).toEqual(['hash-of-the-confirm']);
      await migrateDown(sequelize, migrationsDirectory);
    } finally {
      await sequelize.close();
    }
  });
});
