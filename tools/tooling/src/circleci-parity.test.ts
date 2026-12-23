import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';

type Step = {
  run?: { name: string; command: string; environment?: Record<string, string>; when?: string };
  add_ssh_keys?: unknown;
  save_cache?: { key: string; paths: string[]; when?: string };
  restore_cache?: { keys: string[] };
  when?: string;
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
  expect(main?.command.split('\n')).toContain('timeout --signal=TERM --kill-after=10s 40m bun run e2e');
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
        'checks', 'e2e', 'zap-baseline', {
          'hosted-catalog-seed': {
            context: 'x-nurse-hosted-catalog',
            requires: ['checks', 'e2e', 'zap-baseline'],
            filters: { branches: { only: 'main' } },
          },
        }, {
          'sync-dev': {
            context: 'x-nurse-dev-sync',
            requires: ['checks', 'e2e', 'zap-baseline'],
            filters: { branches: { only: 'main' } },
          },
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

it('010/T-017 runs the ZAP baseline of the three front ends as a required gate (XNU-70)', () => {
  const zap = configuration.jobs['zap-baseline']!;
  expect(zap).toBeDefined();
  const commands = zap.steps.map((step) => step.run?.command ?? '').join('\n');
  // Serve and the scans share one step on purpose: no host process may need to
  // outlive its step on the machine executor.
  ['bash .circleci/zap-baseline.sh services', 'bash .circleci/zap-baseline.sh migrate',
    'bash .circleci/zap-baseline.sh build', 'bash .circleci/zap-baseline.sh serve',
    'bash .circleci/zap-baseline.sh scan all'].forEach((command) => {
    expect(commands).toContain(command);
  });
  expect(zap.environment).toMatchObject({ API_PORT: '8788' });
  const cleanup = zap.steps.find((step) => step.run?.name === 'Close only owned job containers and processes')?.run;
  expect(cleanup?.when).toBe('always');
  expect(cleanup?.command).toContain('bash .circleci/zap-baseline.sh stop');
  // The scan must never fail on WARN alerts: the header gaps are Planned rows (005/T-029,
  // 003/T-101); the gate answers the XNU-70 done-when "no high ZAP alerts" only.
  const script = readFileSync('.circleci/zap-baseline.sh', 'utf8');
  expect(script).toContain('zap-baseline.py');
  expect(script).toContain(' -I');
});

it('010/T-017 preserves the caller PATH in the BASH_ENV export (XNU-161)', () => {
  const bootstrap = readFileSync('.circleci/bootstrap.sh', 'utf8');
  // A baked literal PATH in BASH_ENV clobbers the package .bin prefixes the package
  // manager injects for non-interactive lifecycle shells; on CircleCI that failed the
  // trusted argon2 install with `cross-env: command not found` (exit 127).
  expect(bootstrap).not.toContain('"$bun_bin:$node_bin:$PATH"');
  expect(bootstrap).toContain('"$bun_bin:$node_bin:\\$PATH"');
  const probe = spawnSync('bash', ['-c', [
    'bun_bin=/ci/bun node_bin=/ci/node',
    'PATH="/ws/node_modules/.bin:/shim:/usr/bin:/bin"',
    "line=$(printf 'case \":$PATH:\" in *\":%s:\"*) ;; *) export PATH=\"%s\" ;; esac\\n' \"$bun_bin\" \"$bun_bin:$node_bin:\\$PATH\")",
    'eval "$line"',
    'case ":$PATH:" in *":/ws/node_modules/.bin:"*) exit 0;; *) exit 1;; esac',
  ].join('; ')], { encoding: 'utf8' });
  expect(probe.status, probe.stderr).toBe(0);
});

it('010/T-017 validates shell syntax and refuses sync from a non-main branch', () => {
  ['bootstrap', 'services', 'sync-dev', 'zap-baseline', 'hosted-catalog-seed'].forEach((name) => {
    const result = spawnSync('bash', ['-n', `.circleci/${name}.sh`], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  });
  // A runner that exports BASH_ENV (CircleCI) makes every spawned bash source the
  // engineering shell, whose own `git rev-parse` would trip the shim below; the git
  // calls under test are the ones sync-dev.sh itself makes, so drop the runner hooks.
  const runner = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== 'BASH_ENV' && key !== 'ENV'),
  );
  const refused = spawnSync('bash', ['.circleci/sync-dev.sh'], {
    env: { ...runner, CIRCLE_BRANCH: 'feature', CIRCLE_SHA1: 'a'.repeat(40) }, encoding: 'utf8',
  });
  expect(refused.status).not.toBe(0);
  const fixture = mkdtempSync(path.join(tmpdir(), 'xnu missing sync credential '));
  const called = path.join(fixture, 'git-called');
  try {
    writeFileSync(path.join(fixture, 'git'), `#!/bin/sh\nprintf called > '${called}'\nexit 99\n`, { mode: 0o700 });
    const missing = spawnSync('bash', ['.circleci/sync-dev.sh'], {
      env: {
        ...runner,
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

it('019/FR-004 runs the hosted catalog seed only on main after the required checks', () => {
  const job = configuration.jobs['hosted-catalog-seed']!;
  expect(job).toBeDefined();
  const commands = job.steps.map((step) => step.run?.command ?? '').join('\n');
  expect(commands).toContain('bash .circleci/hosted-catalog-seed.sh');
  expect(commands).toContain('. ./tools/toolchain/environment.sh');
  expect(job.steps.some((step) => step.add_ssh_keys)).toBe(false);
  const saveStep = job.steps.find((step) => step.save_cache);
  expect(saveStep?.save_cache?.key).toContain('v1-hosted-catalog-seed-main-');
  expect(saveStep?.save_cache?.when).toBe('always');
  expect(saveStep?.when).toBeUndefined();
  const script = readFileSync('.circleci/hosted-catalog-seed.sh', 'utf8');
  expect(script).toContain('APP_ENV=production');
  expect(script).toContain('unset GUIDE_SEED');
  expect(script).toContain('bun run db:migrate');
  expect(script).toContain('bun run seed');
  expect(script).toContain('NODE_EXTRA_CA_CERTS');
  expect(script).toContain('prod-ca-2021.crt');
  expect(script).toContain('700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7');
  expect(script).toContain('BEGIN CERTIFICATE');
  expect(script).toContain('hosted database certificate is not PEM');
  expect(script).toContain('hosted database certificate checksum mismatch');
  expect(script).toContain('trap \'rm -f "$ca_file"\' EXIT');
  expect(script).toContain('localhost');
  expect(script).toContain('127.0.0.1');
  expect(script).toContain('::1');
  expect(script).toContain('remote database credential is not the hosted database');
  expect(script).toContain('remote database credential is not usable');
  expect(script).toContain('if [ "$code" -eq 1 ]; then');
  expect(script).toContain('MIGRATION_DATABASE_URL="$migration_url"');
  expect(script).toContain('DATABASE_URL="$database_url"');
  expect(script).toContain('git diff --name-only');
  expect(script).toContain('createHmac');
  expect(script).toContain('NODE_OPTIONS=');
  expect(script).not.toContain('HOSTED_CATALOG_INPUTS_MATCH');
  expect(script).not.toContain('openssl dgst');
  expect(script).not.toContain('GitHub Actions');
});
