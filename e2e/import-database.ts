import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';

/**
 * A real, disposable Postgres database for 007/AC-010.3. A program change set has no
 * member identity, so a member-filtered session count would not prove the absence of
 * accidental writes. Isolate only this CLI observation, not the suite's other workers.
 */
export default async function withImportDatabase(
  observe: (client: pg.Client, env: Record<string, string>) => Promise<void>,
): Promise<void> {
  const owner = new URL(process.env.MIGRATION_DATABASE_URL ?? '');
  const login = new URL(process.env.DATABASE_URL ?? '');
  if (!process.env.CI && !/^\/xnurse_e2e_\d+$/u.test(owner.pathname)) {
    throw new Error('Import rejection proof requires the isolated e2e database harness.');
  }
  if (owner.host !== login.host || owner.pathname !== login.pathname) {
    throw new Error('Import rejection proof requires matching owner and API database targets.');
  }

  const name = `xnurse_e2e_import_${randomUUID().replaceAll('-', '')}`;
  const maintenanceUrl = new URL(owner);
  maintenanceUrl.pathname = '/postgres';
  const maintenance = new pg.Client({ connectionString: maintenanceUrl.toString() });
  await maintenance.connect();
  let created = false;
  let client: pg.Client | undefined;
  try {
    // The identifier is generated here, never taken from a caller or the shared DB name.
    await maintenance.query(`CREATE DATABASE ${name}`);
    created = true;
    owner.pathname = `/${name}`;
    login.pathname = `/${name}`;
    const env = { MIGRATION_DATABASE_URL: owner.toString(), DATABASE_URL: login.toString() };
    const migration = spawnSync(process.execPath, new EngineeringProcess().cliArguments('packages/adapters/src/migrate-cli.ts'), {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, ...env },
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(migration.status, migration.stderr).toBe(0);
    client = new pg.Client({ connectionString: owner.toString() });
    await client.connect();
    await observe(client, env);
  } finally {
    try {
      await client?.end();
      if (created) await maintenance.query(`DROP DATABASE ${name}`);
    } finally {
      await maintenance.end();
    }
  }
}
