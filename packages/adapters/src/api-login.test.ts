import { describe, expect, it } from 'bun:test';
import ApiLogin from './api-login';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';

const apiUrl = 'postgres://xnurse_api:api-password-long@127.0.0.1:5432/xnurse';

describe('api login', () => {
  it('creates a least-privileged login that row-level security and grants apply to', async () => {
    const owner = await dryRunDatabase();
    try {
      await migrateUp(owner, migrationsDirectory);
      const login = new ApiLogin(apiUrl);
      await login.ensure(owner);
      await login.ensure(owner);
      const [roles] = await owner.query(`
        SELECT r.rolcanlogin, r.rolsuper, r.rolbypassrls,
               pg_has_role('xnurse_api', 'app_api', 'MEMBER') AS api,
               pg_has_role('xnurse_api', 'app_customer', 'MEMBER') AS customer,
               pg_has_role('xnurse_api', 'app_customer', 'USAGE') AS inherits
        FROM pg_roles r WHERE r.rolname = 'xnurse_api'
      `);
      expect(roles).toEqual([{
        rolcanlogin: true,
        rolsuper: false,
        rolbypassrls: false,
        api: true,
        customer: true,
        inherits: false,
      }]);

      await expect(ApiLogin.assertLeastPrivilege(owner)).rejects.toThrow('refuses to start');
      await owner.query('SET ROLE xnurse_api');
      await expect(ApiLogin.assertLeastPrivilege(owner)).resolves.toBeUndefined();
      const [meta] = await owner.query('SELECT count(*)::int AS applied FROM "SequelizeMeta"');
      expect((meta as { applied: number }[])[0]!.applied).toBeGreaterThan(0);
      await expect(owner.query('SELECT id FROM audit_events')).rejects.toThrow('permission denied');
      await expect(owner.query('SELECT id FROM inventory_items')).rejects.toThrow('permission denied');
      await owner.query('SET ROLE app_customer');
      await expect(owner.query('SELECT id FROM audit_events')).rejects.toThrow('permission denied');
      await owner.query('RESET ROLE');

      const [stored] = await owner.query(
        "SELECT rolpassword FROM pg_authid WHERE rolname = 'xnurse_api'",
      );
      expect((stored as { rolpassword: string }[])[0]!.rolpassword).toMatch(/^SCRAM-SHA-256\$4096:/u);
    } finally {
      await owner.close();
    }
  });

  it('sends Postgres a SCRAM-SHA-256 verifier, never the clear-text password', () => {
    const salt = Buffer.from(Array.from({ length: 16 }, (_, index) => index));
    expect(ApiLogin.scramVerifier('api-password-long', salt)).toBe(
      'SCRAM-SHA-256$4096:AAECAwQFBgcICQoLDA0ODw==$KpiSal2hGooEGnH/GBlzBG8DmFu2BHPhubauNH9prHU=:YaSX1n0ysaks/GviYY4dIwjunINUu38rTBtVpUtmdP0=',
    );
    expect(ApiLogin.scramVerifier('api-password-long')).not.toContain('api-password-long');
  });

  it('lets a non-superuser owner keep a least-privileged API login', async () => {
    const owner = await dryRunDatabase();
    try {
      await migrateUp(owner, migrationsDirectory);
      await owner.query('CREATE ROLE hosted_owner LOGIN NOSUPERUSER NOBYPASSRLS CREATEROLE');
      await owner.query('GRANT app_api TO hosted_owner WITH ADMIN OPTION');
      await owner.query('GRANT hosted_owner TO CURRENT_USER');
      await owner.query('SET ROLE hosted_owner');
      const login = new ApiLogin(apiUrl);
      await login.ensure(owner);
      await owner.query('RESET ROLE');
      const [roles] = await owner.query(`
        SELECT r.rolcanlogin, r.rolsuper, r.rolbypassrls,
               pg_has_role('xnurse_api', 'app_api', 'MEMBER') AS api
        FROM pg_roles r WHERE r.rolname = 'xnurse_api'
      `);
      expect(roles).toEqual([{
        rolcanlogin: true,
        rolsuper: false,
        rolbypassrls: false,
        api: true,
      }]);
    } finally {
      await owner.query('RESET ROLE').catch(() => undefined);
      await owner.close();
    }
  });

  it('019/T-008 AC-008.1 preserves only a provisioned pooler login on repeat migrate', async () => {
    const owner = await dryRunDatabase();
    try {
      await migrateUp(owner, migrationsDirectory);
      const login = new ApiLogin(apiUrl.replace('xnurse_api:', 'xnurse_api.project:'));
      await login.ensure(owner);
      await owner.query(`
        CREATE TEMP TABLE first_login AS
          SELECT rolpassword FROM pg_authid WHERE rolname = 'xnurse_api'
      `);
      await login.ensure(owner);
      const [rows] = await owner.query(`
        SELECT r.rolpassword = f.rolpassword AS unchanged,
               pg_has_role(r.rolname, 'app_api', 'MEMBER') AS granted,
               r.rolsuper OR r.rolbypassrls AS unsafe
        FROM pg_authid r CROSS JOIN first_login f WHERE r.rolname = 'xnurse_api'
      `);
      expect(rows).toEqual([{ unchanged: true, granted: true, unsafe: false }]);
      await owner.query('ALTER ROLE xnurse_api BYPASSRLS');
      await expect(login.ensure(owner)).rejects.toThrow('provisioned');
      await owner.query('ALTER ROLE xnurse_api NOBYPASSRLS NOLOGIN');
      await expect(login.ensure(owner)).rejects.toThrow('provisioned');
      await owner.query('ALTER ROLE xnurse_api LOGIN');
      await owner.query('REVOKE app_api FROM xnurse_api');
      await expect(login.ensure(owner)).rejects.toThrow('provisioned');
      const [denied] = await owner.query(
        "SELECT pg_has_role('xnurse_api', 'app_api', 'MEMBER') AS granted",
      );
      expect(denied).toEqual([{ granted: false }]);
      await new ApiLogin(apiUrl).ensure(owner);
      const [local] = await owner.query(`
        SELECT r.rolpassword <> f.rolpassword AS refreshed
        FROM pg_authid r CROSS JOIN first_login f WHERE r.rolname = 'xnurse_api'
      `);
      expect(local).toEqual([{ refreshed: true }]);
    } finally {
      await owner.close();
    }
  });

  it('refuses the owner role, a weak password, and an unsafe role name', async () => {
    const owner = await dryRunDatabase();
    try {
      await migrateUp(owner, migrationsDirectory);
      const [rows] = await owner.query('SELECT current_user AS name');
      const { name } = ((rows as { name: string }[])[0]!);
      await expect(new ApiLogin(`postgres://${name}:long-enough-password@h/db`).ensure(owner))
        .rejects.toThrow('another role');
    } finally {
      await owner.close();
    }
    expect(() => new ApiLogin('postgres://xnurse_api:short@h/db')).toThrow('12 characters');
    expect(() => new ApiLogin('postgres://Bad-Name:long-enough-password@h/db')).toThrow('lower-case');
  });

  it('019/AC-008.1 ensures the API role when the pooler user carries a tenant suffix', async () => {
    const owner = await dryRunDatabase();
    try {
      await migrateUp(owner, migrationsDirectory);
      const login = new ApiLogin(
        'postgres://xnurse_api.yhvkkcspoltvffmlwubx:api-password-long@127.0.0.1:5432/xnurse',
      );
      expect(login.user).toBe('xnurse_api');
      await login.ensure(owner);
      const [roles] = await owner.query(`
        SELECT r.rolname, pg_has_role('xnurse_api', 'app_api', 'MEMBER') AS api
        FROM pg_roles r WHERE r.rolname = 'xnurse_api'
      `);
      expect(roles).toEqual([{ rolname: 'xnurse_api', api: true }]);
    } finally {
      await owner.close();
    }
    expect(() => new ApiLogin(
      'postgres://xnurse_api.bad.tenant:api-password-long@h/db',
    )).toThrow('lower-case');
  });
});
