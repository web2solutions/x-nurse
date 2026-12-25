import { randomUUID } from 'node:crypto';
import { expect, it } from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresBackofficeReadStore from './postgres-backoffice-read-store';

it('003/FR-011 searches a linked account name literally without revealing another member', async () => {
  const database = await dryRunDatabase();
  try {
    await migrateUp(database, migrationsDirectory);
    const group = randomUUID();
    const owner = randomUUID();
    const partner = randomUUID();
    await database.query(
      `INSERT INTO groups (id, group_id) VALUES (:group, :group);
       INSERT INTO accounts (id, group_id, email, time_zone) VALUES
         (:owner, :group, 'owner@example.test', 'UTC'),
         (:partner, :group, 'partner@example.test', 'UTC');
       INSERT INTO members (id, group_id, name, role, account_id) VALUES
         (gen_random_uuid(), :group, 'Ana_%!', 'owner', :owner),
         (gen_random_uuid(), :group, 'Ana Lima!', 'partner', :partner),
         (gen_random_uuid(), :group, 'Other', 'dependent', NULL)`,
      { replacements: { group, owner, partner } },
    );
    const store = new PostgresBackofficeReadStore(database);
    const result = await store.searchAccounts('ana_%!', 25);
    expect(result.total).toBe(1);
    expect(result.accounts.map((account) => account.id)).toEqual([owner]);
    expect(result.accounts[0]).not.toHaveProperty('name');
    expect(result.accounts[0]?.members).toBe(3);
    expect(await store.searchAccounts('Other', 25)).toEqual({ accounts: [], total: 0 });
    expect((await store.searchAccounts('ANA', 1)).total).toBe(2);
    expect((await store.searchAccounts(partner, 25)).accounts[0]?.id).toBe(partner);
  } finally {
    await database.close();
  }
}, 60_000);
