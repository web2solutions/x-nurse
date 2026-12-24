import {
  AccountSupport, CustomerRecovery, CustomerSignUp, type AuthPorts, type OperatorContext,
} from '@x-nurse/application';
import type { OperationalLog } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import HmacAccessIssuer from './access-issuer';
import ArgonHasher from './argon-hasher';
import { bundledBreachedPasswords } from './breached-passwords';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuditStore from './postgres-audit-store';
import PostgresAuthStore from './postgres-auth-store';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

const support: OperatorContext = {
  operatorId: '00000000-0000-4000-8000-0000000000aa', roles: ['support'], origin: 'test',
};
const editor: OperatorContext = { ...support, roles: ['catalog editor'] };

// 003/FR-014 (T-112): support resends the confirmation link and sends a recovery link on a real
// Postgres engine. Support never handles a password; the customer follows the mailed link.
describe('account support mail on Postgres (003/FR-014)', () => {
  let database: Sequelize;
  let now: Date;
  let mail: { kind: string; to: string; link: string }[];
  let logs: OperationalLog[];
  let failMail: boolean;
  let ports: AuthPorts;
  let accounts: AccountSupport;

  const tokenFrom = (link: string) => link.split('#')[1]!;
  const idOf = async (email: string) => {
    const account = await new PostgresAuthStore(database).findAccountByEmail(email);
    return account!.id;
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:id, 'agent@example.com', 'x', ARRAY['support'])`,
      { replacements: { id: support.operatorId } },
    );
    now = new Date('2026-12-11T10:00:00Z');
    mail = [];
    logs = [];
    failMail = false;
    const send = (kind: string) => async (to: string, link: string) => {
      if (failMail) {
        throw new Error('mail down');
      }
      mail.push({ kind, to, link });
    };
    ports = {
      store: new PostgresAuthStore(database),
      clock: { now: () => now },
      ids: new UuidSource(),
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: new HmacAccessIssuer('test-only-access-secret-0123456789abcdef', 'app'),
      mailer: {
        sendConfirmation: send('confirmation'),
        sendRecovery: send('recovery'),
        sendPasswordChangedNotice: async () => {},
        sendEmailChangeConfirmation: async () => {},
        sendEmailChangedNotice: async () => {},
        sendSecondFactorNotice: async () => {},
      },
      links: {
        confirmation: (token) => `http://app.test/confirmar#${token}`,
        recovery: (token) => `http://app.test/recuperar-senha#${token}`,
        emailChange: (token) => `http://app.test/confirmar-email#${token}`,
      },
      logs: { write: (record) => { logs.push(record); } },
      breached: bundledBreachedPasswords(),
    };
    const audit = new PostgresAuditStore(database);
    accounts = new AccountSupport(ports, (row) => audit.audit(row));
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('resends a working confirmation link, and refuses once the e-mail is confirmed', async () => {
    const signUp = new CustomerSignUp(ports);
    await signUp.register({ email: 'ana@example.com', password: 'correct horse battery', timeZone: 'UTC' });
    const id = await idOf('ana@example.com');
    mail = [];

    await expect(accounts.resendConfirmation(support, id)).resolves.toEqual({ status: 'sent', mailSent: true });
    expect(mail).toEqual([expect.objectContaining({ kind: 'confirmation', to: 'ana@example.com' })]);
    await expect(signUp.confirm(tokenFrom(mail[0]!.link))).resolves.toBe('confirmed');
    await expect(accounts.resendConfirmation(support, id))
      .resolves.toEqual({ status: 'conflict', code: 'already_confirmed' });

    const [rows] = await database.query(
      "SELECT action, target, result FROM audit_events WHERE action = 'accounts:support'",
    );
    expect(rows).toEqual([
      { action: 'accounts:support', target: `account:${id}`, result: 'allowed' },
      { action: 'accounts:support', target: `account:${id}`, result: 'allowed' },
    ]);
  });

  it('sends a recovery link that sets a new password; support never handles it', async () => {
    const signUp = new CustomerSignUp(ports);
    await signUp.register({ email: 'bia@example.com', password: 'correct horse battery', timeZone: 'UTC' });
    const id = await idOf('bia@example.com');
    mail = [];
    await expect(accounts.sendRecovery(support, id)).resolves.toEqual({ status: 'sent', mailSent: true });
    expect(mail[0]).toMatchObject({ kind: 'recovery', to: 'bia@example.com' });
    await expect(new CustomerRecovery(ports).reset({
      token: tokenFrom(mail[0]!.link), password: 'another long passphrase',
    })).resolves.toEqual({ status: 'reset' });
  });

  it('refuses other roles, unknown accounts and accounts without a password, and logs mail outages', async () => {
    await expect(accounts.sendRecovery(editor, '00000000-0000-4000-8000-000000000001'))
      .resolves.toEqual({ status: 'denied' });
    await expect(accounts.resendConfirmation(editor, '00000000-0000-4000-8000-000000000001'))
      .resolves.toEqual({ status: 'denied' });
    await expect(accounts.sendRecovery(support, '00000000-0000-4000-8000-000000000001'))
      .resolves.toEqual({ status: 'not_found' });
    await expect(accounts.resendConfirmation(support, '00000000-0000-4000-8000-000000000001'))
      .resolves.toEqual({ status: 'not_found' });

    const signUp = new CustomerSignUp(ports);
    await signUp.register({ email: 'cai@example.com', password: 'correct horse battery', timeZone: 'UTC' });
    const id = await idOf('cai@example.com');
    await database.query('DELETE FROM account_credentials WHERE account_id = :id', { replacements: { id } });
    await expect(accounts.sendRecovery(support, id))
      .resolves.toEqual({ status: 'conflict', code: 'no_password' });

    failMail = true;
    await expect(accounts.resendConfirmation(support, id)).resolves.toEqual({ status: 'sent', mailSent: false });
    expect(logs.map((record) => record.message)).toContain('support confirmation mail delivery failed');
    expect(JSON.stringify(logs)).not.toContain('cai@example.com');
  });
});
