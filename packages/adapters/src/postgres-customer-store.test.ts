import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { PasswordPolicy, RegisterCustomer, SignInCustomer } from '@x-nurse/application';
import type { CustomerAccount, StoredToken } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  describe, expect, it,
} from 'vitest';
import BreachedPasswordFile from './breached-passwords';
import ConfirmationOutbox from './confirmation-outbox';
import CustomerConnection from './customer-connection';
import DatabaseRole from './database-role';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp } from './migrate';
import { hashPassword, verifyPassword } from './passwords';
import PostgresCustomerStore from './postgres-customer-store';
import StoredInstant from './stored-instant';

const migrations = new URL('../migrations/', import.meta.url);
const passwordList = new URL('../data/breached-passwords.txt', import.meta.url);

const account: CustomerAccount = {
  id: '11111111-1111-4111-8111-111111111111',
  groupId: '22222222-2222-4222-8222-222222222222',
  email: 'ana@example.com',
  passwordHash: 'hash:secret',
  emailConfirmed: false,
  googleSubject: null,
  timeZone: 'America/Sao_Paulo',
  confirmationMode: 'manual',
};

function otherAccount(): CustomerAccount {
  return {
    ...account,
    id: '33333333-3333-4333-8333-333333333333',
    groupId: '44444444-4444-4444-8444-444444444444',
    email: 'bia@example.com',
    googleSubject: 'google-bia',
    emailConfirmed: true,
  };
}

describe('stored instants', () => {
  const instants = new StoredInstant();

  it('reads a date, a string, and a number, and refuses junk', () => {
    const date = new Date('2026-12-06T12:00:00.000Z');
    expect(instants.read(date).toISOString()).toBe(date.toISOString());
    expect(instants.read(date.toISOString()).toISOString()).toBe(date.toISOString());
    expect(instants.read(date.getTime()).toISOString()).toBe(date.toISOString());
    expect(() => instants.read(new Date('nope'))).toThrow('Stored instant is invalid');
    expect(() => instants.read('nope')).toThrow('Stored instant is invalid');
    expect(() => instants.read({})).toThrow('Stored instant is invalid');
  });
});

describe('breached passwords', () => {
  it('loads the offline list and ignores blank lines', () => {
    const list = new BreachedPasswordFile(fileURLToPath(passwordList));
    expect(list.count()).toBeGreaterThanOrEqual(97000);
    expect(list.contains('password1234')).toBe(true);
    expect(list.contains('correct horse battery staple')).toBe(false);
    const sample = new BreachedPasswordFile(fileURLToPath(
      new URL('./breached-passwords.sample.txt', import.meta.url),
    ));
    expect(sample.count()).toBe(1);
    expect(sample.contains('sample-password')).toBe(true);
    expect(sample.contains('# comment')).toBe(false);
  });
});

describe('database role', () => {
  it('accepts only app_customer without bypass', async () => {
    const lookup = (rows: unknown): Pick<Sequelize, 'query'> => ({
      query: async () => [rows],
    }) as unknown as Pick<Sequelize, 'query'>;
    await expect(new DatabaseRole(lookup([{
      role_name: 'app_customer',
      rolsuper: false,
      rolbypassrls: false,
    }])).assertCustomerRole()).resolves.toBeUndefined();
    await expect(new DatabaseRole(lookup([])).assertCustomerRole()).rejects.toThrow(
      'Database role is missing',
    );
    await expect(new DatabaseRole(lookup([{
      role_name: 'app_customer',
      rolsuper: 't',
      rolbypassrls: false,
    }])).assertCustomerRole()).rejects.toThrow(
      'API database role must be app_customer without bypass',
    );
    await expect(new DatabaseRole(lookup([{
      role_name: 'postgres',
      rolsuper: false,
      rolbypassrls: 1,
    }])).assertCustomerRole()).rejects.toThrow(
      'API database role must be app_customer without bypass',
    );
    await expect(new DatabaseRole(lookup('nope')).assertCustomerRole()).rejects.toThrow(
      'Database role is missing',
    );
  });
});

describe('postgres customer store', () => {
  it('stores an account the registration can read back, and not a canned id', async () => {
    const sequelize = await dryRunDatabase();
    try {
      await migrateUp(sequelize, migrations);
      const [roles] = await sequelize.query(
        `SELECT rolname, rolsuper, rolbypassrls
         FROM pg_roles WHERE rolname = 'app_customer'`,
      );
      const role = (roles as { rolsuper: unknown; rolbypassrls: unknown }[])[0];
      expect(role?.rolsuper === true || role?.rolsuper === 't' || role?.rolsuper === 'true').toBe(false);
      expect(role?.rolbypassrls === true || role?.rolbypassrls === 't').toBe(false);

      const connection = new CustomerConnection(sequelize);
      const store = new PostgresCustomerStore(connection);
      const outbox = new ConfirmationOutbox(connection);
      const policy = new PasswordPolicy(new BreachedPasswordFile(fileURLToPath(passwordList)));
      const password = 'correct horse battery';
      let sequence = 0;
      const ids = ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'];
      const registration = new RegisterCustomer({
        store,
        clock: { now: () => new Date('2026-12-06T12:00:00.000Z') },
        ids: {
          next: () => {
            const value = ids[sequence];
            sequence += 1;
            if (!value) {
              return randomUUID();
            }
            return value;
          },
        },
        hashPassword,
        verifyPassword,
        hashToken: (token: string) => token,
        newToken: () => 'raw-token',
        signAccess: () => 'access',
        mailer: outbox,
        google: { verify: async () => null },
        links: {
          confirmation: (token: string) => `/confirmar?token=${token}`,
          recovery: (token: string) => `/recuperar?token=${token}`,
        },
      }, store, policy);

      const created = await registration.execute({
        email: 'Ana@Example.com',
        password,
        displayName: 'Ana',
        timeZone: 'America/Sao_Paulo',
      });
      if (created.status !== 'ready') {
        throw new Error('expected the stored account');
      }
      expect(created.account.accountId).toBe(ids[0]);
      expect(created.account.accountId).not.toBe('account-1');
      expect(created.account.email).toBe('ana@example.com');
      expect(created.account.displayName).toBe('Ana');

      const [rows] = await sequelize.query(
        'SELECT id, email, display_name, password_hash FROM accounts WHERE email = :email',
        { replacements: { email: 'ana@example.com' } },
      );
      const stored = (rows as { id: string; password_hash: string; display_name: string }[])[0];
      expect(stored?.id).toBe(created.account.accountId);
      expect(stored?.display_name).toBe('Ana');
      expect(stored?.password_hash).not.toBe(password);
      expect(await verifyPassword(stored?.password_hash ?? '', password)).toBe(true);

      const [mail] = await sequelize.query(
        'SELECT recipient, kind FROM mail_outbox',
      );
      const message = JSON.stringify(mail);
      expect(message).toContain('ana@example.com');
      expect(message).not.toContain('raw-token');

      const pending = await new SignInCustomer({
        store,
        clock: { now: () => new Date('2026-12-06T12:00:00.000Z') },
        ids: { next: () => randomUUID() },
        hashPassword,
        verifyPassword,
        hashToken: (token: string) => token,
        newToken: () => 'other-token',
        signAccess: () => 'access',
        mailer: outbox,
        google: { verify: async () => null },
        links: {
          confirmation: (token: string) => `/confirmar?token=${token}`,
          recovery: (token: string) => `/recuperar?token=${token}`,
        },
      }, store).execute({ email: 'ana@example.com', password });
      expect(pending).toMatchObject({
        status: 'ready',
        account: { accountId: ids[0], status: 'confirmation_required' },
      });

      await store.createAccount(otherAccount());
      expect((await store.findAccountByEmail('bia@example.com'))?.id).toBe(otherAccount().id);
      expect((await store.findAccountById(otherAccount().id))?.emailConfirmed).toBe(true);
      expect((await store.findAccountByGoogleSubject('google-bia'))?.email).toBe('bia@example.com');
      expect(await store.findAccountByEmail('missing@example.com')).toBeNull();
      expect(await store.readPublicByEmail('bia@example.com')).toBeNull();

      await store.saveAccount({ ...otherAccount(), emailConfirmed: false, passwordHash: 'hash:next' });
      expect((await store.findAccountById(otherAccount().id))?.passwordHash).toBe('hash:next');
      await expect(store.saveAccount({
        ...otherAccount(),
        id: '55555555-5555-4555-8555-555555555555',
      })).rejects.toThrow('Account was not stored');
      await expect(store.saveDisplayName(otherAccount().id, '   ')).rejects.toThrow(
        'Display name is required',
      );
      await expect(store.saveDisplayName(
        '55555555-5555-4555-8555-555555555555',
        'Bia',
      )).rejects.toThrow('Account was not stored');

      const token: StoredToken = {
        hash: 'token-hash',
        accountId: account.id,
        kind: 'confirmation',
        expiresAt: new Date('2026-12-07T00:00:00.000Z'),
      };
      await store.saveToken(token);
      const found = await store.findToken('token-hash', 'confirmation');
      expect(found?.accountId).toBe(account.id);
      expect(found?.expiresAt.toISOString()).toBe('2026-12-07T00:00:00.000Z');
      expect(await store.findToken('missing', 'confirmation')).toBeNull();
      await store.saveToken({ ...token, hash: 'refresh-hash', kind: 'refresh' });
      await store.deleteToken('token-hash');
      expect(await store.findToken('token-hash', 'confirmation')).toBeNull();
      await store.deleteTokensForAccount(account.id, 'refresh');
      expect(await store.findToken('refresh-hash', 'refresh')).toBeNull();

      await expect(outbox.sendConfirmation('ana@example.com', 'missing')).rejects.toThrow(
        'Confirmation link is missing',
      );
      await outbox.sendRecovery('ana@example.com', '/recuperar?token=recovery-secret');
      const [recovery] = await sequelize.query(
        "SELECT kind FROM mail_outbox WHERE kind = 'recovery'",
      );
      expect((recovery as { kind: string }[]).length).toBe(1);

      await sequelize.query(
        "UPDATE accounts SET confirmation_mode = 'other' WHERE id = :id",
        { replacements: { id: otherAccount().id } },
      );
      await expect(store.findAccountById(otherAccount().id)).rejects.toThrow(
        'Stored account is incomplete',
      );
      const [groupRows] = await sequelize.query(
        'SELECT group_id FROM accounts WHERE id = :id',
        { replacements: { id: created.account.accountId } },
      );
      const groupId = (groupRows as { group_id: string }[])[0]?.group_id;
      if (!groupId) {
        throw new Error('expected the stored group');
      }
      await sequelize.query(
        "SELECT set_config('app.group_id', :groupId, false)",
        { replacements: { groupId } },
      );
      await sequelize.query('DELETE FROM groups WHERE id = :id', {
        replacements: { id: groupId },
      });
      await expect(store.saveDisplayName(created.account.accountId, 'Ana again')).rejects.toThrow(
        'Group name was not stored',
      );
    } finally {
      await sequelize.close();
    }
  });
});
