import PortOffset from './src/port-offset.ts';
import EngineeringProcess from '../tooling/engineering-process.mjs';
import '../tooling/optional-env.mjs';
// bun run e2e:empty-catalog (XNU-112): proves the empty-catalog states on a database with no
// published product. The shared e2e database always holds products that other suites publish,
// so these states cannot be proven there.
// 1. refuses to run unless the isolated database differs from the shared one;
// 2. outside CI, starts the in-memory postgres-empty-catalog service of docker-compose.yml;
// 3. applies the migrations to the isolated database;
// 4. removes the exercise catalog the personal-trainer migration ships (016/FR-001), so the
//    empty training catalog and the absent exercise guide stay provable (007/AC-015.2,
//    005/AC-028.2); only rows that migration created go, and the database is the isolated one;
// 5. runs playwright.empty-catalog.config.ts with every server pointed at that database.
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
const tooling = new EngineeringProcess(root);

function fail(message) {
  process.stderr.write(`e2e:empty-catalog: ${message}\n`);
  process.exit(1);
}

const owner = process.env.EMPTY_CATALOG_MIGRATION_DATABASE_URL;
const login = process.env.EMPTY_CATALOG_DATABASE_URL;
if (!owner || !login) {
  fail('EMPTY_CATALOG_MIGRATION_DATABASE_URL and EMPTY_CATALOG_DATABASE_URL are required (see .env.example).');
}

// host:port/database names one database, whatever login reaches it.
const database = (url) => {
  const parsed = new URL(url);
  return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
};
const isolated = database(login);
if (database(owner) !== isolated) {
  fail('EMPTY_CATALOG_MIGRATION_DATABASE_URL and EMPTY_CATALOG_DATABASE_URL must name the same database.');
}
const shared = [process.env.DATABASE_URL, process.env.MIGRATION_DATABASE_URL].filter(Boolean).map(database);
if (shared.includes(isolated)) {
  fail('the isolated database is the shared e2e database; point EMPTY_CATALOG_* at its own server.');
}

const env = {
  ...process.env,
  MIGRATION_DATABASE_URL: owner,
  DATABASE_URL: login,
  E2E_SUITE: 'empty-catalog',
};


if (!process.env.CI) {
  PortOffset.local(process.env.E2E_PORT_OFFSET);
  tooling.docker(['compose', '--profile', 'empty-catalog', 'up', '-d', '--wait', 'postgres-empty-catalog'], env);
}
tooling.step(['run', 'db:migrate'], env);
const client = new pg.Client({ connectionString: owner });
await client.connect().catch((error) => fail(`cannot reach the isolated database: ${error.message}`));
try {
  await client.query('DELETE FROM library_exercises WHERE catalog_created');
} finally {
  await client.end();
}
tooling.playwright(['test', '-c', 'playwright.empty-catalog.config.ts', ...process.argv.slice(2)], env);
