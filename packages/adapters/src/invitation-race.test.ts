import { type CustomerContext, MemberDirectory } from '@x-nurse/application';
import { createRequire } from 'node:module';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { withGroup } from './group-access';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuthStore from './postgres-auth-store';
import PostgresMemberStore from './postgres-member-store';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

const require = createRequire(import.meta.url);
const { cleanupEmptyGroups } = require('../migrations/20261209040000-invitation-accept-serialization.cjs');

// XNU-96 (001/FR-004, AC-004.1, decision 0011 superseded in part by 0016): accept_invitation
// serializes against inserts into the accepting account's own group, and the emptied group row
// is deleted. PGlite runs one connection, so the race reduces to its two serial orderings: the
// insert commits before the accept (the accept must refuse), and the accept commits before the
// insert (the insert must fail on the deleted group). The FOR UPDATE/FOR SHARE pair in
// 20261209040000-invitation-accept-serialization closes the interleaving a single connection
// cannot run — the trigger takes FOR SHARE first and re-checks after the wait — so no ordering
// ever leaves rows in a group that has no account. The waiting interleaving itself is covered
// against real Postgres by e2e/invitation-race.spec.ts with two connections.

const ids = {
  owner: ['00000000-0000-4000-8000-0000000000b1', '10000000-0000-4000-8000-0000000000b1', '20000000-0000-4000-8000-0000000000b1'],
  joiner: ['00000000-0000-4000-8000-0000000000b2', '10000000-0000-4000-8000-0000000000b2', '20000000-0000-4000-8000-0000000000b2'],
  item: '30000000-0000-4000-8000-0000000000b1',
  protocol: '30000000-0000-4000-8000-0000000000b2',
  leftover: '40000000-0000-4000-8000-0000000000b1',
} as const;

describe('invitation accept serialization on Postgres (XNU-96, 001/FR-004, decision 0016)', () => {
  let database: Sequelize;
  let auth: PostgresAuthStore;
  let directory: MemberDirectory;
  let now: Date;

  const account = async (key: 'owner' | 'joiner', email: string) => {
    const [id, groupId, memberId] = ids[key];
    await auth.createAccount({
      id, groupId, memberId, email, timeZone: 'UTC', passwordHash: 'h',
    }, { hash: `${key}-token`, kind: 'confirmation', expiresAt: now });
    const found = await auth.findAccountById(id);
    if (!found?.memberId || !found.memberRole) throw new Error('expected an owner member');
    const context: CustomerContext = {
      accountId: id,
      groupId: found.groupId,
      timeZone: found.timeZone,
      confirmationMode: found.confirmationMode,
      memberId: found.memberId,
      role: found.memberRole,
    };
    return { ...context, oldGroupId: groupId };
  };

  const inviteFor = async (owner: CustomerContext, name: string) => {
    const added = await directory.add(owner, { name, role: 'dependent' });
    if (added.status !== 'ok') throw new Error('expected a member');
    const invite = await directory.invite(owner, added.value.id);
    if (invite.status !== 'ok') throw new Error('expected an invitation');
    return invite.value.token;
  };

  const groupsWithoutAccount = async () => {
    const [rows] = await database.query(
      `SELECT g.id FROM groups g
        WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.group_id = g.id)`,
    );
    return rows as { id: string }[];
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-08T12:00:00Z');
    auth = new PostgresAuthStore(database);
    const store = new PostgresMemberStore(database);
    const clock = { now: () => now };
    directory = new MemberDirectory(store, store, new RandomTokens(), clock, new UuidSource());
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('an insert committed before the accept is seen and the accept refuses', async () => {
    const owner = await account('owner', 'dona@example.com');
    const joiner = await account('joiner', 'filho@example.com');
    const token = await inviteFor(owner, 'Lia');

    // The joiner's own group receives an item and a protocol before the accept runs.
    await withGroup(database, joiner.groupId, async (transaction) => {
      await database.query(
        'INSERT INTO inventory_items (id, group_id) VALUES (:id, :groupId)',
        { replacements: { id: ids.item, groupId: joiner.groupId }, transaction },
      );
      await database.query(
        'INSERT INTO protocols (id, group_id, kind) VALUES (:id, :groupId, \'ad-hoc\')',
        { replacements: { id: ids.protocol, groupId: joiner.groupId }, transaction },
      );
    });

    await expect(directory.accept(joiner.accountId, token))
      .resolves.toEqual({ status: 'refused', code: 'account_has_data' });
    // Nothing moved: the joiner stays in its own group, which keeps its account.
    await expect(auth.findAccountById(joiner.accountId))
      .resolves.toMatchObject({ groupId: joiner.oldGroupId });
    await expect(groupsWithoutAccount()).resolves.toEqual([]);
  });

  it('the accept deletes the emptied group and no group exists without an account', async () => {
    const owner = await account('owner', 'dona@example.com');
    const joiner = await account('joiner', 'filho@example.com');
    const token = await inviteFor(owner, 'Lia');

    await expect(directory.accept(joiner.accountId, token))
      .resolves.toEqual({ status: 'ok', value: null });

    await expect(auth.findAccountById(joiner.accountId))
      .resolves.toMatchObject({ groupId: owner.groupId });
    const [oldGroup] = await database.query(
      'SELECT id FROM groups WHERE id = :id',
      { replacements: { id: joiner.oldGroupId } },
    );
    expect(oldGroup).toEqual([]);
    await expect(groupsWithoutAccount()).resolves.toEqual([]);
  });

  it('an insert committed after the accept fails on the deleted group and orphans nothing', async () => {
    const owner = await account('owner', 'dona@example.com');
    const joiner = await account('joiner', 'filho@example.com');
    const token = await inviteFor(owner, 'Lia');
    await expect(directory.accept(joiner.accountId, token))
      .resolves.toEqual({ status: 'ok', value: null });

    // Group-owned rows can no longer be inserted into the deleted group.
    await expect(withGroup(database, joiner.oldGroupId, (transaction) => database.query(
      'INSERT INTO inventory_items (id, group_id) VALUES (:id, :groupId)',
      { replacements: { id: ids.item, groupId: joiner.oldGroupId }, transaction },
    ))).rejects.toThrow('does not exist');
    await expect(withGroup(database, joiner.oldGroupId, (transaction) => database.query(
      'INSERT INTO protocols (id, group_id, kind) VALUES (:id, :groupId, \'ad-hoc\')',
      { replacements: { id: ids.protocol, groupId: joiner.oldGroupId }, transaction },
    ))).rejects.toThrow('does not exist');
    // The joining account's stored context still names the deleted group; even a member
    // insert through the app store is refused there.
    await expect(directory.add(joiner, { name: 'Bia', role: 'partner' }))
      .rejects.toThrow('does not exist');

    // No row stays behind in a group that has no account.
    const [leftovers] = await database.query(
      `SELECT
         (SELECT count(*)::int FROM inventory_items WHERE group_id = :groupId) AS items,
         (SELECT count(*)::int FROM protocols WHERE group_id = :groupId) AS protocols,
         (SELECT count(*)::int FROM members WHERE group_id = :groupId) AS members`,
      { replacements: { groupId: joiner.oldGroupId } },
    );
    expect(leftovers).toEqual([{ items: 0, protocols: 0, members: 0 }]);
    await expect(groupsWithoutAccount()).resolves.toEqual([]);
  });

  it('the cleanup removes group rows that already have no account', async () => {
    const owner = await account('owner', 'dona@example.com');
    const joiner = await account('joiner', 'filho@example.com');

    // A group emptied before this migration's function existed: no account, no rows.
    await database.query(
      'INSERT INTO groups (id, group_id, time_zone) VALUES (:id, :id, \'UTC\')',
      { replacements: { id: ids.leftover } },
    );
    await database.query(cleanupEmptyGroups);

    const [rows] = await database.query('SELECT id FROM groups ORDER BY id');
    expect(rows).toEqual([{ id: owner.oldGroupId }, { id: joiner.oldGroupId }]);
    await expect(groupsWithoutAccount()).resolves.toEqual([]);
  });

  it('the cleanup keeps a leftover group that still holds items or protocols', async () => {
    await account('owner', 'dona@example.com');
    await account('joiner', 'filho@example.com');

    // Groups orphaned by the old race can still hold rows in tables that have no foreign
    // key to groups; cleanupEmptyGroups must keep those groups, not delete them out from
    // under their rows.
    await database.query(
      'INSERT INTO groups (id, group_id, time_zone) VALUES (:id, :id, \'UTC\')',
      { replacements: { id: ids.leftover } },
    );
    await withGroup(database, ids.leftover, async (transaction) => {
      await database.query(
        'INSERT INTO inventory_items (id, group_id) VALUES (:id, :groupId)',
        { replacements: { id: ids.item, groupId: ids.leftover }, transaction },
      );
      await database.query(
        'INSERT INTO protocols (id, group_id, kind) VALUES (:id, :groupId, \'ad-hoc\')',
        { replacements: { id: ids.protocol, groupId: ids.leftover }, transaction },
      );
    });
    await database.query(cleanupEmptyGroups);

    const [rows] = await database.query('SELECT id FROM groups ORDER BY id');
    expect(rows.map((row) => (row as { id: string }).id)).toContain(ids.leftover);
  });
});
