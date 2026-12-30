import { randomUUID } from 'node:crypto';
import {
  CustomerRecovery, CustomerSessions, CustomerSignUp, type AuthPorts,
} from '@x-nurse/application';
import type { OperationalLog } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import HmacAccessIssuer from './access-issuer';
import { authorizeAccess } from './access-token';
import ArgonHasher from './argon-hasher';
import { bundledBreachedPasswords } from './breached-passwords';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAuthStore from './postgres-auth-store';
import RandomTokens from './random-tokens';
import UuidSource from './uuid-source';

const secret = 'test-only-access-secret-0123456789abcdef';
const day = 24 * 60 * 60 * 1000;

describe('customer auth on Postgres (S1, 002/FR-026, FR-027, FR-030)', () => {
  let database: Sequelize;
  let now: Date;
  let mail: { to: string; link: string }[];
  let notices: string[];
  let logs: OperationalLog[];
  let ports: AuthPorts;
  let signUp: CustomerSignUp;
  let sessions: CustomerSessions;
  let recovery: CustomerRecovery;

  const tokenFrom = (link: string) => link.split('#')[1]!;
  const register = (email = 'Ana@Example.com', password = 'correct horse battery') => signUp.register({
    email, password, timeZone: 'America/Sao_Paulo',
  });

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-07T10:00:00Z');
    mail = [];
    notices = [];
    logs = [];
    ports = {
      store: new PostgresAuthStore(database),
      clock: { now: () => now },
      ids: new UuidSource(),
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: new HmacAccessIssuer(secret, 'app'),
      mailer: {
        sendConfirmation: async (to, link) => { mail.push({ to, link }); },
        sendRecovery: async (to, link) => { mail.push({ to, link }); },
        sendPasswordChangedNotice: async (to) => { notices.push(to); },
        sendEmailChangeConfirmation: async (to, link) => { mail.push({ to, link }); },
        sendEmailChangedNotice: async (to) => { notices.push(to); },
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
    signUp = new CustomerSignUp(ports);
    sessions = new CustomerSessions(ports, signUp);
    recovery = new CustomerRecovery(ports);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('signs up, confirms by e-mail, signs in, and reads the profile', async () => {
    await expect(register()).resolves.toEqual({ status: 'confirmation_required' });
    expect(mail).toHaveLength(1);
    expect(mail[0]!.to).toBe('ana@example.com');

    const early = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    expect(early).toEqual({ status: 'confirmation_required' });
    expect(mail).toHaveLength(2);

    await expect(signUp.confirm(tokenFrom(mail[0]!.link))).resolves.toBe('confirmed');
    await expect(signUp.confirm(tokenFrom(mail[0]!.link))).resolves.toBe('rejected');

    const signed = await sessions.signIn({ email: ' ANA@example.com ', password: 'correct horse battery', userAgent: 'ua' });
    expect(signed.status).toBe('signed_in');
    if (signed.status !== 'signed_in') return;
    const access = authorizeAccess(signed.accessToken, 'app', secret, now);
    expect(access.status).toBe('authorized');
    if (access.status !== 'authorized') return;
    await expect(sessions.profile(access.accountId)).resolves.toEqual({
      email: 'ana@example.com', hasPassword: true, googleLinked: false,
    });
    expect(signed.refreshExpiresAt).toEqual(new Date(now.getTime() + 7 * day));

    const [hashes] = await database.query('SELECT password_hash, refresh_hash FROM account_credentials, sessions');
    expect(JSON.stringify(hashes)).not.toContain('correct horse battery');
    expect(JSON.stringify(hashes)).not.toContain(signed.refreshToken);
  });

  it('seeds the three routine windows of the group at sign-up (001/FR-038)', async () => {
    await register();
    const [rows] = await database.query(
      'SELECT name, starts_at, ends_at, position FROM routine_windows ORDER BY position',
    );
    expect(rows).toEqual([
      {
        name: 'Manhã', starts_at: '00:00', ends_at: '12:00', position: 0,
      },
      {
        name: 'Tarde', starts_at: '12:00', ends_at: '18:00', position: 1,
      },
      {
        name: 'Noite', starts_at: '18:00', ends_at: '24:00', position: 2,
      },
    ]);
  });

  it('answers sign-up the same way for a taken address and refuses bad input', async () => {
    await register();
    await expect(register('ana@example.com', 'another long password')).resolves.toEqual({ status: 'confirmation_required' });
    expect(mail).toHaveLength(1);
    await expect(signUp.register({ email: 'nope', password: 'short', timeZone: 'Mars/Base' })).resolves.toEqual({
      status: 'invalid', fields: ['email', 'password', 'timeZone'],
    });
    await expect(signUp.confirm('')).resolves.toBe('rejected');
  });

  it('rejects a wrong password and an unknown address the same way', async () => {
    await register();
    await expect(sessions.signIn({ email: 'ana@example.com', password: 'wrong password here', userAgent: '' }))
      .resolves.toEqual({ status: 'rejected' });
    await expect(sessions.signIn({ email: 'nobody@example.com', password: 'wrong password here', userAgent: '' }))
      .resolves.toEqual({ status: 'rejected' });
  });

  it('renews by replacing the credential and ends the sign-in on reuse', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const first = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (first.status !== 'signed_in') throw new Error('sign-in failed');

    now = new Date(now.getTime() + day);
    const second = await sessions.renew(first.refreshToken, 'ua');
    expect(second.status).toBe('signed_in');
    if (second.status !== 'signed_in') return;
    expect(second.refreshToken).not.toBe(first.refreshToken);

    await expect(sessions.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'reused', accountId: expect.any(String) });
    await expect(sessions.renew(second.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });
    await expect(sessions.renew('unknown', 'ua')).resolves.toEqual({ status: 'rejected' });
  });

  it('peeks a live session without rotating it, and refuses a missing or spent credential (005/FR-033)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const first = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (first.status !== 'signed_in') throw new Error('sign-in failed');

    await expect(sessions.peek(first.refreshToken)).resolves.toEqual({ email: 'ana@example.com' });
    await expect(sessions.peek('unknown')).resolves.toBeNull();

    const second = await sessions.renew(first.refreshToken, 'ua');
    expect(second.status).toBe('signed_in');
    if (second.status !== 'signed_in') return;
    await expect(sessions.peek(first.refreshToken)).resolves.toBeNull();
    await expect(sessions.peek(second.refreshToken)).resolves.toEqual({ email: 'ana@example.com' });

    now = new Date(now.getTime() + 7 * day);
    await expect(sessions.peek(second.refreshToken)).resolves.toBeNull();
  });

  it('ends a session after 7 idle days and on sign-out', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const first = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    const other = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (first.status !== 'signed_in' || other.status !== 'signed_in') throw new Error('sign-in failed');

    await sessions.signOut(other.refreshToken);
    await sessions.signOut('unknown');
    await expect(sessions.renew(other.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });

    now = new Date(now.getTime() + 7 * day);
    await expect(sessions.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });
  });

  it('refuses change-password without a renewable session and keeps the old password (002/FR-029, FR-030)', async () => {
    await register();
    const accountRows = await database.query('SELECT id FROM accounts');
    const accountId = (accountRows[0] as { id: string }[])[0]!.id;
    // Unconfirmed and unknown accounts both fall outside the customer context (002/FR-026).
    await expect(sessions.customer(accountId)).resolves.toBeNull();
    await expect(sessions.customer('00000000-0000-4000-8000-000000000099')).resolves.toBeNull();

    await signUp.confirm(tokenFrom(mail[0]!.link));
    await expect(sessions.customer(accountId)).resolves.toMatchObject({ accountId });

    const unknown = await sessions.changePassword('unknown-refresh-token', 'correct horse battery', 'a brand new passphrase');
    expect(unknown).toEqual({ status: 'rejected' });

    const idle = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (idle.status !== 'signed_in') throw new Error('sign-in failed');
    now = new Date(now.getTime() + 7 * day);
    await expect(sessions.changePassword(idle.refreshToken, 'correct horse battery', 'a brand new passphrase')).resolves.toEqual({ status: 'rejected' });
    now = new Date(now.getTime() - 7 * day);

    const signedOut = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (signedOut.status !== 'signed_in') throw new Error('sign-in failed');
    await sessions.signOut(signedOut.refreshToken);
    await expect(sessions.changePassword(signedOut.refreshToken, 'correct horse battery', 'a brand new passphrase')).resolves.toEqual({ status: 'rejected' });

    const rotated = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (rotated.status !== 'signed_in') throw new Error('sign-in failed');
    const next = await sessions.renew(rotated.refreshToken, 'ua');
    if (next.status !== 'signed_in') throw new Error('renew failed');
    await expect(sessions.changePassword(rotated.refreshToken, 'correct horse battery', 'a brand new passphrase')).resolves.toEqual({ status: 'rejected' });
    // A rejected change-password never revokes the family of a replaced or other session.
    await expect(sessions.renew(next.refreshToken, 'ua')).resolves.toMatchObject({ status: 'signed_in' });

    expect(notices).toEqual([]);
    await expect(sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' }))
      .resolves.toMatchObject({ status: 'signed_in' });
    await expect(sessions.signIn({ email: 'ana@example.com', password: 'a brand new passphrase', userAgent: 'ua' }))
      .resolves.toEqual({ status: 'rejected' });
  });

  it('changes the password and only logs a failed notice delivery (002/FR-028, FR-030, AC-030.1)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const current = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'desktop' });
    const phone = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'phone' });
    if (current.status !== 'signed_in' || phone.status !== 'signed_in') throw new Error('sign-in failed');

    const failingMailer = {
      ...ports.mailer,
      sendPasswordChangedNotice: async () => { throw new Error('smtp down'); },
    };
    const failing = new CustomerSessions({ ...ports, mailer: failingMailer }, signUp);
    await expect(failing.changePassword(current.refreshToken, 'correct horse battery', 'a brand new passphrase')).resolves.toEqual({ status: 'changed' });

    // FR-028: the password change stands, the lost notice is logged, and neither the
    // addresses nor the passwords leak into the operational log.
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ message: 'password-changed notice delivery failed' });
    expect(JSON.stringify(logs)).not.toContain('ana@example.com');
    expect(JSON.stringify(logs)).not.toContain('brand new passphrase');

    // AC-030.1: the keep family survives and every other family is dead, mail outage or not.
    await expect(sessions.renew(current.refreshToken, 'desktop')).resolves.toMatchObject({ status: 'signed_in' });
    await expect(sessions.renew(phone.refreshToken, 'phone')).resolves.toEqual({ status: 'rejected' });
    await expect(sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' }))
      .resolves.toEqual({ status: 'rejected' });
    await expect(sessions.signIn({ email: 'ana@example.com', password: 'a brand new passphrase', userAgent: 'ua' }))
      .resolves.toMatchObject({ status: 'signed_in' });
  });

  it('treats a lost renewal race as reuse', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const first = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (first.status !== 'signed_in') throw new Error('sign-in failed');
    const store = ports.store as PostgresAuthStore;
    const racing = new CustomerSessions({
      ...ports,
      store: Object.assign(Object.create(store) as PostgresAuthStore, {
        rotateSession: async () => false,
        findSessionByRefresh: (hash: string) => store.findSessionByRefresh(hash),
        findAccountById: (id: string) => store.findAccountById(id),
        revokeFamily: (family: string, at: Date) => store.revokeFamily(family, at),
      }),
    }, signUp);
    await expect(racing.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'reused', accountId: expect.any(String) });
    await expect(sessions.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });
  });

  it('refuses breached passwords at sign-up and recovery and keeps the account unchanged (002/FR-027, AC-027.1)', async () => {
    // 'qwerty123456' has 12 characters, so the length rule passes and the refusal can only
    // come from the offline breached list shipped with the API.
    await expect(signUp.register({ email: 'ana@example.com', password: 'qwerty123456', timeZone: 'America/Sao_Paulo' }))
      .resolves.toEqual({ status: 'breached' });
    expect(mail).toHaveLength(0);
    await expect(sessions.signIn({ email: 'ana@example.com', password: 'qwerty123456', userAgent: 'ua' }))
      .resolves.toEqual({ status: 'rejected' });

    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    await recovery.request('ana@example.com');
    const token = tokenFrom(mail[1]!.link);
    await expect(recovery.reset({ token, password: 'qwerty123456' })).resolves.toEqual({ status: 'breached' });
    // The refused reset changed nothing: the token is still valid for its single use and the
    // old password still signs in.
    expect(notices).toEqual([]);
    const signed = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    expect(signed.status).toBe('signed_in');
    await expect(recovery.reset({ token, password: 'a brand new passphrase' })).resolves.toEqual({ status: 'reset' });
    expect(notices).toEqual(['ana@example.com']);
  });

  it('recovers the password once, ends every session, and sends the notice (002/FR-004, FR-028, FR-030)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const first = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    const other = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    if (first.status !== 'signed_in' || other.status !== 'signed_in') throw new Error('sign-in failed');

    // Unknown addresses and accounts without a password get the same silence: no mail, no error.
    await recovery.request('nobody@example.com');
    expect(mail).toHaveLength(1);

    await recovery.request(' ANA@example.com ');
    expect(mail).toHaveLength(2);
    expect(mail[1]!.to).toBe('ana@example.com');
    const token = tokenFrom(mail[1]!.link);

    await expect(recovery.reset({ token, password: 'short' })).resolves.toEqual({
      status: 'invalid', fields: ['password'],
    });
    await expect(recovery.reset({ token: '', password: 'a brand new passphrase' })).resolves
      .toEqual({ status: 'invalid_token' });
    await expect(recovery.reset({ token: 'unknown', password: 'a brand new passphrase' })).resolves
      .toEqual({ status: 'invalid_token' });

    await expect(recovery.reset({ token, password: 'a brand new passphrase' })).resolves
      .toEqual({ status: 'reset' });
    expect(notices).toEqual(['ana@example.com']);
    // Single use: the token is gone, and every previous session is over (AC-030.1).
    await expect(recovery.reset({ token, password: 'a brand new passphrase' })).resolves
      .toEqual({ status: 'invalid_token' });
    await expect(sessions.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });
    await expect(sessions.renew(other.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });

    await expect(sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' }))
      .resolves.toEqual({ status: 'rejected' });
    const signed = await sessions.signIn({ email: 'ana@example.com', password: 'a brand new passphrase', userAgent: 'ua' });
    expect(signed.status).toBe('signed_in');
    const [hashes] = await database.query('SELECT password_hash FROM account_credentials');
    expect(JSON.stringify(hashes)).not.toContain('a brand new passphrase');
  });

  it('keeps the recovery answer unchanged under a mail outage (002/FR-004, no oracle)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const failing = new CustomerRecovery({
      ...ports,
      mailer: {
        sendConfirmation: async () => { throw new Error('mail down'); },
        sendRecovery: async () => { throw new Error('mail down'); },
        sendPasswordChangedNotice: async () => { throw new Error('mail down'); },
        sendEmailChangeConfirmation: async () => { throw new Error('mail down'); },
        sendEmailChangedNotice: async () => { throw new Error('mail down'); },
        sendSecondFactorNotice: async () => { throw new Error('mail down'); },
      },
    });
    // request() resolves exactly as for an unknown address; the failure is only logged.
    await expect(failing.request('ana@example.com')).resolves.toBeUndefined();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ message: 'recovery mail delivery failed' });
    expect(JSON.stringify(logs)).not.toContain('ana@example.com');

    // reset() still reports the reset; the lost notice is logged, never an error.
    await recovery.request('ana@example.com');
    const token = tokenFrom(mail[1]!.link);
    await expect(failing.reset({ token, password: 'a brand new passphrase' })).resolves
      .toEqual({ status: 'reset' });
    expect(logs).toHaveLength(2);
    expect(logs[1]).toMatchObject({ message: 'password-changed notice delivery failed' });
    const signed = await sessions.signIn({ email: 'ana@example.com', password: 'a brand new passphrase', userAgent: 'ua' });
    expect(signed.status).toBe('signed_in');
  });

  it('keeps the sign-up and resend answers unchanged under a mail outage (002/FR-004, no oracle)', async () => {
    await register();
    const failingMailer = {
      sendConfirmation: async () => { throw new Error('mail down'); },
      sendRecovery: async () => { throw new Error('mail down'); },
      sendPasswordChangedNotice: async () => { throw new Error('mail down'); },
      sendEmailChangeConfirmation: async () => { throw new Error('mail down'); },
      sendEmailChangedNotice: async () => { throw new Error('mail down'); },
      sendSecondFactorNotice: async () => { throw new Error('mail down'); },
    };
    const failing = new CustomerSignUp({ ...ports, mailer: failingMailer });
    // A new address under the outage: the account is created, the mail is lost, the answer is
    // the same, and only the failure is logged — no e-mail in the log.
    await expect(failing.register({
      email: 'new@example.com', password: 'correct horse battery', timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({ status: 'confirmation_required' });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ message: 'confirmation mail delivery failed' });
    expect(JSON.stringify(logs)).not.toContain('new@example.com');
    // A taken address answers identically and logs nothing new.
    await expect(failing.register({
      email: 'ana@example.com', password: 'correct horse battery', timeZone: 'America/Sao_Paulo',
    })).resolves.toEqual({ status: 'confirmation_required' });
    expect(logs).toHaveLength(1);
    // Sign-in of an unconfirmed account resends the confirmation; the lost mail is logged and
    // the answer stays confirmation_required — never a 500 that confirms the password.
    const failingSessions = new CustomerSessions({ ...ports, mailer: failingMailer }, failing);
    await expect(failingSessions.signIn({
      email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua',
    })).resolves.toEqual({ status: 'confirmation_required' });
    expect(logs).toHaveLength(2);
    expect(logs[1]).toMatchObject({ message: 'confirmation mail delivery failed' });
  });

  it('refuses an expired recovery token and keeps the old password', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    await recovery.request('ana@example.com');
    const token = tokenFrom(mail[1]!.link);
    now = new Date(now.getTime() + 61 * 60 * 1000);
    await expect(recovery.reset({ token, password: 'a brand new passphrase' })).resolves
      .toEqual({ status: 'invalid_token' });
    expect(notices).toEqual([]);
    const signed = await sessions.signIn({ email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua' });
    expect(signed.status).toBe('signed_in');
  });

  it('keeps the auth tables away from the API login and the customer role', async () => {
    await register();
    await database.query('CREATE ROLE probe LOGIN; GRANT app_api TO probe');
    await database.query('SET ROLE probe');
    await expect(database.query('SELECT 1 FROM account_credentials')).rejects.toThrow('permission denied');
    await database.query('SET ROLE app_customer');
    await expect(database.query('SELECT 1 FROM sessions')).rejects.toThrow('permission denied');
    await expect(database.query('SELECT 1 FROM account_tokens')).rejects.toThrow('permission denied');
    const [visible] = await database.query('SELECT id FROM accounts');
    expect(visible).toEqual([]);
    await database.query('RESET ROLE');
  });

  it('serializes renewal with ending one session or every session (XNU-260)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const store = new PostgresAuthStore(database);
    const open = async () => {
      const signed = await sessions.signIn({
        email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua',
      });
      if (signed.status !== 'signed_in') throw new Error('sign-in failed');
      const [rows] = await database.query(
        `SELECT id, account_id, family_id FROM sessions
         WHERE replaced_at IS NULL AND revoked_at IS NULL
         ORDER BY signed_in_at DESC LIMIT 1`,
      );
      const row = (rows as { id: string; account_id: string; family_id: string }[])[0];
      if (!row) throw new Error('expected a live session');
      return row;
    };
    const successor = (row: { account_id: string; family_id: string }, id: string) => ({
      id,
      accountId: row.account_id,
      familyId: row.family_id,
      refreshHash: `hash-${id}`,
      signedInAt: now,
      userAgent: 'ua',
    });
    const live = async () => {
      const [rows] = await database.query(
        'SELECT count(*)::text AS n FROM sessions WHERE replaced_at IS NULL AND revoked_at IS NULL',
      );
      return (rows as { n: string }[])[0]?.n;
    };

    const first = await open();
    expect(await store.rotateSession(
      first.id,
      successor(first, '11111111-1111-4111-8111-111111111101'),
      now,
    )).toBe(true);
    expect(await store.revokeSession(first.account_id, first.id, now)).toBe(true);
    expect(await live()).toBe('0');
    expect(await store.rotateSession(
      '11111111-1111-4111-8111-111111111101',
      successor(first, '11111111-1111-4111-8111-111111111102'),
      now,
    )).toBe(false);

    const second = await open();
    expect(await store.revokeSession(second.account_id, second.id, now)).toBe(true);
    expect(await store.rotateSession(
      second.id,
      successor(second, '11111111-1111-4111-8111-111111111103'),
      now,
    )).toBe(false);
    expect(await live()).toBe('0');

    const third = await open();
    expect(await store.rotateSession(
      third.id,
      successor(third, '11111111-1111-4111-8111-111111111104'),
      now,
    )).toBe(true);
    await store.revokeAccountSessions(third.account_id, now);
    expect(await live()).toBe('0');
    expect(await store.rotateSession(
      '11111111-1111-4111-8111-111111111104',
      successor(third, '11111111-1111-4111-8111-111111111105'),
      now,
    )).toBe(false);

    const fourth = await open();
    await store.revokeAccountSessions(fourth.account_id, now);
    expect(await store.rotateSession(
      fourth.id,
      successor(fourth, '11111111-1111-4111-8111-111111111106'),
      now,
    )).toBe(false);
    expect(await live()).toBe('0');

    const fifth = await open();
    await Promise.all([
      store.rotateSession(
        fifth.id,
        successor(fifth, '11111111-1111-4111-8111-111111111107'),
        now,
      ),
      store.revokeSession(fifth.account_id, fifth.id, now),
    ]);
    expect(await live()).toBe('0');

    const sixth = await open();
    await Promise.all([
      store.rotateSession(
        sixth.id,
        successor(sixth, '11111111-1111-4111-8111-111111111108'),
        now,
      ),
      store.revokeAccountSessions(sixth.account_id, now),
    ]);
    expect(await live()).toBe('0');

    const again = await sessions.signIn({
      email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua',
    });
    expect(again.status).toBe('signed_in');
    expect(await live()).toBe('1');
  });

  it('keeps the actor family when ending another session races an actor renewal (XNU-284)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const actor = await sessions.signIn({
      email: 'ana@example.com', password: 'correct horse battery', userAgent: 'desk',
    });
    const other = await sessions.signIn({
      email: 'ana@example.com', password: 'correct horse battery', userAgent: 'phone',
    });
    if (actor.status !== 'signed_in' || other.status !== 'signed_in') {
      throw new Error('sign-in failed');
    }
    const access = authorizeAccess(actor.accessToken, 'app', secret, now);
    if (access.status !== 'authorized') throw new Error('access failed');
    const listed = await sessions.list(actor.refreshToken, access.accountId);
    if (listed.status !== 'listed') throw new Error('list failed');
    const otherId = listed.sessions.find((row) => !row.current)?.id;
    expect(otherId).toBeTruthy();

    const store = ports.store as PostgresAuthStore;
    let release: () => void = () => undefined;
    const paused = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered = false;
    const racing = new CustomerSessions({
      ...ports,
      store: Object.assign(Object.create(store) as PostgresAuthStore, {
        findSessionByRefresh: (hash: string) => store.findSessionByRefresh(hash),
        findAccountById: (id: string) => store.findAccountById(id),
        findSessionFamily: (accountId: string, sessionId: string) => (
          store.findSessionFamily(accountId, sessionId)
        ),
        revokeSession: async (accountId: string, sessionId: string, at: Date) => {
          entered = true;
          await paused;
          return store.revokeSession(accountId, sessionId, at);
        },
      }),
    }, signUp);
    const ending = racing.endOne(
      actor.refreshToken,
      access.accountId,
      otherId ?? '',
      { password: 'correct horse battery' },
    );
    await new Promise<void>((resolve, reject) => {
      const started = Date.now();
      const tick = (): void => {
        if (entered) {
          resolve();
          return;
        }
        if (Date.now() - started > 5_000) {
          reject(new Error('timed out waiting for the paused revocation'));
          return;
        }
        setTimeout(tick, 20);
      };
      tick();
    });
    const renewed = await sessions.renew(actor.refreshToken, 'desk');
    expect(renewed.status).toBe('signed_in');
    release();
    await expect(ending).resolves.toEqual({ status: 'ended', current: false });
    if (renewed.status !== 'signed_in') return;
    await expect(sessions.renew(renewed.refreshToken, 'desk')).resolves.toMatchObject({
      status: 'signed_in',
    });
  });

  it('creates or reopens a Google account and issues a session (001/AC-001.2)', async () => {
    ports = {
      ...ports,
      google: {
        verify: async (idToken) => (idToken === 'good-token'
          ? {
            subject: 'google-1',
            email: 'Google.User@Example.com',
            issuedAtSeconds: Math.floor(now.getTime() / 1000),
          }
          : null),
      },
    };
    sessions = new CustomerSessions(ports, signUp);

    await expect(sessions.signInWithGoogle({
      idToken: 'bad-token', timeZone: 'America/Sao_Paulo', userAgent: 'ua',
    })).resolves.toEqual({ status: 'rejected' });
    await expect(sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'Not/AZone', userAgent: 'ua',
    })).resolves.toEqual({ status: 'rejected' });

    const created = await sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'America/Sao_Paulo', userAgent: 'ua',
    });
    expect(created).toMatchObject({ status: 'signed_in', email: 'google.user@example.com' });
    if (created.status !== 'signed_in') throw new Error('google sign-in failed');
    await expect(sessions.profile(
      (await ports.store.findAccountByEmail('google.user@example.com'))!.id,
    )).resolves.toEqual({
      email: 'google.user@example.com', hasPassword: false, googleLinked: true,
    });

    const again = await sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'UTC', userAgent: 'phone',
    });
    expect(again).toMatchObject({ status: 'signed_in', email: 'google.user@example.com' });

    const stored = await ports.store.findAccountByGoogleSubject('google-1');
    expect(stored?.passwordHash).toBeNull();
    expect(stored?.emailConfirmedAt).not.toBeNull();
    if (!stored) throw new Error('google account missing');
    await expect(sessions.confirmSensitive(stored.id, { idToken: 'good-token' }))
      .resolves.toBe('ok');
    await expect(sessions.confirmSensitive(stored.id, { idToken: 'bad-token' }))
      .resolves.toBe('reauth_failed');
    await expect(sessions.profile('00000000-0000-4000-8000-000000000099')).resolves.toBeNull();
  });

  it('gives the affiliate one commission for a Google sign-up through the link (001/AC-001.3, 002/FR-020)', async () => {
    const affiliate = {
      group: randomUUID(), account: randomUUID(), id: randomUUID(),
    };
    await database.query(
      `INSERT INTO groups (id, group_id) VALUES (:group, :group);
       INSERT INTO accounts (id, group_id, email, time_zone)
         VALUES (:account, :group, 'parceira@example.com', 'UTC');
       INSERT INTO affiliates (id, account_id, code, created_at)
         VALUES (:id, :account, 'parceira', now());
       UPDATE backoffice_settings SET affiliate_commission_cents = 2000 WHERE id = 1`,
      { replacements: affiliate },
    );
    const google = new CustomerSessions({
      ...ports,
      google: { verify: async (idToken) => ({ subject: idToken, email: `${idToken}@example.com` }) },
    }, signUp);
    const enter = (idToken: string, ref?: string) => google.signInWithGoogle({
      idToken, timeZone: 'UTC', userAgent: 'ua', ref,
    });
    const commissions = async () => (await database.query(
      `SELECT a.email, c.amount_cents AS cents FROM affiliate_commissions c
         JOIN accounts a ON a.id = c.referred_account_id ORDER BY a.email`,
    ))[0];

    expect((await enter('invited', ' Parceira ')).status).toBe('signed_in');
    expect(await commissions()).toEqual([{ email: 'invited@example.com', cents: 2000 }]);
    // An account that already exists, an unknown code, a bad code, and no code add nothing.
    expect((await enter('invited', 'parceira')).status).toBe('signed_in');
    expect((await enter('unknown', 'ninguem')).status).toBe('signed_in');
    expect((await enter('bad', '-- x')).status).toBe('signed_in');
    expect((await enter('plain')).status).toBe('signed_in');
    expect(await commissions()).toHaveLength(1);
  });

  it('links Google to an existing e-mail account (001/AC-001.2)', async () => {
    await register('link@example.com');
    await signUp.confirm(tokenFrom(mail[0]!.link));
    ports = {
      ...ports,
      google: {
        verify: async () => ({ subject: 'google-link', email: 'link@example.com' }),
      },
    };
    sessions = new CustomerSessions(ports, signUp);
    await expect(sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'UTC', userAgent: 'ua',
    })).resolves.toMatchObject({ status: 'signed_in', email: 'link@example.com' });
    const stored = await ports.store.findAccountByEmail('link@example.com');
    expect(stored?.googleSubject).toBe('google-link');
    expect(stored?.passwordHash).not.toBeNull();
    await register('other-link@example.com');
    await signUp.confirm(tokenFrom(mail[mail.length - 1]?.link ?? ''));
    const other = await ports.store.findAccountByEmail('other-link@example.com');
    if (!other || !stored) throw new Error('link accounts missing');
    await expect(ports.store.linkGoogleSubject(other.id, 'google-link', now)).resolves.toBe(false);
    ports = {
      ...ports,
      google: {
        verify: async () => ({ subject: 'google-other', email: 'link@example.com' }),
      },
    };
    sessions = new CustomerSessions(ports, signUp);
    await expect(sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'UTC', userAgent: 'ua',
    })).resolves.toEqual({ status: 'rejected' });
  });

  it('claims an unconfirmed password account for Google and drops the unused password (001/AC-001.2)', async () => {
    await register('claim@example.com');
    ports = {
      ...ports,
      google: {
        verify: async () => ({ subject: 'google-claim', email: 'claim@example.com' }),
      },
    };
    sessions = new CustomerSessions(ports, signUp);
    await expect(sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'UTC', userAgent: 'ua',
    })).resolves.toMatchObject({ status: 'signed_in', email: 'claim@example.com' });
    const stored = await ports.store.findAccountByEmail('claim@example.com');
    expect(stored?.googleSubject).toBe('google-claim');
    expect(stored?.passwordHash).toBeNull();
    expect(stored?.emailConfirmedAt).not.toBeNull();
    await expect(sessions.signIn({
      email: 'claim@example.com', password: 'correct horse battery', userAgent: 'ua',
    })).resolves.toEqual({ status: 'rejected' });
    const claimed = await ports.store.findAccountByEmail('claim@example.com');
    if (!claimed) throw new Error('claimed account missing');
    await expect(ports.store.claimUnconfirmedWithGoogle(claimed.id, 'google-claim', now))
      .resolves.toBe(false);
  });

  it('ends a Google-only session after a fresh Google token (002/FR-029, FR-030)', async () => {
    ports = {
      ...ports,
      google: {
        verify: async (idToken) => (idToken === 'good-token'
          ? {
            subject: 'google-end',
            email: 'google-end@example.com',
            issuedAtSeconds: Math.floor(now.getTime() / 1000),
          }
          : null),
      },
    };
    sessions = new CustomerSessions(ports, signUp);
    const created = await sessions.signInWithGoogle({
      idToken: 'good-token', timeZone: 'UTC', userAgent: 'ua',
    });
    if (created.status !== 'signed_in') throw new Error('google sign-in failed');
    const access = authorizeAccess(created.accessToken, 'app', secret, now);
    if (access.status !== 'authorized') throw new Error('access failed');
    const issued = Math.floor(now.getTime() / 1000);
    await Promise.all([undefined, -1, 301, 300].map(async (age) => {
      const check = new CustomerSessions({
        ...ports,
        google: {
          verify: async () => ({
            subject: 'google-end',
            email: 'google-end@example.com',
            ...(age === undefined ? {} : { issuedAtSeconds: issued - age }),
          }),
        },
      }, signUp);
      await expect(check.confirmSensitive(access.accountId, { idToken: 'proof' }))
        .resolves.toBe(age === 300 ? 'ok' : 'reauth_failed');
    }));
    await expect(sessions.endAll(created.refreshToken, access.accountId, { idToken: 'bad-token' }))
      .resolves.toEqual({ status: 'reauth_failed' });
    await expect(sessions.endAll(created.refreshToken, access.accountId, { idToken: 'good-token' }))
      .resolves.toMatchObject({ status: 'ended' });
  });

  it('refuses an e-mail change without the current password and completes it after confirmation (002/AC-029.1, FR-028)', async () => {
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const signed = await sessions.signIn({
      email: 'ana@example.com', password: 'correct horse battery', userAgent: 'ua',
    });
    if (signed.status !== 'signed_in') throw new Error('sign-in failed');
    const access = authorizeAccess(signed.accessToken, 'app', secret, now);
    if (access.status !== 'authorized') throw new Error('access failed');

    await expect(sessions.confirmSensitive(access.accountId, { password: 'correct horse battery' }))
      .resolves.toBe('ok');
    await expect(sessions.requestEmailChange(access.accountId, 'nova@example.com', {}))
      .resolves.toBe('reauth_failed');
    await expect(ports.store.findAccountByEmail('ana@example.com')).resolves.toMatchObject({
      email: 'ana@example.com',
    });
    await expect(sessions.requestEmailChange(access.accountId, 'not-an-email', {
      password: 'correct horse battery',
    })).resolves.toBe('invalid');
    await expect(sessions.requestEmailChange(access.accountId, 'ana@example.com', {
      password: 'correct horse battery',
    })).resolves.toBe('invalid');
    await register('taken@example.com');
    await signUp.confirm(tokenFrom(mail[mail.length - 1]?.link ?? ''));
    await expect(sessions.requestEmailChange(access.accountId, 'taken@example.com', {
      password: 'correct horse battery',
    })).resolves.toBe('taken');
    await expect(sessions.confirmEmailChange('')).resolves.toBe('rejected');
    await expect(sessions.confirmEmailChange('missing-token')).resolves.toBe('rejected');

    await expect(sessions.requestEmailChange(
      access.accountId,
      'nova@example.com',
      { password: 'correct horse battery' },
    )).resolves.toBe('sent');
    const change = mail.find((entry) => entry.to === 'nova@example.com');
    expect(change?.link).toContain('confirmar-email#');
    await expect(sessions.confirmEmailChange(tokenFrom(change!.link))).resolves.toBe('changed');
    await expect(ports.store.findAccountByEmail('nova@example.com')).resolves.toMatchObject({
      email: 'nova@example.com',
    });
    expect(notices).toContain('ana@example.com');

    const failingConfirm = new CustomerSessions({
      ...ports,
      mailer: {
        ...ports.mailer,
        sendEmailChangeConfirmation: async () => { throw new Error('smtp down'); },
      },
    }, signUp);
    await expect(failingConfirm.requestEmailChange(access.accountId, 'depois@example.com', {
      password: 'correct horse battery',
    })).resolves.toBe('sent');
    expect(logs.some((row) => row.message === 'email-change confirmation delivery failed')).toBe(true);

    await expect(sessions.requestEmailChange(access.accountId, 'aviso@example.com', {
      password: 'correct horse battery',
    })).resolves.toBe('sent');
    const notice = mail.find((entry) => entry.to === 'aviso@example.com');
    const failingNotice = new CustomerSessions({
      ...ports,
      mailer: {
        ...ports.mailer,
        sendEmailChangedNotice: async () => { throw new Error('smtp down'); },
      },
    }, signUp);
    await expect(failingNotice.confirmEmailChange(tokenFrom(notice!.link))).resolves.toBe('changed');
    expect(logs.some((row) => row.message === 'email-changed notice delivery failed')).toBe(true);
  });

  it('refuses sensitive proof for an unconfirmed account and a taken Google address (001/AC-001.2)', async () => {
    await register();
    const pending = await ports.store.findAccountByEmail('ana@example.com');
    if (!pending) throw new Error('pending account missing');
    await expect(sessions.confirmSensitive(pending.id, { password: 'correct horse battery' }))
      .resolves.toBe('reauth_failed');

    await expect(ports.store.createGoogleAccount({
      id: '00000000-0000-4000-8000-0000000000a1',
      groupId: '00000000-0000-4000-8000-0000000000a2',
      memberId: '00000000-0000-4000-8000-0000000000a3',
      email: 'ana@example.com',
      timeZone: 'UTC',
      googleSubject: 'google-taken',
      now,
    })).resolves.toBe('taken');
  });

  it('surfaces database errors other than a taken address', async () => {
    const broken = new PostgresAuthStore(database);
    await database.close();
    await expect(broken.createAccount({
      id: '11111111-1111-4111-8111-111111111111',
      groupId: '11111111-1111-4111-8111-111111111112',
      memberId: '11111111-1111-4111-8111-111111111113',
      email: 'x@example.com',
      timeZone: 'UTC',
      passwordHash: 'h',
    }, { hash: 'h', kind: 'confirmation', expiresAt: now })).rejects.toThrow();
    await expect(broken.createGoogleAccount({
      id: '11111111-1111-4111-8111-111111111121',
      groupId: '11111111-1111-4111-8111-111111111122',
      memberId: '11111111-1111-4111-8111-111111111123',
      email: 'google@example.com',
      timeZone: 'UTC',
      googleSubject: 'google-broken',
      now,
    })).rejects.toThrow();
    database = await dryRunDatabase();
  });

  it('001/AC-001.2 protects confirmed and professional addresses from conflicting identities', async () => {
    const { ids, store } = ports;
    const professionalEmail = 'professional@example.test';
    await database.query(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, status, created_at, password_hash)
       VALUES (:id, :email, 'Clara', 'CRN', '3', '12345', 'approved', :now, :hash)`,
      {
        replacements: {
          id: ids.next(),
          email: professionalEmail,
          now,
          hash: await ports.hasher.hash('account key'),
        },
      },
    );
    const google = new CustomerSessions({
      ...ports,
      google: {
        verify: async () => ({ subject: 'professional-subject', email: professionalEmail }),
      },
    }, signUp);
    expect(await google.signInWithGoogle({ idToken: 'verified', timeZone: 'UTC', userAgent: 'ua' }))
      .toEqual({ status: 'rejected' });
    expect(await store.findAccountByEmail(professionalEmail)).toBeNull();

    await register();
    const pending = await store.findAccountByEmail('ana@example.com');
    if (!pending) throw new Error('pending account missing');
    expect(await store.savePendingEmail(pending.id, professionalEmail)).toBe('taken');
    const googleAccount = {
      id: ids.next(),
      groupId: ids.next(),
      memberId: ids.next(),
      now,
      email: 'linked@example.test',
      timeZone: 'UTC',
      googleSubject: 'existing-subject',
    };
    expect(await store.createGoogleAccount(googleAccount)).toBe('created');
    expect(await store.claimUnconfirmedWithGoogle(pending.id, googleAccount.googleSubject, now))
      .toBe(false);
    expect(await store.findAccountById(pending.id)).toMatchObject({
      googleSubject: null, emailConfirmedAt: null,
    });
    expect(await signUp.confirm(tokenFrom(mail[0]!.link))).toBe('confirmed');
    expect(await store.findAccountByGoogleSubject(googleAccount.googleSubject))
      .toMatchObject({ id: googleAccount.id });
  });

  it('002/FR-029 keeps the original email if another account claims a pending address', async () => {
    const { ids, store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const ana = await store.findAccountByEmail('ana@example.com');
    if (!ana) throw new Error('account missing');
    const hash = ports.tokens.hash(ports.tokens.newToken());
    await store.saveEmailToken(ana.id, {
      hash, kind: 'email_change', expiresAt: new Date(now.getTime() + day),
    });
    expect(await store.confirmEmailChange(hash, now)).toBeNull();
    const email = 'claimed@example.test';
    expect(await store.savePendingEmail(ana.id, email)).toBe('saved');
    const bound = ports.tokens.hash(ports.tokens.newToken());
    await store.saveEmailToken(ana.id, {
      hash: bound,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: email,
    });
    const other = {
      id: ids.next(),
      groupId: ids.next(),
      memberId: ids.next(),
      now,
      email,
      timeZone: 'UTC',
      googleSubject: 'verified-owner',
    };
    expect(await store.createGoogleAccount(other)).toBe('created');
    expect(await store.confirmEmailChange(bound, now)).toBeNull();
    expect(await store.findAccountByEmail(email)).toMatchObject({ id: other.id });
    expect(await store.findAccountById(ana.id)).toMatchObject({ email: 'ana@example.com' });
    const first = 'primeiro@example.test';
    const second = 'segundo@example.test';
    expect(await store.savePendingEmail(ana.id, first)).toBe('saved');
    const stale = ports.tokens.hash(ports.tokens.newToken());
    await store.saveEmailToken(ana.id, {
      hash: stale,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: first,
    });
    expect(await store.savePendingEmail(ana.id, second)).toBe('saved');
    expect(await store.confirmEmailChange(stale, now)).toBeNull();
    const current = ports.tokens.hash(ports.tokens.newToken());
    await store.saveEmailToken(ana.id, {
      hash: current,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: second,
    });
    expect(await store.confirmEmailChange(stale, now)).toBeNull();
    expect(await store.confirmEmailChange(current, now)).toMatchObject({
      email: second, previousEmail: 'ana@example.com',
    });
  });

  it('002/FR-029 serializes overlapping email-change requests onto one token', async () => {
    const { store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const ana = await store.findAccountByEmail('ana@example.com');
    if (!ana) throw new Error('account missing');
    const first = ports.tokens.hash(ports.tokens.newToken());
    const second = ports.tokens.hash(ports.tokens.newToken());
    await Promise.all([
      store.beginEmailChange(ana.id, 'primeiro@example.test', {
        hash: first,
        kind: 'email_change',
        expiresAt: new Date(now.getTime() + day),
        intendedEmail: 'primeiro@example.test',
      }, now),
      store.beginEmailChange(ana.id, 'segundo@example.test', {
        hash: second,
        kind: 'email_change',
        expiresAt: new Date(now.getTime() + day),
        intendedEmail: 'segundo@example.test',
      }, now),
    ]);
    const [tokens] = await database.query(
      `SELECT hash, intended_email FROM account_tokens
        WHERE account_id = :accountId AND kind = 'email_change'`,
      { replacements: { accountId: ana.id } },
    ) as [{ hash: string; intended_email: string }[], unknown];
    expect(tokens).toHaveLength(1);
    const winner = tokens[0];
    if (!winner) throw new Error('email-change token missing');
    const loser = winner.hash === first ? second : first;
    expect(await store.confirmEmailChange(loser, now)).toBeNull();
    expect(await store.confirmEmailChange(winner.hash, now)).toMatchObject({
      email: winner.intended_email,
      previousEmail: 'ana@example.com',
    });
  });

  it('002/FR-029 refuses a replaced email-change token after a newer pending address', async () => {
    const { store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const ana = await store.findAccountByEmail('ana@example.com');
    if (!ana) throw new Error('account missing');
    const first = ports.tokens.hash(ports.tokens.newToken());
    const second = ports.tokens.hash(ports.tokens.newToken());
    expect(await store.beginEmailChange(ana.id, 'primeiro@example.test', {
      hash: first,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: 'primeiro@example.test',
    }, now)).toBe('saved');
    expect(await store.beginEmailChange(ana.id, 'segundo@example.test', {
      hash: second,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: 'segundo@example.test',
    }, now)).toBe('saved');
    expect(await store.confirmEmailChange(first, now)).toBeNull();
    expect(await store.findAccountByEmail('ana@example.com')).toMatchObject({
      email: 'ana@example.com',
    });
    expect(await store.confirmEmailChange(second, now)).toMatchObject({
      email: 'segundo@example.test',
      previousEmail: 'ana@example.com',
    });
  });

  it('002/FR-029 never lets a replaced token confirm the newer pending address', async () => {
    const { store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const ana = await store.findAccountByEmail('ana@example.com');
    if (!ana) throw new Error('account missing');
    const first = ports.tokens.hash(ports.tokens.newToken());
    const second = ports.tokens.hash(ports.tokens.newToken());
    expect(await store.beginEmailChange(ana.id, 'primeiro@example.test', {
      hash: first,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: 'primeiro@example.test',
    }, now)).toBe('saved');
    await Promise.all([
      store.confirmEmailChange(first, now),
      store.beginEmailChange(ana.id, 'segundo@example.test', {
        hash: second,
        kind: 'email_change',
        expiresAt: new Date(now.getTime() + day),
        intendedEmail: 'segundo@example.test',
      }, now),
    ]);
    const current = await store.findAccountById(ana.id);
    expect(current?.email === 'segundo@example.test').toBe(false);
    if (current?.email === 'ana@example.com') {
      expect(await store.confirmEmailChange(second, now)).toMatchObject({
        email: 'segundo@example.test',
        previousEmail: 'ana@example.com',
      });
    }
  });

  it('002/FR-029 lets another account claim an address after the pending request expires', async () => {
    const { store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    await register('bia@example.com');
    await signUp.confirm(tokenFrom(mail[mail.length - 1]!.link));
    const ana = await store.findAccountByEmail('ana@example.com');
    const bia = await store.findAccountByEmail('bia@example.com');
    if (!ana || !bia) throw new Error('accounts missing');
    const expired = ports.tokens.hash(ports.tokens.newToken());
    expect(await store.beginEmailChange(ana.id, 'livre@example.test', {
      hash: expired,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() - 1),
      intendedEmail: 'livre@example.test',
    }, now)).toBe('saved');
    expect(await store.confirmEmailChange(expired, now)).toBeNull();
    const next = ports.tokens.hash(ports.tokens.newToken());
    expect(await store.beginEmailChange(bia.id, 'livre@example.test', {
      hash: next,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
      intendedEmail: 'livre@example.test',
    }, now)).toBe('saved');
    expect(await store.confirmEmailChange(next, now)).toMatchObject({
      email: 'livre@example.test',
      previousEmail: 'bia@example.com',
    });
  });

  it('002/FR-029 confirms an email-change token issued before intended_email was stored', async () => {
    const { store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const ana = await store.findAccountByEmail('ana@example.com');
    if (!ana) throw new Error('account missing');
    expect(await store.savePendingEmail(ana.id, 'legado@example.test')).toBe('saved');
    const legacy = ports.tokens.hash(ports.tokens.newToken());
    await store.saveEmailToken(ana.id, {
      hash: legacy,
      kind: 'email_change',
      expiresAt: new Date(now.getTime() + day),
    });
    expect(await store.confirmEmailChange(legacy, now)).toMatchObject({
      email: 'legado@example.test',
      previousEmail: 'ana@example.com',
    });
  });

  it('018/FR-003 never rotates an unknown session or revokes a family twice', async () => {
    const { ids, store } = ports;
    await register();
    await signUp.confirm(tokenFrom(mail[0]!.link));
    const account = await store.findAccountByEmail('ana@example.com');
    if (!account) throw new Error('account missing');
    const session = {
      id: ids.next(),
      accountId: account.id,
      familyId: ids.next(),
      refreshHash: ports.tokens.hash(ports.tokens.newToken()),
      signedInAt: now,
      userAgent: 'tablet',
    };
    expect(await store.rotateSession(ids.next(), session, now)).toBe(false);
    expect(await store.findSessionByRefresh(session.refreshHash)).toBeNull();
    await store.createSession(session);
    expect(await store.revokeSession(account.id, session.id, now)).toBe(true);
    expect(await store.revokeSession(account.id, session.id, now)).toBe(false);
    expect(await store.findSessionByRefresh(session.refreshHash)).toMatchObject({ revokedAt: now });
  });
});
