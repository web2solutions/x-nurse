import {
  CustomerSessions, CustomerSignUp, type AuthPorts,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'vitest';
import HmacAccessIssuer from './access-issuer';
import { authorizeAccess } from './access-token';
import ArgonHasher from './argon-hasher';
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
  let ports: AuthPorts;
  let signUp: CustomerSignUp;
  let sessions: CustomerSessions;

  const tokenFrom = (link: string) => link.split('#')[1]!;
  const register = (email = 'Ana@Example.com', password = 'correct horse battery') => signUp.register({
    email, password, timeZone: 'America/Sao_Paulo',
  });

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-07T10:00:00Z');
    mail = [];
    ports = {
      store: new PostgresAuthStore(database),
      clock: { now: () => now },
      ids: new UuidSource(),
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: new HmacAccessIssuer(secret, 'app'),
      mailer: { sendConfirmation: async (to, link) => { mail.push({ to, link }); } },
      links: { confirmation: (token) => `http://app.test/confirmar#${token}` },
    };
    signUp = new CustomerSignUp(ports);
    sessions = new CustomerSessions(ports, signUp);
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
    await expect(sessions.profile(access.accountId)).resolves.toEqual({ email: 'ana@example.com' });
    expect(signed.refreshExpiresAt).toEqual(new Date(now.getTime() + 7 * day));

    const [hashes] = await database.query('SELECT password_hash, refresh_hash FROM account_credentials, sessions');
    expect(JSON.stringify(hashes)).not.toContain('correct horse battery');
    expect(JSON.stringify(hashes)).not.toContain(signed.refreshToken);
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

    await expect(sessions.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'reused' });
    await expect(sessions.renew(second.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });
    await expect(sessions.renew('unknown', 'ua')).resolves.toEqual({ status: 'rejected' });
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
    await expect(racing.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'reused' });
    await expect(sessions.renew(first.refreshToken, 'ua')).resolves.toEqual({ status: 'rejected' });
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

  it('surfaces database errors other than a taken address', async () => {
    const broken = new PostgresAuthStore(database);
    await database.close();
    await expect(broken.createAccount({
      id: '11111111-1111-4111-8111-111111111111',
      groupId: '11111111-1111-4111-8111-111111111112',
      email: 'x@example.com',
      timeZone: 'UTC',
      passwordHash: 'h',
    }, { hash: 'h', kind: 'confirmation', expiresAt: now })).rejects.toThrow();
    database = await dryRunDatabase();
  });
});
