// pnpm e2e:guide-seed (XNU-135, must-fix 2): proves the peptide-guide seed end to end — the
// API boots with GUIDE_SEED on, imports seed/peptide-guide.json into an isolated database,
// and the public site renders the imported guide. The main suite keeps GUIDE_SEED=off, so
// this proof needs a database of its own: xnurse_guide_seed_<offset>.
//
// 1. outside CI, derives the isolated database name from E2E_PORT_OFFSET and creates it on
//    the server MIGRATION_DATABASE_URL names, when missing;
// 2. applies the migrations to it;
// 3. runs playwright.guide-seed.config.ts with the servers pointed at that database and
//    GUIDE_SEED left on.
//
// CI is unchanged: its Postgres service is already dedicated to the job, so the wrapper only
// forwards to playwright there.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));

// Values already set (CI) win over .env, as in playwright.config.ts.
if (existsSync(`${root}.env`)) {
  process.loadEnvFile(`${root}.env`);
}

function fail(message) {
  process.stderr.write(`e2e:guide-seed: ${message}\n`);
  process.exit(1);
}

function step(command, args, env) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

const env = { ...process.env, E2E_SUITE: 'guide-seed' };
delete env.GUIDE_SEED;

if (process.env.CI) {
  step('pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.guide-seed.config.ts', ...process.argv.slice(2)], env);
  process.exit(0);
}

const owner = process.env.MIGRATION_DATABASE_URL;
const login = process.env.DATABASE_URL;
if (!owner || !login) {
  fail('MIGRATION_DATABASE_URL and DATABASE_URL are required (see .env.example).');
}

const offset = Number(process.env.E2E_PORT_OFFSET ?? '0');
if (!Number.isInteger(offset) || offset < 0) {
  fail('E2E_PORT_OFFSET must be a non-negative integer.');
}
const name = `xnurse_guide_seed_${offset}`;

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
    process.stdout.write(`e2e:guide-seed: created database ${name}\n`);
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
  API_LOG_FILE: process.env.API_LOG_FILE ?? join(root, 'test-results', 'api-requests-guide-seed.log'),
};

step('pnpm', ['db:migrate'], isolatedEnv);
step('pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.guide-seed.config.ts', ...process.argv.slice(2)], isolatedEnv);
