import { OperatorSignIn, type OperatorSignInPorts } from '@x-nurse/application';
import { TotpVerifier } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import AesSecretBox from './aes-secret-box';
import nodeHmacSha1 from './node-hmac-sha1';
import ArgonHasher from './argon-hasher';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import OperatorCli from './operator-cli';
import PostgresOperatorStore from './postgres-operator-store';
import RandomTokens from './random-tokens';

const key = Buffer.alloc(32, 9).toString('base64');
const password = 'operator long password';
const minute = 60 * 1000;

describe('operator sign-in on Postgres (S1, 003/FR-002, AC-002.1..AC-002.4)', () => {
  let database: Sequelize;
  let now: Date;
  let signIn: OperatorSignIn;
  let ports: OperatorSignInPorts;
  const totp = new TotpVerifier(nodeHmacSha1);

  /** The owner tool, run against the test database without closing it. */
  const create = (email: string, roles: string) => new OperatorCli(
    () => ({ query: database.query.bind(database), close: async () => {} }) as unknown as Sequelize,
  ).create({
    MIGRATION_DATABASE_URL: 'postgres://owner@test/db',
    OPERATOR_EMAIL: email,
    OPERATOR_PASSWORD: password,
    OPERATOR_ROLES: roles,
  });

  const audits = async () => {
    const [rows] = await database.query(
      'SELECT action, result, origin FROM audit_events ORDER BY occurred_at, action',
    );
    return rows as { action: string; result: string; origin: string }[];
  };

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-07T10:00:00Z');
    ports = {
      store: new PostgresOperatorStore(database),
      box: new AesSecretBox(key),
      clock: { now: () => now },
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      hmacSha1: nodeHmacSha1,
    };
    signIn = new OperatorSignIn(ports);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('lets the version before the renewals open a session during a release (035/AC-016.1)', async () => {
    await create('old@example.com', 'super admin');
    // The statement of that version: it names no id.
    await database.query(
      `INSERT INTO operator_sessions (token_hash, operator_id, created_at, last_used_at)
       SELECT 'former', id, now(), now() FROM operators`,
    );
    const [rows] = await database.query('SELECT id, renewal_hash FROM operator_sessions');
    expect(rows).toEqual([{ id: expect.stringMatching(/^[\da-f-]{36}$/u), renewal_hash: null }]);
  });

  it('enrolls a super admin, then accepts each code once, and audits every outcome', async () => {
    await create('Root@Example.com', 'super admin');
    const first = await signIn.signIn({ email: 'root@example.com', password, origin: 'o1' });
    expect(first.status).toBe('enroll');
    if (first.status !== 'enroll') return;
    expect(first.uri).toContain(`secret=${first.secret}`);
    const [sealed] = await database.query('SELECT pending_secret_sealed FROM operators');
    expect(JSON.stringify(sealed)).not.toContain(first.secret);

    await expect(signIn.enroll({ ticket: first.ticket, code: '000000', origin: 'o1' }))
      .resolves.toEqual({ status: 'rejected' });
    const enrolled = await signIn.enroll({
      ticket: first.ticket, code: await totp.code(first.secret, now), origin: 'o1',
    });
    expect(enrolled).toMatchObject({ status: 'signed_in', email: 'root@example.com' });
    await expect(signIn.enroll({ ticket: first.ticket, code: await totp.code(first.secret, now), origin: 'o1' }))
      .resolves.toEqual({ status: 'rejected' });

    await expect(signIn.signIn({ email: 'root@example.com', password, origin: 'o2' }))
      .resolves.toEqual({ status: 'code_required' });
    await expect(signIn.signIn({
      email: 'root@example.com', password, code: await totp.code(first.secret, now), origin: 'o2',
    })).resolves.toEqual({ status: 'rejected' });

    now = new Date(now.getTime() + minute);
    const code = await totp.code(first.secret, now);
    const second = await signIn.signIn({
      email: 'root@example.com', password, code, origin: 'o3',
    });
    expect(second.status).toBe('signed_in');
    await expect(signIn.signIn({
      email: 'root@example.com', password, code, origin: 'o3',
    })).resolves.toEqual({ status: 'rejected' });

    expect(await audits()).toEqual(expect.arrayContaining([
      { action: 'operator_sign_in', result: 'rejected', origin: 'o1' },
      { action: 'operator_second_factor_enrolled', result: 'allowed', origin: 'o1' },
      { action: 'operator_sign_in', result: 'allowed', origin: 'o1' },
      { action: 'operator_sign_in', result: 'rejected', origin: 'o2' },
      { action: 'operator_sign_in', result: 'allowed', origin: 'o3' },
      { action: 'operator_sign_in', result: 'rejected', origin: 'o3' },
    ]));
  });

  it('rejects wrong passwords, unknown and disabled operators, and expired tickets', async () => {
    const id = await create('editor@example.com', 'catalog editor');
    await create('support@example.com', 'support');
    await expect(signIn.signIn({ email: 'editor@example.com', password: 'wrong password!', origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });
    await expect(signIn.signIn({ email: 'nobody@example.com', password, origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });

    const editor = await signIn.signIn({ email: 'editor@example.com', password, origin: 'o' });
    expect(editor).toMatchObject({ status: 'signed_in', roles: ['catalog editor'] });

    const pending = await signIn.signIn({ email: 'support@example.com', password, origin: 'o' });
    if (pending.status !== 'enroll') throw new Error('expected enrollment');
    now = new Date(now.getTime() + 11 * minute);
    await expect(signIn.enroll({ ticket: pending.ticket, code: await totp.code(pending.secret, now), origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });
    await expect(signIn.enroll({ ticket: 'unknown', code: '123456', origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });

    await database.query('UPDATE operators SET disabled_at = now() WHERE id = :id', { replacements: { id } });
    await expect(signIn.signIn({ email: 'editor@example.com', password, origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });
  });

  it('keeps a session alive while used, ends it after 30 idle minutes, and signs out', async () => {
    const id = await create('editor@example.com', 'catalog editor');
    const opened = await signIn.signIn({ email: 'editor@example.com', password, origin: 'o' });
    if (opened.status !== 'signed_in') throw new Error('expected a session');
    const [stored] = await database.query('SELECT token_hash, renewal_hash FROM operator_sessions');
    expect(JSON.stringify(stored)).not.toContain(opened.token);
    expect(opened.renewal).toBeTruthy();
    expect(JSON.stringify(stored)).not.toContain(opened.renewal ?? '');

    now = new Date(now.getTime() + 29 * minute);
    await expect(signIn.session(opened.token)).resolves.toEqual({
      id, email: 'editor@example.com', roles: ['catalog editor'],
    });
    now = new Date(now.getTime() + 29 * minute);
    await expect(signIn.session(opened.token)).resolves.not.toBeNull();
    now = new Date(now.getTime() + 30 * minute);
    await expect(signIn.session(opened.token)).resolves.toBeNull();
    await expect(signIn.session(opened.token)).resolves.toBeNull();
    await expect(signIn.session('unknown')).resolves.toBeNull();

    const again = await signIn.signIn({ email: 'editor@example.com', password, origin: 'o' });
    if (again.status !== 'signed_in') throw new Error('expected a session');
    await signIn.signOut(again.token, 'o');
    await expect(signIn.session(again.token)).resolves.toBeNull();
    await signIn.signOut(again.token, 'o');
    await signIn.signOut('unknown', 'o');

    const third = await signIn.signIn({ email: 'editor@example.com', password, origin: 'o' });
    if (third.status !== 'signed_in') throw new Error('expected a session');
    await database.query('UPDATE operators SET disabled_at = now() WHERE id = :id', { replacements: { id } });
    await expect(signIn.session(third.token)).resolves.toBeNull();
    const signOuts = (await audits()).filter((row) => row.action === 'operator_sign_out');
    expect(signOuts).toHaveLength(1);
  });

  it('renews a live session and refuses renewal after 30 idle minutes (003/FR-033)', async () => {
    await create('renew@example.com', 'catalog editor');
    const opened = await signIn.signIn({ email: 'renew@example.com', password, origin: 'o' });
    if (opened.status !== 'signed_in' || !opened.renewal) throw new Error('expected a session');
    const renewed = await signIn.renew(opened.renewal);
    expect(renewed?.token).toBeTruthy();
    expect(renewed?.token).not.toBe(opened.token);
    await expect(signIn.session(opened.token)).resolves.toBeNull();
    await expect(signIn.renew(opened.renewal)).resolves.toBeNull();
    await expect(signIn.session(renewed?.token ?? '')).resolves.toBeNull();
    now = new Date(now.getTime() + 30 * minute);
    await expect(signIn.renew(renewed?.renewal ?? '')).resolves.toBeNull();
  });

  it('refuses bad operator input in the owner tool', async () => {
    const cli = new OperatorCli(() => { throw new Error('must not open'); });
    const base = {
      MIGRATION_DATABASE_URL: 'postgres://owner@test/db',
      OPERATOR_EMAIL: 'a@example.com',
      OPERATOR_PASSWORD: password,
      OPERATOR_ROLES: 'support',
    };
    await expect(cli.create({ ...base, MIGRATION_DATABASE_URL: undefined }))
      .rejects.toThrow('MIGRATION_DATABASE_URL');
    await expect(cli.create({ ...base, OPERATOR_EMAIL: 'nope' })).rejects.toThrow('OPERATOR_EMAIL');
    await expect(cli.create({ ...base, OPERATOR_PASSWORD: 'short' })).rejects.toThrow('OPERATOR_PASSWORD');
    await expect(cli.create({ ...base, OPERATOR_ROLES: 'king' })).rejects.toThrow('OPERATOR_ROLES');
    await expect(cli.create({ ...base, OPERATOR_ROLES: '' })).rejects.toThrow('OPERATOR_ROLES');
  });

  it('seals secrets with an authenticated cipher', () => {
    const box = new AesSecretBox(key);
    const sealed = box.seal('JBSWY3DPEHPK3PXP');
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(box.open(sealed)).toBe('JBSWY3DPEHPK3PXP');
    const parts = sealed.split('.');
    const tampered = [...parts.slice(0, 3), Buffer.from('other').toString('base64url')].join('.');
    expect(() => box.open(tampered)).toThrow();
    expect(() => box.open('v2.a.b.c')).toThrow('unknown format');
    expect(() => new AesSecretBox('c2hvcnQ=')).toThrow('32 bytes');
  });

  it('XNU-235 rejects required roles, stale credentials and spent steps before removing an optional factor', async () => {
    const email = 'factor@example.com';
    const origin = 'self';
    const id = await create(email, 'support');
    const setup = await signIn.signIn({ email, password, origin });
    if (setup.status !== 'enroll') throw new Error('expected enrollment');
    const spent = await totp.code(setup.secret, now);
    const actor = await signIn.enroll({ ticket: setup.ticket, code: spent, origin });
    if (actor.status !== 'signed_in') throw new Error('expected session');
    const operator = await ports.store.findById(id);
    if (!operator?.totpSecretSealed || !operator.passwordHash) throw new Error('missing credentials');
    const code = await totp.code(setup.secret, new Date(now.getTime() + 30_000));
    const input = {
      token: actor.token, password, email, code, origin,
    };
    expect(await signIn.removeFactor(input)).toBe(false);
    const store = new PostgresOperatorStore(database);
    const change = {
      operatorId: id,
      tokenHash: ports.tokens.hash(actor.token),
      passwordHash: operator.passwordHash,
      secret: operator.totpSecretSealed,
      step: Math.floor(now.getTime() / 30_000) + 1,
      now,
      origin,
    };
    const withoutFactor = { ...operator, totpSecretSealed: null };
    expect(await store.createSession('stale-no-factor', withoutFactor, now)).toBe(false);
    expect(await store.findSession('stale-no-factor')).toBeNull();
    expect(await store.removeFactor(change)).toBe(false);
    await store.setRoles(id, ['catalog editor']);
    expect(await store.removeFactor({ ...change, secret: 'replaced' })).toBe(false);
    expect(await store.removeFactor({ ...change, passwordHash: 'replaced' })).toBe(false);
    expect(await store.removeFactor({ ...change, tokenHash: 'ended' })).toBe(false);
    expect(await signIn.removeFactor({ ...input, email: email.toUpperCase() })).toBe(false);
    expect(await signIn.removeFactor({ ...input, password: 'wrong password' })).toBe(false);
    expect(await signIn.removeFactor({ ...input, code: spent })).toBe(false);
    const notices: string[] = [];
    const service = new OperatorSignIn({
      ...ports,
      mailer: {
        sendSecondFactorNotice: async (to, action) => {
          notices.push(`${to} ${action}`);
          throw new Error('offline');
        },
      },
    });
    expect(await service.removeFactor(input)).toBe(true);
    // A concurrent login verified the old secret before removal but has not yet opened a session.
    const stale = await store.createSession('stale-token-hash', operator, now);
    expect(stale).toBe(false);
    expect(await service.removeFactor(input)).toBe(false);
    expect(notices).toEqual([`${email} removed`]);
    expect((await ports.store.findById(id))?.totpSecretSealed).toBeNull();
    expect(await signIn.session(actor.token)).not.toBeNull();

    // 002/T-108, AC-005.3. The surviving session must not inherit privileged access.
    await store.setRoles(id, ['catalog editor', 'support']);
    expect(await signIn.session(actor.token)).toBeNull();
    expect((await store.findSession(change.tokenHash))?.ended).toBe(true);
    await store.setRoles(id, ['catalog editor']);
    expect(await signIn.session(actor.token)).toBeNull();
    const editor = await signIn.signIn({ email, password, origin });
    if (editor.status !== 'signed_in') throw new Error('expected editor session');
    await store.setRoles(id, ['super admin']);
    expect(await signIn.session(editor.token)).toBeNull();
    expect((await store.findSession(ports.tokens.hash(editor.token)))?.ended).toBe(true);
  });

  it('002/T-108 AC-005.2 enrolls a willing editor and never replaces a live factor on sign-in', async () => {
    const email = 'enroll-editor@example.com';
    await create(email, 'catalog editor');
    const credentials = { email, password, origin: 'editor' };
    const editor = await signIn.signIn(credentials);
    if (editor.status !== 'signed_in') throw new Error('expected editor session');
    const request = { ...credentials, enrollFactor: true };
    expect(await signIn.signIn({ ...request, password: 'wrong' })).toEqual({ status: 'rejected' });
    const setup = await signIn.signIn(request);
    if (setup.status !== 'enroll') throw new Error('expected voluntary enrollment');
    expect(await signIn.session(editor.token)).not.toBeNull();
    const enrolled = await signIn.enroll({
      ticket: setup.ticket, code: await totp.code(setup.secret, now), origin: 'editor',
    });
    expect(enrolled).toMatchObject({ status: 'signed_in', canRemoveFactor: true });
    expect(await signIn.session(editor.token)).toBeNull();
    expect(await signIn.signIn(request)).toEqual({ status: 'code_required' });
  });
});
