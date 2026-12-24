import EngineeringProcess from '../tooling/engineering-process.mjs';
import '../tooling/optional-env.mjs';
// bun run e2e:guide-seed (XNU-135, must-fix 2): proves the peptide-guide seed end to end — the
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
// CircleCI migrates its dedicated service separately. Both paths seed the attached
// compounds before Playwright starts the API.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tooling = new EngineeringProcess(root);

function fail(message) {
  process.stderr.write(`e2e:guide-seed: ${message}\n`);
  process.exit(1);
}

// Only seed products explicitly owned by attachments. Peptide-owned slugs must
// still be created by the API import, even when a snapshot also includes them.
function runSuite(environment) {
  const target = new URL(environment.DATABASE_URL);
  const isolated = /^\/xnurse_guide_seed_\d+$/u.test(target.pathname);
  const service = environment.CIRCLECI === 'true'
    && target.host === '127.0.0.1:5434' && target.pathname === '/xnurse';
  if (!isolated && !service) fail('The guide seed requires its dedicated database.');
  const read = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'));
  const attached = new Map(read('seed/peptide-guide.json').guides
    .filter((guide) => guide.attach)
    .map((guide) => [guide.slug, guide.attach]));
  const rows = (file) => read(file).filter((row) => attached.get(row.slug) === row.type);
  const compounds = rows('tools/seed/data/compounds.json');
  const extras = rows('seed/sarms-supplies.json');
  if (new Set([...compounds, ...extras].map((row) => row.slug)).size !== attached.size) {
    fail('The snapshots do not cover the guide attachments.');
  }
  const dir = mkdtempSync(join(tmpdir(), 'guide-seed-'));
  const input = (name, items) => {
    const file = join(dir, name);
    writeFileSync(file, JSON.stringify(items));
    return file;
  };
  let seeded;
  try {
    seeded = tooling.run([
      'tools/seed/src/seed-cli.ts', input('compounds.json', compounds),
      input('foods.json', []), input('extras.json', extras),
    ], environment);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (seeded.error) throw seeded.error;
  if (seeded.status !== 0) fail('Could not seed the compound catalog.');
  tooling.playwright(['test', '-c', 'playwright.guide-seed.config.ts', ...process.argv.slice(2)],
    environment);
}

const env = { ...process.env, E2E_SUITE: 'guide-seed' };
delete env.GUIDE_SEED;

if (process.env.CI) {
  runSuite(env);
  process.exit(0);
}

const owner = process.env.MIGRATION_DATABASE_URL;
const login = process.env.DATABASE_URL;
if (!owner || !login) {
  fail('MIGRATION_DATABASE_URL and DATABASE_URL are required (see .env.example).');
}

if (process.env.E2E_PORT_OFFSET === undefined || process.env.E2E_PORT_OFFSET === '') {
  fail('E2E_PORT_OFFSET is required so this run owns its database and ports (XNU-277).');
}
const offset = Number(process.env.E2E_PORT_OFFSET);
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

tooling.step(['run', 'db:migrate'], isolatedEnv);
runSuite(isolatedEnv);
