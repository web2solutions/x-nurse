// pnpm dev: brings up the whole local stack on real Postgres (AGENTS.md section 9).
// 1. creates .env from .env.example when missing; 2. starts Postgres in Docker and waits until
// it is healthy; 3. applies the migrations; 4. runs the API and the three web apps together.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

function step(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    process.stderr.write(`dev: "${command} ${args.join(' ')}" failed\n`);
    process.exit(result.status ?? 1);
  }
}

// A new .env gets its own random keys, so no two machines share an operator or health key.
const generated = () => randomBytes(32).toString('base64');
if (!existsSync(`${root}.env`)) {
  const example = readFileSync(`${root}.env.example`, 'utf8');
  writeFileSync(`${root}.env`, example.replace(/^OPERATOR_SECRET_KEY=$/mu, `OPERATOR_SECRET_KEY=${generated()}`), {
    mode: 0o600,
  });
  process.stdout.write('dev: created .env from .env.example with a new OPERATOR_SECRET_KEY\n');
}

// Decision 0012: a .env made before HEALTH_DATA_KEY existed gets one, so the API still starts.
const local = readFileSync(`${root}.env`, 'utf8');
if (!/^HEALTH_DATA_KEY=\S+$/mu.test(local)) {
  const line = `HEALTH_DATA_KEY=${generated()}`;
  writeFileSync(`${root}.env`, /^HEALTH_DATA_KEY=$/mu.test(local)
    ? local.replace(/^HEALTH_DATA_KEY=$/mu, line)
    : `${local.replace(/\n?$/u, '\n')}${line}\n`, { mode: 0o600 });
  process.stdout.write('dev: added a new HEALTH_DATA_KEY to .env\n');
}

step('docker', ['compose', 'up', '-d', '--wait']);
step('pnpm', ['db:migrate']);

const services = [
  ['api', ['--filter', '@x-nurse/api', 'start']],
  ['web', ['--filter', '@x-nurse/web', 'dev']],
  ['backoffice', ['--filter', '@x-nurse/backoffice-web', 'dev']],
  ['site', ['--filter', '@x-nurse/site', 'dev']],
];

const children = services.map(([name, args]) => {
  const child = spawn('pnpm', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = (stream, target) => {
    let rest = '';
    stream.on('data', (chunk) => {
      const lines = (rest + chunk.toString()).split('\n');
      rest = lines.pop() ?? '';
      lines.forEach((line) => target.write(`[${name}] ${line}\n`));
    });
  };
  prefix(child.stdout, process.stdout);
  prefix(child.stderr, process.stderr);
  child.on('exit', (code) => process.stdout.write(`[${name}] exited with ${code}\n`));
  return child;
});

const stop = () => {
  children.forEach((child) => child.kill('SIGTERM'));
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
