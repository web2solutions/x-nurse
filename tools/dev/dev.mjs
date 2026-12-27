import EngineeringProcess from '../tooling/engineering-process.mjs';
import OwnedServices from '../tooling/owned-services.mjs';
import '../tooling/optional-env.mjs';
// bun run dev: brings up the whole local stack on real Postgres (AGENTS.md section 9).
// 1. creates .env from .env.example when missing; 2. starts Postgres in Docker and waits until
// it is healthy; 3. applies the migrations; 4. imports the guides and the glossary,
// matched by slug, so a second run adds no copy; 5. runs the API and the three web apps together.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

// A new .env gets its own random keys, so no two machines share an operator or health-field key.
if (!existsSync(`${root}.env`)) {
  const example = readFileSync(`${root}.env.example`, 'utf8');
  const key = randomBytes(32).toString('base64');
  const healthKey = randomBytes(32).toString('base64');
  const env = example
    .replace(/^OPERATOR_SECRET_KEY=$/mu, `OPERATOR_SECRET_KEY=${key}`)
    .replace(/^HEALTH_FIELD_KEYS=$/mu, `HEALTH_FIELD_KEYS=k1:${healthKey}`);
  writeFileSync(`${root}.env`, env, {
    mode: 0o600,
  });
  process.stdout.write('dev: created .env from .env.example with new OPERATOR_SECRET_KEY and HEALTH_FIELD_KEYS\n');
}

const tooling = new EngineeringProcess(root);
tooling.docker(['compose', 'up', '-d', '--wait']);
tooling.step(['run', 'db:migrate']);
tooling.step(['run', 'seed:guides']);

const services = new OwnedServices(tooling);
services.start([
  ['api', ['run', '--filter', '@x-nurse/api', 'dev']],
  ['web', ['run', '--filter', '@x-nurse/web', 'dev']],
  ['backoffice', ['run', '--filter', '@x-nurse/backoffice-web', 'dev']],
  ['site', ['run', '--filter', '@x-nurse/site', 'dev']],
]);
process.on('SIGINT', () => { void services.stop(0); });
process.on('SIGTERM', () => { void services.stop(0); });
