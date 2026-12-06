// Starts Postgres, migrates as the owner role, then runs the API as app_customer
// and the customer web app. The API refuses a superuser or a bypass role.

const { spawn, spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');

function readEnv(file) {
  const env = {};
  readFileSync(file, 'utf8').split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      return;
    }
    const index = trimmed.indexOf('=');
    if (index === -1) {
      return;
    }
    env[trimmed.slice(0, index)] = trimmed.slice(index + 1);
  });
  return env;
}

function writeLocalEnv(file) {
  const owner = randomBytes(18).toString('hex');
  const customer = randomBytes(18).toString('hex');
  const secret = randomBytes(24).toString('hex');
  writeFileSync(file, [
    `POSTGRES_OWNER_PASSWORD=${owner}`,
    `APP_CUSTOMER_PASSWORD=${customer}`,
    `MIGRATE_DATABASE_URL=postgres://x_nurse_owner:${owner}@127.0.0.1:54331/x_nurse`,
    `DATABASE_URL=postgres://app_customer:${customer}@127.0.0.1:54331/x_nurse`,
    `ACCESS_TOKEN_SECRET=${secret}`,
    'WEB_ORIGIN=http://127.0.0.1:5176',
    '',
  ].join('\n'), { mode: 0o600 });
  process.stdout.write('dev: wrote a local .env\n');
}

function step(command, args, env) {
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    process.stderr.write(`dev: ${command} failed\n`);
    process.exit(result.status ?? 1);
  }
}

function assertPassword(value, name) {
  if (!/^[A-Za-z0-9]{16,}$/.test(value ?? '')) {
    process.stderr.write(`dev: ${name} must be at least 16 letters or digits\n`);
    process.exit(1);
  }
}

function psql(env, user, password, sql) {
  return spawnSync('docker', [
    'compose', 'exec', '-T',
    '-e', `PGPASSWORD=${password}`,
    'postgres',
    'psql', '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', 'x_nurse',
    '-At', '-c', sql,
  ], { cwd: root, env, encoding: 'utf8' });
}

const envFile = path.join(root, '.env');
if (!existsSync(envFile)) {
  writeLocalEnv(envFile);
}
const fileEnv = readEnv(envFile);
const env = { ...process.env, ...fileEnv };
assertPassword(env.POSTGRES_OWNER_PASSWORD, 'POSTGRES_OWNER_PASSWORD');
assertPassword(env.APP_CUSTOMER_PASSWORD, 'APP_CUSTOMER_PASSWORD');
if (!env.DATABASE_URL || !env.DATABASE_URL.includes('://app_customer:')) {
  process.stderr.write('dev: DATABASE_URL must log in as app_customer\n');
  process.exit(1);
}
if (!env.ACCESS_TOKEN_SECRET || env.ACCESS_TOKEN_SECRET.length < 32) {
  process.stderr.write('dev: ACCESS_TOKEN_SECRET is required\n');
  process.exit(1);
}

step('docker', ['compose', 'up', '-d', '--wait'], env);
step('pnpm', ['db:migrate'], { ...env, DATABASE_URL: env.MIGRATE_DATABASE_URL });

const grant = psql(
  env,
  'x_nurse_owner',
  env.POSTGRES_OWNER_PASSWORD,
  [
    'GRANT CONNECT ON DATABASE x_nurse TO app_customer',
    'GRANT USAGE ON SCHEMA public TO app_customer',
    `ALTER ROLE app_customer WITH LOGIN PASSWORD '${env.APP_CUSTOMER_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOINHERIT`,
  ].join('; '),
);
if (grant.status !== 0) {
  process.stderr.write('dev: app_customer role setup failed\n');
  process.exit(grant.status ?? 1);
}

const who = psql(
  env,
  'app_customer',
  env.APP_CUSTOMER_PASSWORD,
  "SELECT current_user || ' ' || rolsuper || ' ' || rolbypassrls FROM pg_roles WHERE rolname = current_user",
);
const identity = (who.stdout ?? '').trim();
const customerRole = identity === 'app_customer f f' || identity === 'app_customer false false';
if (who.status !== 0 || !customerRole) {
  process.stderr.write(`dev: API role check failed (${identity || 'missing'})\n`);
  process.exit(1);
}
process.stdout.write('dev: app_customer is not a superuser and does not bypass row security\n');

const children = [
  ['api', ['--filter', '@x-nurse/api', 'start']],
  ['web', ['--filter', '@x-nurse/web', 'dev']],
].map(([name, args]) => {
  const child = spawn('pnpm', args, { cwd: root, env, stdio: 'inherit' });
  child.on('exit', (code) => {
    process.stdout.write(`[${name}] exited ${code}\n`);
  });
  return child;
});

const stop = () => {
  children.forEach((child) => child.kill('SIGTERM'));
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
