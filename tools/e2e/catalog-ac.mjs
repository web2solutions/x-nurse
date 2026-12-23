import EngineeringProcess from '../tooling/engineering-process.mjs';
import '../tooling/optional-env.mjs';
// bun run e2e:catalog-ac (XNU-72): proves the home-and-catalog acceptance criteria of spec 005
// on a database no other suite publishes into, so the published count of AC-002.1 is exactly 3.
// 1. outside CI, creates xnurse_e2e_catalog_<offset> on the server MIGRATION_DATABASE_URL names
//    when missing, and migrates it;
// 2. points DATABASE_URL and MIGRATION_DATABASE_URL at that database;
// 3. runs playwright.catalog-ac.config.ts with every server on the catalog-ac suite ports
//    (E2E_SUITE shifts E2E_PORT_OFFSET by 200 in e2e/origins.ts).
// CI is unchanged in spirit: the step environment points at its own Postgres service, so the
// wrapper only forwards to playwright there.
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tooling = new EngineeringProcess(root);

function fail(message) {
  process.stderr.write(`e2e:catalog-ac: ${message}\n`);
  process.exit(1);
}

if (process.env.CI) {
  tooling.playwright(['test', '-c', 'playwright.catalog-ac.config.ts', ...process.argv.slice(2)], {
    ...process.env,
    E2E_SUITE: 'catalog-ac',
  });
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
const name = `xnurse_e2e_catalog_${offset}`;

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
    process.stdout.write(`e2e:catalog-ac: created database ${name}\n`);
  }
} finally {
  await client.end();
}

const isolatedOwner = new URL(owner);
isolatedOwner.pathname = `/${name}`;
const isolatedLogin = new URL(login);
isolatedLogin.pathname = `/${name}`;

const env = {
  ...process.env,
  MIGRATION_DATABASE_URL: isolatedOwner.toString(),
  DATABASE_URL: isolatedLogin.toString(),
  E2E_SUITE: 'catalog-ac',
};

tooling.step(['run', 'db:migrate'], env);
tooling.playwright(['test', '-c', 'playwright.catalog-ac.config.ts', ...process.argv.slice(2)], env);
