import { type CustomerContext, MemberDirectory } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuthStore from './postgres-auth-store';
import PostgresMemberStore from './postgres-member-store';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

const ids = {
  owner: ['00000000-0000-4000-8000-0000000000a1', '10000000-0000-4000-8000-0000000000a1', '20000000-0000-4000-8000-0000000000a1'],
  joiner: ['00000000-0000-4000-8000-0000000000a2', '10000000-0000-4000-8000-0000000000a2', '20000000-0000-4000-8000-0000000000a2'],
  busy: ['00000000-0000-4000-8000-0000000000a3', '10000000-0000-4000-8000-0000000000a3', '20000000-0000-4000-8000-0000000000a3'],
} as const;

describe('members and the single-use invitation on Postgres (XNU-56, 001/FR-004, decision 0011)', () => {
  let database: Sequelize;
  let auth: PostgresAuthStore;
  let directory: MemberDirectory;
  let now: Date;

  const account = async (key: keyof typeof ids, email: string) => {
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
    return context;
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-07T12:00:00Z');
    auth = new PostgresAuthStore(database);
    const store = new PostgresMemberStore(database);
    const clock = { now: () => now };
    directory = new MemberDirectory(store, store, new RandomTokens(), clock, new UuidSource());
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('AC-004.1 links an invited dependent to the accepting account, once', async () => {
    const owner = await account('owner', 'dona@example.com');
    const joiner = await account('joiner', 'filho@example.com');
    expect(owner).toMatchObject({ role: 'owner', memberId: ids.owner[2] });
    await expect(directory.members(owner)).resolves.toEqual([{
      id: ids.owner[2], name: 'dona', role: 'owner', notes: '', active: true, email: 'dona@example.com',
    }]);

    await expect(directory.add(owner, { name: ' ', role: 'child' }))
      .resolves.toEqual({ status: 'invalid', fields: ['name'] });
    await expect(directory.add(owner, { name: 'Lia', role: 'child', notes: 'x'.repeat(501) }))
      .resolves.toEqual({ status: 'invalid', fields: ['notes'] });
    const added = await directory.add(owner, { name: '  Theo ', role: 'dependent', notes: 'manhã' });
    if (added.status !== 'ok') throw new Error('expected a member');
    const theo = added.value;
    expect(theo).toMatchObject({ name: 'Theo', role: 'dependent', email: null });

    // The owner cannot be invited, and stays the owner when edited.
    await expect(directory.invite(owner, owner.memberId))
      .resolves.toEqual({ status: 'refused', code: 'not_invitable' });
    await expect(directory.change(owner, owner.memberId, { name: 'Dona', role: 'child', active: false }))
      .resolves.toMatchObject({ value: { role: 'owner', active: true, name: 'Dona' } });
    await expect(directory.invite(owner, 'missing')).resolves.toEqual({ status: 'not_found' });
    await expect(directory.change(owner, 'missing', { name: 'x', role: 'child' }))
      .resolves.toEqual({ status: 'not_found' });

    // A second invitation revokes the first; only the newest link works.
    const first = await directory.invite(owner, theo.id);
    const second = await directory.invite(owner, theo.id);
    if (first.status !== 'ok' || second.status !== 'ok') throw new Error('expected invitations');
    expect(second.value.expiresAt).toEqual(new Date('2026-12-14T12:00:00Z'));
    await expect(directory.accept(joiner.accountId, first.value.token))
      .resolves.toEqual({ status: 'refused', code: 'invalid' });
    await expect(directory.accept(owner.accountId, second.value.token))
      .resolves.toEqual({ status: 'refused', code: 'same_group' });
    await expect(directory.accept(joiner.accountId, second.value.token))
      .resolves.toEqual({ status: 'ok', value: null });
    await expect(directory.accept(joiner.accountId, second.value.token))
      .resolves.toEqual({ status: 'refused', code: 'invalid' });

    // The joining account now lives in the owner's group as the dependent member.
    await expect(auth.findAccountById(joiner.accountId)).resolves.toMatchObject({
      groupId: owner.groupId, memberId: theo.id, memberRole: 'dependent',
    });
    await expect(directory.members(owner)).resolves.toMatchObject([
      { role: 'owner' }, { id: theo.id, email: 'filho@example.com' },
    ]);
    await expect(directory.invite(owner, theo.id))
      .resolves.toEqual({ status: 'refused', code: 'not_invitable' });
  });

  it('refuses an account whose own group holds data, and an expired invitation', async () => {
    const owner = await account('owner', 'dona@example.com');
    const busy = await account('busy', 'ocupada@example.com');
    await directory.add(busy, { name: 'Bia', role: 'partner' });
    const added = await directory.add(owner, { name: 'Lia', role: 'partner' });
    if (added.status !== 'ok') throw new Error('expected a member');
    const invite = await directory.invite(owner, added.value.id);
    if (invite.status !== 'ok') throw new Error('expected an invitation');
    await expect(directory.accept(busy.accountId, invite.value.token))
      .resolves.toEqual({ status: 'refused', code: 'account_has_data' });

    const joiner = await account('joiner', 'filho@example.com');
    now = new Date('2026-12-14T12:00:01Z');
    await expect(directory.accept(joiner.accountId, invite.value.token))
      .resolves.toEqual({ status: 'refused', code: 'invalid' });
  });
});
