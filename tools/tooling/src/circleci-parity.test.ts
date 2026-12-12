import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';

type Step = {
  run?: { name: string; command: string; environment?: Record<string, string> };
  add_ssh_keys?: unknown;
};
type Configuration = {
  jobs: Record<string, { steps: Step[]; environment?: Record<string, string> }>;
  workflows: unknown;
};
const configuration = YAML.parse(readFileSync('.circleci/config.yml', 'utf8')) as Configuration;

it('010/T-017 retains every quality, security and real-browser acceptance command', () => {
  const checks = configuration.jobs.checks!.steps.map((step) => step.run?.command ?? '').join('\n');
  ['install:frozen', 'toolchain:check', 'lint', 'typecheck', 'typecheck:production', 'test:coverage', 'secrets']
    .forEach((command) => expect(checks).toContain(`bun run ${command}`));
  ['bun audit', 'bun run guard history', '-p apps/site/tsconfig.json', '-p apps/web/tsconfig.json',
    '-p apps/backoffice-web/tsconfig.json'].forEach((command) => expect(checks).toContain(command));
  ['site', 'web', 'backoffice-web'].forEach((workspace) => {
    expect(checks.split('\n')).toContain(`bun run --filter @x-nurse/${workspace} build`);
  });
  const browser = configuration.jobs.e2e!.steps.map((step) => step.run?.command ?? '').join('\n');
  ['bash .circleci/services.sh', 'bun run e2e', 'bun run e2e:guide-seed', 'bun run e2e:empty-catalog',
    'playwright.development.config.ts', 'apps/web/src/styles.css'].forEach((command) => expect(browser).toContain(command));
  expect(configuration.jobs.e2e!.environment).toMatchObject({ E2E_APPLICATION_RUNTIME: 'node', E2E_SITE_PRODUCTION: '1' });
  const main = configuration.jobs.e2e!.steps.find((step) => step.run?.name === 'End-to-end tests')?.run;
  expect(main?.command.split('\n')).toContain('timeout --signal=TERM --kill-after=10s 30m bun run e2e');
  const buildNames = ['Build the public site for browser tests', 'Build the public site for guide-seed browser tests',
    'Build the public site for empty-catalog browser tests'];
  const offsets = [0, 80, 40];
  buildNames.forEach((name, index) => {
    const build = configuration.jobs.e2e!.steps.find((step) => step.run?.name === name)?.run;
    expect(build?.command.split('\n')).toContain('bun run --filter @x-nurse/site build --webpack');
    expect(build?.environment).toMatchObject({
      API_ORIGIN: `http://127.0.0.1:${8788 + offsets[index]!}`,
      NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${5176 + offsets[index]!}`,
      NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${3100 + offsets[index]!}`,
    });
  });
  const development = configuration.jobs.e2e!.steps.find((step) => step.run?.name === 'Bun-hosted development browser smoke')?.run;
  expect(development?.environment).toMatchObject({ E2E_APPLICATION_RUNTIME: 'bun', E2E_SITE_PRODUCTION: '0' });
  const services = readFileSync('.circleci/services.sh', 'utf8');
  ['postgres:5432', 'postgres-empty:5433', 'postgres-guide:5434', '127.0.0.1:8025:8025']
    .forEach((service) => expect(services).toContain(service));
});

it('010/T-018 isolates the write key in the main-only job after both required gates', () => {
  ['checks', 'e2e'].forEach((job) => expect(configuration.jobs[job]!.steps.some((step) => step.add_ssh_keys)).toBe(false));
  expect(configuration.workflows).toMatchObject({
    CI: {
      jobs: [
        'checks', 'e2e', {
          'sync-dev': { context: 'x-nurse-dev-sync', requires: ['checks', 'e2e'], filters: { branches: { only: 'main' } } },
        },
      ],
    },
  });
  expect(configuration.jobs['sync-dev']!.steps.some((step) => step.add_ssh_keys)).toBe(false);
  const synchronization = readFileSync('.circleci/sync-dev.sh', 'utf8');
  expect(synchronization).toContain('git merge-base --is-ancestor origin/dev "$CIRCLE_SHA1"');
  expect(synchronization).toContain('git push origin "$CIRCLE_SHA1:refs/heads/dev"');
  expect(synchronization).toContain('StrictHostKeyChecking=yes');
  expect(synchronization).toContain('IdentitiesOnly=yes');
  expect(synchronization).not.toContain('--force');
  expect(synchronization).toContain('XNU_DEV_SYNC_SSH_KEY:?');
  expect(synchronization.indexOf('unset XNU_DEV_SYNC_SSH_KEY')).toBeLessThan(synchronization.indexOf('git fetch'));
  expect(synchronization).toContain('trap \'rm -rf -- "$key_dir"\' EXIT');
});

it('010/T-017 validates shell syntax and refuses sync from a non-main branch', () => {
  ['bootstrap', 'services', 'sync-dev'].forEach((name) => {
    const result = spawnSync('bash', ['-n', `.circleci/${name}.sh`], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  });
  const refused = spawnSync('bash', ['.circleci/sync-dev.sh'], {
    env: { ...process.env, CIRCLE_BRANCH: 'feature', CIRCLE_SHA1: 'a'.repeat(40) }, encoding: 'utf8',
  });
  expect(refused.status).not.toBe(0);
  const fixture = mkdtempSync(path.join(tmpdir(), 'xnu missing sync credential '));
  const called = path.join(fixture, 'git-called');
  try {
    writeFileSync(path.join(fixture, 'git'), `#!/bin/sh\nprintf called > '${called}'\nexit 99\n`, { mode: 0o700 });
    const missing = spawnSync('bash', ['.circleci/sync-dev.sh'], {
      env: {
        ...process.env,
        PATH: `${fixture}${path.delimiter}${process.env.PATH ?? ''}`,
        CIRCLE_BRANCH: 'main',
        CIRCLE_SHA1: 'a'.repeat(40),
        XNU_DEV_SYNC_SSH_KEY: '',
      },
      encoding: 'utf8',
    });
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('restricted dev-sync context credential is missing');
    expect(existsSync(called)).toBe(false);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
