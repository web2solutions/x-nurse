import { randomUUID } from 'node:crypto';
import {
  CloseAccount, DeletionRequests, type OperatorContext,
} from '@x-nurse/application';
import type { OperationalLog } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresCoachStore from './postgres-coach-store';
import PostgresDeletionStore from './postgres-deletion-store';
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
  let accountId: string;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-11T10:00:00Z');
    mail = [];
    logs = [];
    failMail = false;
    accountId = randomUUID();
    const groupId = randomUUID();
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
    deletions = new DeletionRequests({
      store: new PostgresDeletionStore(database),
      closer: new CloseAccount(new PostgresCoachStore(database)),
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

    const [audit] = await database.query(
      `SELECT target FROM audit_events WHERE action = 'deletion:write' AND result = 'allowed'
        AND target LIKE :prefix ORDER BY target`,
      { replacements: { prefix: `deletion_request:${id}%` } },
    );
    expect(audit).toEqual(expect.arrayContaining([
      { target: `deletion_request:${id}:requested` },
      { target: `deletion_request:${id}:completed` },
    ]));
    const [kept] = await database.query('SELECT reason, requested_by_operator FROM deletion_requests');
    expect(kept).toEqual([{ reason: 'Cliente pediu pelo chamado 77', requested_by_operator: support.operatorId }]);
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
    await expect(deletions.complete(editor, second.request.id, 'x'))
      .resolves.toEqual({ status: 'denied' });
  });
});
