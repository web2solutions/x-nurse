import { describe, expect, it } from 'vitest';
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
               pg_has_role('xnurse_api', 'app_customer', 'MEMBER') AS customer
        FROM pg_roles r WHERE r.rolname = 'xnurse_api'
      `);
      expect(roles).toEqual([{
        rolcanlogin: true,
        rolsuper: false,
        rolbypassrls: false,
        api: true,
        customer: true,
      }]);

      await expect(ApiLogin.assertLeastPrivilege(owner)).rejects.toThrow('refuses to start');
      await owner.query('SET ROLE xnurse_api');
      await expect(ApiLogin.assertLeastPrivilege(owner)).resolves.toBeUndefined();
      const [meta] = await owner.query('SELECT count(*)::int AS applied FROM "SequelizeMeta"');
      expect((meta as { applied: number }[])[0]!.applied).toBeGreaterThan(0);
      await owner.query('SET ROLE app_customer');
      await expect(owner.query('SELECT id FROM audit_events')).rejects.toThrow('permission denied');
      await owner.query('RESET ROLE');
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
});
