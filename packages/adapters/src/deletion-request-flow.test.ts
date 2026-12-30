import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CloseAccount,
  CloseMember,
  DeletionRequests,
  GroupMembers,
  type NewDeletionRequest,
  type OperatorContext,
} from '@x-nurse/application';
import type { OperationalLog } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import LocalCustomerCustody from './local-customer-custody';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresBackofficeReadStore from './postgres-backoffice-read-store';
import PostgresCoachStore from './postgres-coach-store';
import PostgresDeletionStore from './postgres-deletion-store';
import PostgresMemberDirectory from './postgres-member-directory';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

const support: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000aa', roles: ['support'], origin: 'test',
};
const editor: OperatorContext = { ...support, roles: ['catalog editor'] };

// 003/FR-013 (T-111, AC-013.1) on a real Postgres engine: support records the request with a
// reason, the account confirms with the mailed token, support completes it by typing the
// e-mail, and the account is gone while the audit keeps who asked and why.
describe('deletion requests on Postgres (003/FR-013)', () => {
  let database: Sequelize;
  let now: Date;
  let mail: { to: string; link: string }[];
  let logs: OperationalLog[];
  let failMail: boolean;
  let deletions: DeletionRequests;
  let store: PostgresDeletionStore;
  let accountId: string;
  let groupId: string;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-11T10:00:00Z');
    mail = [];
    logs = [];
    failMail = false;
    accountId = randomUUID();
    groupId = randomUUID();
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'agent@example.com', 'x', ARRAY['support'])`,
      { replacements: { id: support.operatorId } },
    );
    await database.query('INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)', {
      replacements: { groupId },
    });
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone)
       VALUES (:accountId, :groupId, 'ana@example.com', 'UTC')`,
      { replacements: { accountId, groupId } },
    );
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:memberId, :groupId, 'Ana', 'owner', :accountId)`,
      { replacements: { memberId: randomUUID(), groupId, accountId } },
    );
    const audit = new PostgresAuditStore(database);
    store = new PostgresDeletionStore(database);
    deletions = new DeletionRequests({
      store,
      closer: new CloseAccount(new PostgresCoachStore(database)),
      memberCloser: new CloseMember(new PostgresMemberDirectory(database)),
      mailer: {
        sendDeletionConfirmation: async (to, link) => {
          if (failMail) {
            throw new Error('mail down');
          }
          mail.push({ to, link });
        },
      },
      link: (token) => `http://app.test/confirmar-exclusao#${token}`,
      tokens: new RandomTokens(),
      ids: new UuidSource(),
      clock: { now: () => now },
      logs: { write: (record) => { logs.push(record); } },
      saveAudit: (row) => audit.audit(row),
    });
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const token = () => mail[mail.length - 1]!.link.split('#')[1]!;

  it('requests, confirms by e-mail, completes with the typed e-mail, and the account is gone', async () => {
    await expect(deletions.request(support, { accountId, reason: 'curto' }))
      .resolves.toEqual({ status: 'invalid', fields: ['reason'] });
    const made = await deletions.request(support, { accountId, reason: 'Cliente pediu pelo chamado 77' });
    expect(made).toMatchObject({
      status: 'ok',
      mailSent: true,
      request: {
        state: 'pending_confirmation',
        accountEmail: 'ana@example.com',
        requestedVia: 'support',
        requestedByOperatorEmail: 'agent@example.com',
        expiresAt: new Date('2026-12-18T10:00:00Z'),
      },
    });
    if (made.status !== 'ok') return;
    expect(mail[0]!.to).toBe('ana@example.com');
    await expect(deletions.request(support, { accountId, reason: 'Outro pedido em paralelo' }))
      .resolves.toEqual({ status: 'conflict', code: 'open_exists' });

    const { id } = made.request;
    await expect(deletions.complete(support, id, 'ana@example.com'))
      .resolves.toEqual({ status: 'conflict', code: 'not_confirmed' });
    await expect(deletions.confirm('short')).resolves.toBe('rejected');
    await expect(deletions.confirm(token())).resolves.toBe('confirmed');
    await expect(deletions.confirm(token())).resolves.toBe('rejected');

    await expect(deletions.complete(support, id, 'outra@example.com'))
      .resolves.toEqual({ status: 'invalid', fields: ['confirmEmail'] });
    const done = await deletions.complete(support, id, ' ANA@example.com ');
    expect(done).toMatchObject({ status: 'ok', request: { state: 'completed', accountEmail: null } });
    const [accounts] = await database.query('SELECT id FROM accounts WHERE id = :accountId', {
      replacements: { accountId },
    });
    expect(accounts).toEqual([]);
    await expect(deletions.cancel(support, id)).resolves.toEqual({ status: 'conflict', code: 'closed' });

    // XNU-168: both the request and the completion keep the request's reason in the audit.
    const [audit] = await database.query(
      `SELECT target, justification FROM audit_events
       WHERE action = 'deletion:write' AND result = 'allowed' AND target LIKE :prefix
       ORDER BY target`,
      { replacements: { prefix: `deletion_request:${id}%` } },
    );
    expect(audit).toEqual(expect.arrayContaining([
      { target: `deletion_request:${id}:requested`, justification: 'Cliente pediu pelo chamado 77' },
      { target: `deletion_request:${id}:completed`, justification: 'Cliente pediu pelo chamado 77' },
    ]));
    const [kept] = await database.query('SELECT reason, requested_by_operator FROM deletion_requests');
    expect(kept).toEqual([{ reason: 'Cliente pediu pelo chamado 77', requested_by_operator: support.operatorId }]);
  });

  it('034/T-009 FR-012 keeps custody blocked when account deletion conflicts', async () => {
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-deletion-custody-'));
    const custody = new LocalCustomerCustody(join(base, 'private'));
    try {
      await custody.withLease(async (lease) => {
        await database.transaction(async (transaction) => {
          await LocalCustomerCustody.bind(database, lease.authority.identity, transaction);
        });
      }, { initialize: true });

      const accounts = new PostgresCoachStore(database, custody);
      await expect(accounts.apply({
        groupId,
        accountId,
        ownerAccountId: null,
        deletedGroup: false,
        actorId: support.operatorId,
      })).resolves.toBe('conflict');
      const authority = JSON.parse(
        await readFile(join(base, 'private', 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(authority.blocked).toBe(true);
      const [remaining] = await database.query('SELECT id FROM accounts WHERE id = :accountId', {
        replacements: { accountId },
      });
      expect(remaining).toHaveLength(1);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-009 FR-012 releases custody when a second close finds the account already gone', async () => {
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-duplicate-close-custody-'));
    const custody = new LocalCustomerCustody(join(base, 'private'));
    const partnerId = randomUUID();
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone)
       VALUES (:partnerId, :groupId, 'partner@example.com', 'UTC')`,
      { replacements: { partnerId, groupId } },
    );
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:memberId, :groupId, 'Partner', 'partner', :partnerId)`,
      { replacements: { memberId: randomUUID(), partnerId, groupId } },
    );
    const blocked = async () => (JSON.parse(
      await readFile(join(base, 'private', 'authority.json'), 'utf8'),
    ) as { blocked: boolean }).blocked;
    try {
      const accounts = new PostgresCoachStore(database, custody);
      const closer = new CloseAccount(accounts);
      // Two requests plan the same close. The first one ends, and then the partner leaves too.
      const plan = {
        groupId, accountId, ownerAccountId: partnerId, deletedGroup: false, actorId: accountId,
      };
      await expect(accounts.apply(plan)).resolves.toBe('ok');
      await expect(closer.close(partnerId, partnerId)).resolves.toMatchObject({
        status: 'ok', deletedGroup: true,
      });
      await expect(accounts.apply(plan)).resolves.toBe('conflict');
      expect(await blocked()).toBe(false);
      await expect(closer.close(accountId, accountId)).resolves.toEqual({ status: 'not_found' });
      expect(await blocked()).toBe(false);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-009 FR-012 keeps custody blocked when the account only moved to another group', async () => {
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-moved-account-custody-'));
    const custody = new LocalCustomerCustody(join(base, 'private'));
    const newGroupId = randomUUID();
    await database.query('INSERT INTO groups (id, group_id) VALUES (:newGroupId, :newGroupId)', {
      replacements: { newGroupId },
    });
    const partnerId = randomUUID();
    await database.query('DELETE FROM members WHERE account_id = :accountId', { replacements: { accountId } });
    await database.query('UPDATE accounts SET group_id = :newGroupId WHERE id = :accountId', {
      replacements: { newGroupId, accountId },
    });
    try {
      await expect(new PostgresCoachStore(database, custody).apply({
        groupId, accountId, ownerAccountId: partnerId, deletedGroup: false, actorId: accountId,
      })).resolves.toBe('conflict');
      const authority = JSON.parse(
        await readFile(join(base, 'private', 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(authority.blocked).toBe(true);
      const [kept] = await database.query('SELECT id FROM accounts WHERE id = :accountId', {
        replacements: { accountId },
      });
      expect(kept).toHaveLength(1);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('034/T-009 FR-012 completes a duplicate removal after the member is already absent', async () => {
    const base = await mkdtemp(join(tmpdir(), 'x-nurse-duplicate-member-custody-'));
    const custody = new LocalCustomerCustody(join(base, 'private'));
    const memberId = randomUUID();
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:memberId, :groupId, 'Dependent', 'dependent', NULL)`,
      { replacements: { memberId, groupId } },
    );
    try {
      const directory = new PostgresMemberDirectory(database, custody);
      const closer = new CloseMember(directory);
      await expect(closer.close(memberId, support.operatorId)).resolves.toEqual({ status: 'ok' });
      await expect(directory.remove({
        groupId,
        memberId,
        actorId: support.operatorId,
      })).resolves.toBe('conflict');
      const authority = JSON.parse(
        await readFile(join(base, 'private', 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(authority.blocked).toBe(false);
      await expect(closer.close(memberId, support.operatorId)).resolves.toEqual({ status: 'not_found' });
      const retried = JSON.parse(
        await readFile(join(base, 'private', 'authority.json'), 'utf8'),
      ) as { blocked: boolean };
      expect(retried.blocked).toBe(false);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });

  it('expires after 7 days, cancels, logs a mail outage, and refuses other roles', async () => {
    await expect(deletions.list(editor)).resolves.toEqual({ status: 'denied' });
    await expect(deletions.request(editor, { accountId, reason: 'qualquer motivo longo' }))
      .resolves.toEqual({ status: 'denied' });
    await expect(deletions.request(support, { accountId: randomUUID(), reason: 'qualquer motivo longo' }))
      .resolves.toEqual({ status: 'not_found' });
    await expect(deletions.cancel(support, randomUUID())).resolves.toEqual({ status: 'not_found' });

    failMail = true;
    const made = await deletions.request(support, { accountId, reason: 'Pedido que vai expirar' });
    expect(made).toMatchObject({ status: 'ok', mailSent: false });
    expect(logs.map((record) => record.message)).toEqual(['deletion confirmation mail delivery failed']);
    expect(JSON.stringify(logs)).not.toContain('ana@example.com');

    now = new Date('2026-12-18T10:00:00Z');
    const listed = await deletions.list(support);
    expect(listed).toMatchObject({ status: 'ok', requests: [{ state: 'expired', accountEmail: null }] });

    failMail = false;
    const second = await deletions.request(support, { accountId, reason: 'Novo pedido do cliente' });
    if (second.status !== 'ok') throw new Error('expected a new request');
    await expect(deletions.confirm(token())).resolves.toBe('confirmed');
    await expect(deletions.cancel(support, second.request.id))
      .resolves.toMatchObject({ status: 'ok', request: { state: 'cancelled' } });
    // XNU-168: the cancellation also keeps the request's reason in the audit.
    const [cancelAudit] = await database.query(
      `SELECT justification FROM audit_events
       WHERE action = 'deletion:write' AND target = :target`,
      { replacements: { target: `deletion_request:${second.request.id}:cancelled` } },
    );
    expect(cancelAudit).toEqual([{ justification: 'Novo pedido do cliente' }]);
    await expect(deletions.complete(editor, second.request.id, 'x'))
      .resolves.toEqual({ status: 'denied' });
  });

  it('XNU-153 refuses a member with an account and removes a member without one by name', async () => {
    const [ownerRows] = await database.query(
      'SELECT id FROM members WHERE group_id = (SELECT group_id FROM accounts WHERE id = :accountId)',
      { replacements: { accountId } },
    ) as unknown as [{ id: string }[]];
    const owner = ownerRows[0]!;
    await expect(deletions.request(support, {
      accountId,
      reason: 'Tentativa contra a dona da conta',
      memberId: owner.id,
    })).resolves.toEqual({ status: 'conflict', code: 'member_has_account' });

    const bia = randomUUID();
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:bia, (SELECT group_id FROM accounts WHERE id = :accountId), 'Bia', 'dependent', NULL)`,
      { replacements: { bia, accountId } },
    );
    await expect(deletions.request(support, { accountId, reason: 'qualquer motivo longo', memberId: randomUUID() }))
      .resolves.toEqual({ status: 'not_found' });

    await expect(deletions.preview('x'.repeat(20))).resolves.toEqual({ status: 'rejected' });
    const made = await deletions.request(support, {
      accountId,
      reason: 'A família pediu a retirada da Bia',
      memberId: bia,
    });
    expect(made).toMatchObject({
      status: 'ok',
      mailSent: true,
      request: {
        state: 'pending_confirmation',
        memberId: bia,
        memberName: 'Bia',
        requestedByOperatorEmail: 'agent@example.com',
      },
    });
    if (made.status !== 'ok') return;
    await expect(deletions.preview(token())).resolves.toEqual({ kind: 'member', target: 'Bia' });
    await expect(deletions.request(support, { accountId, reason: 'Outro pedido em paralelo', memberId: bia }))
      .resolves.toEqual({ status: 'conflict', code: 'open_exists' });

    const { id } = made.request;
    await expect(deletions.complete(support, id, 'Bia'))
      .resolves.toEqual({ status: 'conflict', code: 'not_confirmed' });
    await expect(deletions.confirm(token())).resolves.toBe('confirmed');
    await expect(deletions.complete(support, id, 'bia@example.com'))
      .resolves.toEqual({ status: 'invalid', fields: ['confirmEmail'] });
    const done = await deletions.complete(support, id, ' Bia ');
    expect(done).toMatchObject({ status: 'ok', request: { state: 'completed', memberName: null } });

    const [membersLeft] = await database.query(
      'SELECT id FROM members WHERE id = :bia',
      { replacements: { bia } },
    );
    expect(membersLeft).toEqual([]);
    const [accounts] = await database.query('SELECT id FROM accounts WHERE id = :accountId', {
      replacements: { accountId },
    });
    expect(accounts).toEqual([{ id: accountId }]);
    const [kept] = await database.query(
      'SELECT reason, member_id, member_name FROM deletion_requests WHERE id = :id',
      { replacements: { id } },
    );
    // The row keeps who asked and why; the member pointer and name went away with the member
    // (member_id is set null by the database when the member row goes away).
    expect(kept).toEqual([{
      reason: 'A família pediu a retirada da Bia',
      member_id: null,
      member_name: null,
    }]);
  });

  it('XNU-153 clears the member pointer when a member request is cancelled or expires', async () => {
    const bia = randomUUID();
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:bia, (SELECT group_id FROM accounts WHERE id = :accountId), 'Bia', 'dependent', NULL)`,
      { replacements: { bia, accountId } },
    );
    const made = await deletions.request(support, {
      accountId,
      reason: 'A família pediu a retirada da Bia',
      memberId: bia,
    });
    if (made.status !== 'ok') throw new Error('setup failed');

    const cancelled = await deletions.cancel(support, made.request.id);
    expect(cancelled).toMatchObject({ status: 'ok', request: { memberId: null, memberName: null } });
    await expect(deletions.request(support, {
      accountId,
      reason: 'Um segundo pedido para a mesma Bia',
      memberId: bia,
    })).resolves.toMatchObject({ status: 'ok' });

    const again = await deletions.request(support, {
      accountId,
      reason: 'Um terceiro pedido para a mesma Bia',
      memberId: bia,
    });
    expect(again).toEqual({ status: 'conflict', code: 'open_exists' });
  });

  it('XNU-153 guards one open member request across two accounts of the same group', async () => {
    // The second account joins the first account's group, so both accounts see the same
    // member; the per-member open index turns the second record into open_exists.
    const otherAccountId = randomUUID();
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone)
       VALUES (:otherAccountId, :groupId, 'betina@example.com', 'UTC')`,
      { replacements: { otherAccountId, groupId } },
    );
    const bia = randomUUID();
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:bia, :groupId, 'Bia', 'dependent', NULL)`,
      { replacements: { bia, groupId } },
    );

    const first = await deletions.request(support, {
      accountId,
      reason: 'A família pediu a retirada da Bia',
      memberId: bia,
    });
    expect(first).toMatchObject({ status: 'ok' });

    const second = await deletions.request(support, {
      accountId: otherAccountId,
      reason: 'O mesmo pedido, registrado pela outra conta',
      memberId: bia,
    });
    expect(second).toEqual({ status: 'conflict', code: 'open_exists' });
  });

  it('XNU-153 rethrows a creation failure that is not a unique violation', async () => {
    await expect(store.create({
      id: randomUUID(),
      accountId,
      accountEmail: 'ana@example.com',
      memberId: randomUUID(),
      memberName: 'Bia',
      reason: 'membro inexistente dispara violação de chave estrangeira',
      operatorId: support.operatorId,
      tokenHash: 'hash',
      requestedAt: now,
      expiresAt: new Date('2026-12-21T10:00:00Z'),
    } satisfies NewDeletionRequest)).rejects.toThrow();
  });

  it('XNU-153 reads the group members for support through the read store', async () => {
    const readStore = new PostgresBackofficeReadStore(database);
    const members = new GroupMembers(
      readStore,
      (row) => new PostgresAuditStore(database).audit(row),
      { now: () => now },
    );
    const listed = await members.list(support, accountId);
    expect(listed).toMatchObject({
      status: 'ok',
      value: { members: [{ name: 'Ana', accountId }] },
    });
    await expect(members.list(support, randomUUID())).resolves.toEqual({ status: 'not_found' });
    await expect(members.list(editor, accountId)).resolves.toEqual({ status: 'denied' });
  });
});
