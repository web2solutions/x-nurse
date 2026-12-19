import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { signUpCustomer } from './support';
import choose from './choice';

// T-134 (XNU-96, 001/FR-004, AC-004.1, decision 0016): the FOR UPDATE/FOR SHARE pair between
// accept_invitation and the lock_group_for_insert trigger closes the race a single-connection
// PGlite suite cannot run. This spec reproduces the waiting interleaving on real Postgres with
// two connections: an insert into the accepting account's group that waits on the group's row
// lock while the accept deletes the group must fail after the wait — never land as an orphan.
// It also proves cleanupEmptyGroups keeps a leftover group that still holds rows and removes
// one that holds none. Real screens set the accounts up; the race runs over TCP against the
// same database the API uses.

const require = createRequire(import.meta.url);
const { cleanupEmptyGroups } = require('../packages/adapters/migrations/20261209040000-invitation-accept-serialization.cjs');

test('a group insert waiting through a committing group delete fails instead of orphaning', async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const ownerEmail = await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Lia');
  await choose(page.getByLabel('Papel'), 'dependent');
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  await expect(page.getByRole('status')).toHaveText('Membro adicionado.');
  await page.getByTestId('member-row').filter({ hasText: 'Lia' })
    .getByRole('button', { name: 'Convidar Lia' }).click();
  const link = await page.getByLabel('Link do convite').inputValue();
  expect(link).toMatch(/\/convite\/[\w-]+$/u);

  // The invited person signs up with their own account but has not accepted yet.
  const context = await browser.newContext();
  const member = await context.newPage();
  const joinerEmail = await signUpCustomer(member, request);
  await context.close();

  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const { rows: [joiner] } = await owner.query<{ id: string; group_id: string }>('SELECT id, group_id FROM accounts WHERE email = $1', [joinerEmail]);
    const { rows: [ownerAccount] } = await owner.query<{ group_id: string }>('SELECT group_id FROM accounts WHERE email = $1', [ownerEmail]);
    if (!joiner || !ownerAccount) throw new Error('expected both accounts in Postgres');

    // Mirror the accept tail: the account already moved to the owner's group, so the old
    // group row is the one accept_invitation deletes while a concurrent insert waits.
    await owner.query('UPDATE accounts SET group_id = $1 WHERE id = $2', [ownerAccount.group_id, joiner.id]);
    const oldGroup = joiner.group_id;

    const first = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    const second = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await Promise.all([first.connect(), second.connect()]);
    try {
      // Session A mirrors accept_invitation's tail: the accept's FOR UPDATE on the emptied
      // group, its member rows gone, then the group row itself — held open across a sleep so
      // session B is guaranteed to wait on the lock.
      await first.query('BEGIN');
      await first.query('SELECT 1 FROM groups WHERE id = $1 FOR UPDATE', [oldGroup]);
      await first.query('DELETE FROM members WHERE group_id = $1', [oldGroup]);

      // Session B, as the app customer role with its group set, starts an insert into that
      // group. It blocks on the trigger's FOR SHARE until A commits the delete; the post-wait
      // re-check must then refuse the insert.
      await second.query('SET ROLE app_customer');
      await second.query('SELECT set_config($1, $2, false)', ['app.group_id', oldGroup]);
      const blockedInsert = second.query(
        'INSERT INTO inventory_items (id, group_id) VALUES ($1, $2)',
        [randomUUID(), oldGroup],
      );
      await owner.query('SELECT pg_sleep(2)');
      await first.query('DELETE FROM groups WHERE id = $1', [oldGroup]);
      await first.query('COMMIT');

      await expect(blockedInsert).rejects.toThrow(/does not exist/u);
    } finally {
      await first.end().catch(() => undefined);
      await second.end().catch(() => undefined);
    }

    // The group is gone and no row stayed behind in it.
    const { rows: [gone] } = await owner.query('SELECT count(*)::int AS n FROM groups WHERE id = $1', [oldGroup]);
    const { rows: [leftovers] } = await owner.query(
      `SELECT
         (SELECT count(*)::int FROM inventory_items WHERE group_id = $1) AS items,
         (SELECT count(*)::int FROM protocols WHERE group_id = $1) AS protocols,
         (SELECT count(*)::int FROM members WHERE group_id = $1) AS members`,
      [oldGroup],
    );
    expect(gone!.n).toBe(0);
    expect(leftovers).toEqual({ items: 0, protocols: 0, members: 0 });

    // cleanupEmptyGroups keeps a leftover group that still holds rows, removes an empty one.
    const kept = randomUUID();
    const removed = randomUUID();
    await owner.query('INSERT INTO groups (id, group_id, time_zone) VALUES ($1, $1, \'UTC\')', [kept]);
    await owner.query('INSERT INTO groups (id, group_id, time_zone) VALUES ($1, $1, \'UTC\')', [removed]);
    await owner.query('INSERT INTO inventory_items (id, group_id) VALUES ($1, $2)', [randomUUID(), kept]);
    await owner.query(cleanupEmptyGroups);
    const { rows: [keptRow] } = await owner.query('SELECT count(*)::int AS n FROM groups WHERE id = $1', [kept]);
    const { rows: [removedRow] } = await owner.query('SELECT count(*)::int AS n FROM groups WHERE id = $1', [removed]);
    expect(keptRow!.n).toBe(1);
    expect(removedRow!.n).toBe(0);
  } finally {
    await owner.end();
  }
});
