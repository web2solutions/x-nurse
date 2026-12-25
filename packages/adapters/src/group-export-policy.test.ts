import { describe, expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';

const groupId = '11111111-1111-4111-8111-111111111198';
const accountId = '22222222-2222-4222-8222-222222222198';
const exportId = '33333333-3333-4333-8333-333333333198';
const tokenHash = 'published-api-export-token';

describe('group export policy (002/FR-031)', () => {
  it('lets the published API read a download without app.export_token', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      await database.query(
        'INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)',
        { replacements: { groupId } },
      );
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:accountId, :groupId, 'export-policy@example.com', 'America/Sao_Paulo', now())`,
        { replacements: { accountId, groupId } },
      );
      await database.query(
        `INSERT INTO group_exports
           (id, group_id, account_id, token_hash, payload, expires_at)
         VALUES (:exportId, :groupId, :accountId, :tokenHash, '{}'::jsonb, now() + interval '1 hour')`,
        {
          replacements: {
            exportId, groupId, accountId, tokenHash,
          },
        },
      );
      const [policies] = await database.query(
        `SELECT qual FROM pg_policies
          WHERE tablename = 'group_exports' AND policyname = 'group_exports_auth'`,
      );
      expect(policies).toEqual([{ qual: 'true' }]);
      await database.transaction(async (transaction) => {
        await database.query('SET LOCAL ROLE app_auth', { transaction });
        const [rows] = await database.query(
          `SELECT token_hash FROM group_exports
            WHERE token_hash = :tokenHash AND used_at IS NULL`,
          { replacements: { tokenHash }, transaction },
        );
        expect(rows).toEqual([{ token_hash: tokenHash }]);
      });
    } finally {
      await database.close();
    }
  });
});
