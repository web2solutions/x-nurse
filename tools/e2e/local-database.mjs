import EngineeringProcess from '../tooling/engineering-process.mjs';
import '../tooling/optional-env.mjs';
// bun run e2e (XNU-135): local end-to-end runs never touch the shared development database.
// Every seed the suites write (accounts, operators, published products) lands in a database
// of its own, so the public catalog the development servers serve stays free of test data.
//
// 1. outside CI, derives the isolated database name from E2E_PORT_OFFSET: xnurse_e2e_<offset>;
// 2. creates that database on the server MIGRATION_DATABASE_URL names, when missing;
// 3. applies the migrations to it (roles are cluster-wide and created only when missing);
// 4. runs playwright with DATABASE_URL and MIGRATION_DATABASE_URL pointed at the isolated
//    database, plus SHARED_MIGRATION_DATABASE_URL for the isolation proof of
//    e2e/public-catalog-isolation.spec.ts.
//
// CI is unchanged: its Postgres service is already dedicated to the job, so the wrapper only
// forwards to playwright there.
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tooling = new EngineeringProcess(root);

function fail(message) {
  process.stderr.write(`e2e: ${message}\n`);
  process.exit(1);
}

if (process.env.CI) {
  tooling.playwright(['test', ...process.argv.slice(2)], process.env);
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
const name = `xnurse_e2e_${offset}`;
process.stdout.write(`e2e: owned database ${name} offset ${offset}\n`);

const derivedPorts = [8788, 5175, 5176, 5177, 3100, 3210, 3211, 3212, 3213, 3214, 3215]
  .map((port) => port + offset);

async function assertPortFree(port) {
  await new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', () => {
      reject(new Error(`port ${port} is already in use`));
    });
    server.listen(port, '127.0.0.1', () => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });
}

await derivedPorts.reduce(async (previous, port) => {
  await previous;
  await assertPortFree(port);
}, Promise.resolve()).catch((error) => fail(error.message));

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
    process.stdout.write(`e2e: created database ${name}\n`);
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
  // The isolation proof checks the shared development database over its own connection.
  SHARED_MIGRATION_DATABASE_URL: owner,
  // The request-log privacy specs need the API and the runner to agree on an absolute log
  // path; CI sets its own. The directory exists: Playwright writes test-results/ anyway.
  API_LOG_FILE: process.env.API_LOG_FILE ?? join(root, 'test-results', 'api-requests.log'),
};

tooling.step(['run', 'db:migrate'], env);
tooling.playwright(['test', ...process.argv.slice(2)], env);
