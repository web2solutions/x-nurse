import PortOffset from './src/port-offset.ts';
import EngineeringProcess from '../tooling/engineering-process.mjs';
import '../tooling/optional-env.mjs';
// bun run e2e:site-cache (XNU-165): proves the public tagged data cache (005/FR-019, T-026)
// against the real production-mode site — a publish invalidates the cached read on the spot
// (AC-019.1) and a write the refresh missed is picked up by the 60-second self-revalidate
// (AC-019.2). The other suites turn the cache off because they write beside the publish flow;
// this proof needs the cache on, so it runs on a database of its own: xnurse_site_cache_<offset>.
//
// 1. outside CI, derives the isolated database name from E2E_PORT_OFFSET and creates it on
//    the server MIGRATION_DATABASE_URL names, when missing;
// 2. applies the migrations to it;
// 3. runs playwright.site-cache.config.ts with the servers pointed at that database and the
//    tagged data cache left on (no SITE_PUBLIC_READS_CACHE=off here).
//
// CI is unchanged: its Postgres service is already dedicated to the job, so the wrapper only
// forwards to playwright there.
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tooling = new EngineeringProcess(root);

function fail(message) {
  process.stderr.write(`e2e:site-cache: ${message}\n`);
  process.exit(1);
}


// 039/FR-001: the pages of the last run belong to another database.
const pages = join(tmpdir(), `x-nurse-site-pages-${process.env.E2E_PORT_OFFSET ?? '0'}`);
rmSync(pages, { recursive: true, force: true });
mkdirSync(pages, { recursive: true });

const env = { ...process.env, E2E_SUITE: 'site-cache', SITE_PAGES_DIR: pages };
delete env.SITE_PUBLIC_READS_CACHE;

if (process.env.CI) {
  tooling.playwright(['test', '-c', 'playwright.site-cache.config.ts', ...process.argv.slice(2)], env);
  process.exit(0);
}

const owner = process.env.MIGRATION_DATABASE_URL;
const login = process.env.DATABASE_URL;
if (!owner || !login) {
  fail('MIGRATION_DATABASE_URL and DATABASE_URL are required (see .env.example).');
}

const offset = PortOffset.local(process.env.E2E_PORT_OFFSET);
const name = `xnurse_site_cache_${offset}`;

// The development database the local servers serve is never a valid e2e target.
const shared = new URL(owner);
if (shared.pathname === `/${name}`) {
  fail('MIGRATION_DATABASE_URL already names the isolated database; unset it and retry.');
}

// CREATE DATABASE cannot run inside a transaction, so it goes through a short connection to
// the maintenance database of the same server, as the migration owner.
const maintenance = new URL(owner);
maintenance.pathname = '/postgres';
const client = new pg.Client({ connectionString: maintenance.toString() });
await client.connect().catch((error) => fail(`cannot reach the Postgres server: ${error.message}`));
try {
  const { rows } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
  if (rows.length === 0) {
    await client.query(`CREATE DATABASE ${name}`);
    process.stdout.write(`e2e:site-cache: created database ${name}\n`);
  }
} finally {
  await client.end();
}

const isolatedOwner = new URL(owner);
isolatedOwner.pathname = `/${name}`;
const isolatedLogin = new URL(login);
isolatedLogin.pathname = `/${name}`;

const isolatedEnv = {
  ...env,
  MIGRATION_DATABASE_URL: isolatedOwner.toString(),
  DATABASE_URL: isolatedLogin.toString(),
  API_LOG_FILE: process.env.API_LOG_FILE ?? join(root, 'test-results', 'api-requests-site-cache.log'),
};

tooling.step(['run', 'db:migrate'], isolatedEnv);
tooling.playwright(['test', '-c', 'playwright.site-cache.config.ts', ...process.argv.slice(2)], isolatedEnv);
