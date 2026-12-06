// pnpm dev: brings up the whole local stack on real Postgres (AGENTS.md section 9).
// 1. creates .env from .env.example when missing; 2. starts Postgres in Docker and waits until
// it is healthy; 3. applies the migrations; 4. runs the API and the three web apps together.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

function step(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    process.stderr.write(`dev: "${command} ${args.join(' ')}" failed\n`);
    process.exit(result.status ?? 1);
  }
}

if (!existsSync(`${root}.env`)) {
  copyFileSync(`${root}.env.example`, `${root}.env`);
  process.stdout.write('dev: created .env from .env.example (local-only values)\n');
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
