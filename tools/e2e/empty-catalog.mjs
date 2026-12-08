// pnpm e2e:empty-catalog (XNU-112): proves the empty-catalog states on a database with no
// published product. The shared e2e database always holds products that other suites publish,
// so these states cannot be proven there.
// 1. refuses to run unless the isolated database differs from the shared one;
// 2. outside CI, starts the in-memory postgres-empty-catalog service of docker-compose.yml;
// 3. applies the migrations to the isolated database;
// 4. runs playwright.empty-catalog.config.ts with every server pointed at that database.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

// Values already set (CI) win over .env, as in playwright.config.ts.
if (existsSync(`${root}.env`)) {
  process.loadEnvFile(`${root}.env`);
}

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

function step(command, args) {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
  if (result.status !== 0) {
    fail(`"${command} ${args.join(' ')}" failed`);
  }
}

if (!process.env.CI) {
  step('docker', ['compose', '--profile', 'empty-catalog', 'up', '-d', '--wait', 'postgres-empty-catalog']);
}
step('pnpm', ['db:migrate']);
step('pnpm', ['exec', 'playwright', 'test', '-c', 'playwright.empty-catalog.config.ts', ...process.argv.slice(2)]);
