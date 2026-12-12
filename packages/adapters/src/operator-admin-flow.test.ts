import {
  OperatorAdmin, OperatorSignIn, type OperatorAdminPorts, type OperatorContext,
} from '@x-nurse/application';
import type { OperationalLog } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import AesSecretBox from './aes-secret-box';
import ArgonHasher from './argon-hasher';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import nodeHmacSha1 from './node-hmac-sha1';
import OperatorCli from './operator-cli';
import PostgresAuditStore from './postgres-audit-store';
import PostgresOperatorStore from './postgres-operator-store';
import RandomTokens from './random-tokens';

const password = 'operator long password';
const day = 24 * 60 * 60 * 1000;

// 003/FR-004, AC-004.1: invite, accept, grant and remove roles, deactivate and reactivate on a
// real Postgres engine (PGlite), with the last-super-admin trigger of the migration.
describe('operator administration on Postgres (003/FR-004, AC-004.1)', () => {
  let database: Sequelize;
  let now: Date;
  let admin: OperatorAdmin;
  let ports: OperatorAdminPorts;
  let mails: { to: string; link: string }[];
  let logs: OperationalLog[];
  let failMail: boolean;

  const create = (email: string, roles: string) => new OperatorCli(
    () => ({ query: database.query.bind(database), close: async () => {} }) as unknown as Sequelize,
  ).create({
    MIGRATION_DATABASE_URL: 'postgres://owner@test/db',
    OPERATOR_EMAIL: email,
    OPERATOR_PASSWORD: password,
    OPERATOR_ROLES: roles,
  });

  const idOf = async (email: string): Promise<string> => {
    const [rows] = await database.query('SELECT id FROM operators WHERE email = :email', {
      replacements: { email },
    });
    return (rows as { id: string }[])[0]!.id;
  };

  const as = async (email: string): Promise<OperatorContext> => {
    const [rows] = await database.query(
      "SELECT id, array_to_string(roles, ',') AS roles FROM operators WHERE email = :email",
      { replacements: { email } },
    );
    const row = (rows as { id: string; roles: string }[])[0]!;
    return { operatorId: row.id, roles: row.roles.split(','), origin: 'test' };
  };

  const tokenOf = (link: string) => link.slice(link.indexOf('#') + 1);

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-11T10:00:00Z');
    mails = [];
    logs = [];
    failMail = false;
    const store = new PostgresOperatorStore(database);
    const audit = new PostgresAuditStore(database);
    let next = 0;
    ports = {
      directory: store,
      signInStore: store,
      mailer: {
        sendOperatorInvite: async (to, link) => {
          if (failMail) {
            throw new Error('mail down');
          }
          mails.push({ to, link });
        },
      },
      inviteLink: (token) => `http://office.test/convite#${token}`,
      tokens: new RandomTokens(),
      ids: {
        next: () => {
          next += 1;
          return `00000000-0000-4000-8000-${String(next).padStart(12, '0')}`;
        },
      },
      clock: { now: () => now },
      hasher: new ArgonHasher(),
      breached: { isBreached: (candidate: string) => candidate === 'password123456' },
      logs: { write: (record) => { logs.push(record); } },
      saveAudit: (row) => audit.audit(row),
    };
    admin = new OperatorAdmin(ports);
    await create('root@example.com', 'super admin');
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('invites by e-mail, the link sets the password once, and the operator signs in', async () => {
    const root = await as('root@example.com');
    const invited = await admin.invite(root, { email: ' New@Example.com ', roles: ['support', 'catalog editor'] });
    expect(invited).toMatchObject({
      status: 'ok',
      value: {
        mailSent: true,
        operator: {
          email: 'new@example.com',
          roles: ['catalog editor', 'support'],
          status: 'invited',
          secondFactor: false,
        },
      },
    });
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toBe('new@example.com');
    const token = tokenOf(mails[0]!.link);
    const [stored] = await database.query('SELECT invite_token_hash FROM operators WHERE email = :e', {
      replacements: { e: 'new@example.com' },
    });
    expect(JSON.stringify(stored)).not.toContain(token);

    // An invited operator has no password, so sign-in refuses it before the invite is accepted.
    const signIn = new OperatorSignIn({
      store: new PostgresOperatorStore(database),
      box: new AesSecretBox(Buffer.alloc(32, 9).toString('base64')),
      clock: ports.clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
      hmacSha1: nodeHmacSha1,
    });
    await expect(signIn.signIn({ email: 'new@example.com', password, origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });

    await expect(admin.invite(root, { email: 'new@example.com', roles: ['support'] }))
      .resolves.toEqual({ status: 'conflict', code: 'email_taken' });
    await expect(admin.acceptInvite({ token, password: 'short', origin: 'o' }))
      .resolves.toEqual({ status: 'invalid', fields: ['password'] });
    await expect(admin.acceptInvite({ token, password: 'password123456', origin: 'o' }))
      .resolves.toEqual({ status: 'breached' });
    await expect(admin.acceptInvite({ token, password, origin: 'o' }))
      .resolves.toEqual({ status: 'accepted' });
    await expect(admin.acceptInvite({ token, password, origin: 'o' }))
      .resolves.toEqual({ status: 'invalid_token' });
    await expect(admin.acceptInvite({ token: '', password, origin: 'o' }))
      .resolves.toEqual({ status: 'invalid_token' });

    const first = await signIn.signIn({ email: 'new@example.com', password, origin: 'o' });
    expect(first.status).toBe('enroll');
    const listed = await admin.list(root);
    expect(listed.status === 'ok' && listed.value.map((operator) => [operator.email, operator.status]))
      .toEqual([['new@example.com', 'active'], ['root@example.com', 'active']]);

    const [actions] = await database.query(
      "SELECT action, result FROM audit_events WHERE action IN ('operators:write', 'operator_invite_accepted') ORDER BY occurred_at, action",
    );
    expect(actions).toEqual(expect.arrayContaining([
      { action: 'operators:write', result: 'allowed' },
      { action: 'operator_invite_accepted', result: 'allowed' },
    ]));
  });

  it('an expired invite is refused, and a resent link replaces the old one', async () => {
    const root = await as('root@example.com');
    await admin.invite(root, { email: 'late@example.com', roles: ['support'] });
    const old = tokenOf(mails[0]!.link);
    now = new Date(now.getTime() + 8 * day);
    await expect(admin.acceptInvite({ token: old, password, origin: 'o' }))
      .resolves.toEqual({ status: 'invalid_token' });

    const id = await idOf('late@example.com');
    const resent = await admin.resendInvite(root, id);
    expect(resent).toMatchObject({ status: 'ok', value: { mailSent: true, operator: { status: 'invited' } } });
    const fresh = tokenOf(mails[1]!.link);
    expect(fresh).not.toBe(old);
    await expect(admin.acceptInvite({ token: old, password, origin: 'o' }))
      .resolves.toEqual({ status: 'invalid_token' });
    await expect(admin.acceptInvite({ token: fresh, password, origin: 'o' }))
      .resolves.toEqual({ status: 'accepted' });

    // An operator with a password has no invite to resend.
    await expect(admin.resendInvite(root, id))
      .resolves.toEqual({ status: 'conflict', code: 'not_invited' });
    await expect(admin.resendInvite(root, '00000000-0000-4000-8000-999999999999'))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('keeps the invite when the mail fails, logs the outage, and reports it', async () => {
    failMail = true;
    const invited = await admin.invite(await as('root@example.com'), {
      email: 'quiet@example.com', roles: ['affiliate finance'],
    });
    expect(invited).toMatchObject({ status: 'ok', value: { mailSent: false, operator: { status: 'invited' } } });
    expect(logs.map((record) => record.message)).toEqual(['operator invite delivery failed']);
    expect(JSON.stringify(logs)).not.toContain('quiet@example.com');
  });

  it('refuses invalid input and refuses every role but the super admin', async () => {
    const root = await as('root@example.com');
    await expect(admin.invite(root, { email: 'not-an-email', roles: [] }))
      .resolves.toEqual({ status: 'invalid', fields: ['email', 'roles'] });
    await expect(admin.invite(root, { email: 'x@example.com', roles: ['owner'] }))
      .resolves.toEqual({ status: 'invalid', fields: ['roles'] });

    await create('help@example.com', 'support');
    const help = await as('help@example.com');
    await expect(admin.list(help)).resolves.toEqual({ status: 'denied' });
    await expect(admin.invite(help, { email: 'y@example.com', roles: ['support'] }))
      .resolves.toEqual({ status: 'denied' });
    await expect(admin.setRoles(help, root.operatorId, ['support'])).resolves.toEqual({ status: 'denied' });
    await expect(admin.setActive(help, root.operatorId, false)).resolves.toEqual({ status: 'denied' });
    await expect(admin.resendInvite(help, root.operatorId)).resolves.toEqual({ status: 'denied' });
    const [rejected] = await database.query(
      "SELECT count(*)::int AS n FROM audit_events WHERE action = 'operators:write' AND result = 'rejected'",
    );
    expect(rejected).toEqual([{ n: 5 }]);
  });

  it('AC-004.1 the single super admin cannot remove their own role or be deactivated', async () => {
    const root = await as('root@example.com');
    await expect(admin.setRoles(root, root.operatorId, ['support']))
      .resolves.toEqual({ status: 'conflict', code: 'last_super_admin' });
    await expect(admin.setActive(root, root.operatorId, false))
      .resolves.toEqual({ status: 'invalid', fields: ['self'] });
    await expect(admin.setRoles(root, root.operatorId, []))
      .resolves.toEqual({ status: 'invalid', fields: ['roles'] });

    // A second super admin cannot deactivate the first while the first is the last one left.
    await create('second@example.com', 'super admin');
    const second = await as('second@example.com');
    await expect(admin.setRoles(second, second.operatorId, ['support'])).resolves.toMatchObject({
      status: 'ok', value: { roles: ['support'] },
    });
    await expect(admin.setActive(await as('second@example.com'), root.operatorId, false))
      .resolves.toEqual({ status: 'denied' });
    const [roles] = await database.query("SELECT email, array_to_string(roles, ',') AS roles FROM operators ORDER BY email");
    expect(roles).toEqual([
      { email: 'root@example.com', roles: 'super admin' },
      { email: 'second@example.com', roles: 'support' },
    ]);

    // The owner tool hits the same database rule.
    await expect(database.query("UPDATE operators SET disabled_at = now() WHERE email = 'root@example.com'"))
      .rejects.toThrow('last_super_admin');
    await expect(admin.setRoles(root, '00000000-0000-4000-8000-999999999999', ['support']))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('deactivation ends the sessions at once, and reactivation restores sign-in', async () => {
    const root = await as('root@example.com');
    await create('help@example.com', 'catalog editor');
    const signIn = new OperatorSignIn({
      store: new PostgresOperatorStore(database),
      box: new AesSecretBox(Buffer.alloc(32, 9).toString('base64')),
      clock: ports.clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
      hmacSha1: nodeHmacSha1,
    });
    const opened = await signIn.signIn({ email: 'help@example.com', password, origin: 'o' });
    if (opened.status !== 'signed_in') throw new Error(opened.status);
    expect(await signIn.session(opened.token)).not.toBeNull();

    const id = await idOf('help@example.com');
    await expect(admin.setActive(root, id, false)).resolves.toMatchObject({
      status: 'ok', value: { status: 'disabled' },
    });
    expect(await signIn.session(opened.token)).toBeNull();
    await expect(signIn.signIn({ email: 'help@example.com', password, origin: 'o' }))
      .resolves.toEqual({ status: 'rejected' });

    await expect(admin.setActive(root, id, true)).resolves.toMatchObject({
      status: 'ok', value: { status: 'active' },
    });
    await expect(signIn.signIn({ email: 'help@example.com', password, origin: 'o' }))
      .resolves.toMatchObject({ status: 'signed_in' });
    await expect(admin.setActive(root, '00000000-0000-4000-8000-999999999999', true))
      .resolves.toEqual({ status: 'not_found' });
  });

  it('refuses invites when the backoffice origin is not configured', async () => {
    const blind = new OperatorAdmin({ ...ports, inviteLink: null });
    const root = await as('root@example.com');
    await expect(blind.invite(root, { email: 'z@example.com', roles: ['support'] }))
      .resolves.toEqual({ status: 'unavailable' });
    await expect(blind.resendInvite(root, root.operatorId)).resolves.toEqual({ status: 'unavailable' });
    expect(mails).toEqual([]);
  });
});
