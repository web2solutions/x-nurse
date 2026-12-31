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
  jobs: Record<string, {
    steps: Step[];
    environment?: Record<string, string>;
    parallelism?: number;
  }>;
  workflows: unknown;
};
const configuration = YAML.parse(readFileSync('.circleci/pipeline.yml', 'utf8')) as Configuration;

it('024/AC-003.1 refuses the shared database before seeding attached products', () => {
  const guide = configuration.jobs['e2e-isolated']!.steps
    .find((step) => step.run?.command.includes('bash .circleci/test-suite.sh "e2e-guide-seed"'))!.run!;
  const service = new URL(guide.environment!.DATABASE_URL!);
  expect(service.host).toBe('127.0.0.1:5434');
  expect(service.pathname).toBe('/xnurse');
  const result = spawnSync(process.execPath, [
    '--no-env-file', '--no-orphans', '--preload', './tools/toolchain/runtime.cjs',
    'tools/e2e/guide-seed.mjs',
  ], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      CI: 'true',
      XNU_CI: 'true',
      DATABASE_URL: 'postgres://127.0.0.1:1/xnurse',
    },
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('The guide seed requires its dedicated database.');
});

it('010/T-017 retains every quality, security and real-browser acceptance command', () => {
  const checks = configuration.jobs.verification!.steps.map((step) => step.run?.command ?? '').join('\n');
  ['install:frozen', 'toolchain:check', 'lint', 'typecheck', 'typecheck:production', 'secrets']
    .forEach((command) => expect(checks).toContain(`bun run ${command}`));
  expect(checks).toContain('bash .circleci/test-suite.sh "bun-coverage"');
  ['bun audit', 'bun run guard history', '-p apps/site/tsconfig.json', '-p apps/web/tsconfig.json',
    '-p apps/backoffice-web/tsconfig.json'].forEach((command) => expect(checks).toContain(command));
  ['site', 'web', 'backoffice-web'].forEach((workspace) => {
    expect(checks.split('\n')).toContain(`bun run --filter @x-nurse/${workspace} build`);
  });
  const mainJob = configuration.jobs['e2e-main']!;
  const isolatedJob = configuration.jobs['e2e-isolated']!;
  expect(mainJob.parallelism).toBe(4);
  const main = mainJob.steps.map((step) => step.run?.command ?? '').join('\n');
  ['bash .circleci/services-main.sh', 'bash .circleci/test-suite.sh "e2e-main"',
    'write-site-stamp.ts'].forEach((command) => expect(main).toContain(command));
  expect(main).not.toContain('circleci tests split');
  expect(mainJob.environment).toMatchObject({ E2E_APPLICATION_RUNTIME: 'bun', E2E_SITE_PRODUCTION: '1' });
  const slice = mainJob.steps.find((step) => step.run?.name === 'End-to-end tests')?.run;
  expect(slice?.command).toContain('bash .circleci/test-suite.sh "e2e-main"');
  const isolated = isolatedJob.steps.map((step) => step.run?.command ?? '').join('\n');
  ['bash .circleci/services.sh', 'bash .circleci/test-suite.sh "e2e-guide-seed"',
    'bash .circleci/test-suite.sh "e2e-empty-catalog"', 'bash .circleci/test-suite.sh "e2e-site-cache"',
    'bash .circleci/test-suite.sh "e2e-catalog-ac"', 'bash .circleci/test-suite.sh "e2e-development"',
    'apps/web/src/styles.css'].forEach((command) => {
    expect(isolated).toContain(command);
  });
  expect(isolatedJob.environment).toMatchObject({ E2E_APPLICATION_RUNTIME: 'bun', E2E_SITE_PRODUCTION: '1' });
  const fanIn = configuration.jobs.e2e!.steps.map((step) => step.run?.command ?? '').join('\n');
  const before = fanIn.indexOf('browser-gate.ts before-legal');
  const legal = fanIn.indexOf('bash .circleci/test-suite.sh "e2e-legal"');
  expect(before).toBeGreaterThan(-1);
  expect(legal).toBeGreaterThan(before);
  expect(fanIn.indexOf('browser-gate.ts complete')).toBeGreaterThan(legal);
  ['e2e-main', 'e2e-isolated'].forEach((key) => {
    const serialized = JSON.stringify(configuration.jobs[key]!.steps);
    ['browser-junit', 'persist_to_workspace', 'tools/e2e/.e2e-receipts'].forEach((expected) => {
      expect(serialized).toContain(expected);
    });
  });
  expect(JSON.stringify(configuration.jobs.e2e!.steps)).toContain('attach_workspace');
  const buildNames = [
    ['e2e-main', 'Build the public site for browser tests', 0],
    ['e2e-isolated', 'Build the public site for guide-seed browser tests', 80],
    ['e2e-isolated', 'Build the public site for empty-catalog browser tests', 40],
  ] as const;
  buildNames.forEach(([job, name, offset]) => {
    const build = configuration.jobs[job]!.steps.find((step) => step.run?.name === name)?.run;
    expect(build?.command.split('\n')).toContain('bun run --filter @x-nurse/site build --webpack');
    expect(build?.command).toContain('write-site-stamp.ts');
    expect(build?.environment).toMatchObject({
      API_ORIGIN: `http://127.0.0.1:${8788 + offset}`,
      NEXT_PUBLIC_API_URL: `http://127.0.0.1:${8788 + offset}`,
      NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${5176 + offset}`,
      NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${3100 + offset}`,
    });
  });
  const development = isolatedJob.steps.find((step) => step.run?.name === 'Bun-hosted development browser smoke')?.run;
  expect(development?.environment).toMatchObject({ E2E_APPLICATION_RUNTIME: 'bun', E2E_SITE_PRODUCTION: '0' });
  const services = readFileSync('.circleci/services.sh', 'utf8');
  ['postgres:5432', 'postgres-empty:5433', 'postgres-guide:5434', '127.0.0.1:8025:8025',
    '127.0.0.1:6399:6379']
    .forEach((service) => expect(services).toContain(service));
  const mainServices = readFileSync('.circleci/services-main.sh', 'utf8');
  ['127.0.0.1:5432:5432', '127.0.0.1:8025:8025'].forEach((service) => expect(mainServices).toContain(service));
});

it('010/T-018 isolates the write key in the main-only job after both required gates', () => {
  ['coverage-order', 'verification', 'checks', 'e2e-main', 'e2e-isolated', 'panel-e2e', 'e2e'].forEach((job) => {
    expect(configuration.jobs[job]!.steps.some((step) => step.add_ssh_keys)).toBe(false);
  });
  expect(configuration.workflows).toMatchObject({
    CI: {
      jobs: [
        'coverage-order', { verification: { requires: ['coverage-order'] } }, { checks: { requires: ['verification'] } },
        { 'e2e-main': {} }, { 'e2e-isolated': {} }, { 'panel-e2e': {} }, {
          e2e: { requires: ['e2e-main', 'e2e-isolated', 'panel-e2e'] },
        }, { 'zap-baseline': {} }, { 'only-dev': {} }, { 'dev-verified': { requires: ['checks', 'e2e', 'zap-baseline'] } }, {
          'hosted-catalog-seed': {
            context: 'x-nurse-hosted-catalog',
            requires: ['checks', 'e2e', 'zap-baseline'],
            filters: 'pipeline.git.branch == "main" and pipeline.parameters.hosted-refresh',
          },
        }, {
          'release-build': { requires: ['checks', 'e2e', 'zap-baseline'] },
        }, {
          'release-publish': { context: 'x-nurse-release', requires: ['release-build'] },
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
  expect(synchronization).toContain('git merge-base --is-ancestor origin/dev "$XNU_CI_SHA"');
  expect(synchronization).toContain('git push origin "$XNU_CI_SHA:refs/heads/dev"');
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
    'bash .circleci/zap-baseline.sh build', 'bash .circleci/zap-baseline.sh verify'].forEach((command) => {
    expect(commands).toContain(command);
  });
  expect(zap.environment).toMatchObject({ API_PORT: '8788' });
  const cleanup = zap.steps.find((step) => step.run?.name === 'Close only owned job containers and processes')?.run;
  expect(cleanup?.when).toBe('always');
  expect(cleanup?.command).toContain('bash .circleci/zap-baseline.sh stop');
  // The scan must never fail on WARN alerts: the header gaps are Planned rows (005/T-029,
  // 003/T-101); the gate answers the XNU-70 done-when "no high ZAP alerts" only.
  const script = readFileSync('.circleci/zap-baseline.sh', 'utf8');
  expect(script).toContain('verify) serve; scan all ;;');
  expect(script).toContain('zap-baseline.py');
  expect(script).toContain(' -I');
});

it('010/T-017 preserves the caller PATH in the BASH_ENV export (XNU-161)', () => {
  const bootstrap = readFileSync('.circleci/bootstrap.sh', 'utf8');
  expect(bootstrap).not.toContain('node_bin');
  expect(bootstrap).not.toContain('node_version');
  // A baked literal PATH in BASH_ENV clobbers the package .bin prefixes the package
  // manager injects for non-interactive lifecycle shells; on CircleCI that failed the
  // trusted argon2 install with `cross-env: command not found` (exit 127).
  expect(bootstrap).not.toContain('"$bun_bin:$PATH"');
  expect(bootstrap).toContain('"$bun_bin:\\$PATH"');
  expect(bootstrap).toContain('circleci testsuite --help');
  expect(bootstrap).toContain('circleci extension install testsuite');
  const probe = spawnSync('bash', ['-c', [
    'bun_bin=/ci/bun',
    'PATH="/ws/node_modules/.bin:/shim:/usr/bin:/bin"',
    "line=$(printf 'case \":$PATH:\" in *\":%s:\"*) ;; *) export PATH=\"%s\" ;; esac\\n' \"$bun_bin\" \"$bun_bin:\\$PATH\")",
    'eval "$line"',
    'case ":$PATH:" in *":/ws/node_modules/.bin:"*) exit 0;; *) exit 1;; esac',
  ].join('; ')], { encoding: 'utf8' });
  expect(probe.status, probe.stderr).toBe(0);
});

it('010/T-017 validates shell syntax and refuses sync from a non-main branch', () => {
  ['bootstrap', 'continue', 'decide-provider', 'docker-run-retry', 'provider', 'services', 'services-main',
    'sync-dev', 'zap-baseline', 'hosted-catalog-seed', 'keep-e2e-status', 'test-suite'].forEach((name) => {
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
    env: { ...runner, XNU_CI_BRANCH: 'feature', XNU_CI_SHA: 'a'.repeat(40) }, encoding: 'utf8',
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
        XNU_CI_BRANCH: 'main',
        XNU_CI_SHA: 'a'.repeat(40),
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
  expect(script).toContain('if [ "$code" -eq 0 ]; then');
  expect(script).toContain('MIGRATION_DATABASE_URL="$migration_url"');
  expect(script).toContain('DATABASE_URL="$database_url"');
  expect(script).toContain('git diff --name-only');
  expect(script).toContain('createHmac');
  expect(script).toContain('bun --no-env-file --preload ./tools/toolchain/runtime.cjs -e');
  expect(script).not.toContain('HOSTED_CATALOG_INPUTS_MATCH');
  expect(script).not.toContain('openssl dgst');
  expect(script).not.toContain('GitHub Actions');
});

it('024/T-014 runs both coverage workers, static checks and one global gate', () => {
  const order = JSON.stringify(configuration.jobs['coverage-order']!.steps);
  expect(order).toContain('v1-xnu-bun-timings-dev-0-');
  expect(order).toContain('persist_to_workspace');
  expect(order).toContain('coverage-order.json');
  expect(order).toContain('tools/affected/src/cli.ts order');
  const { steps, parallelism } = configuration.jobs.verification!;
  expect(JSON.stringify(steps)).toContain('attach_workspace');
  expect(JSON.stringify(steps)).not.toContain('v1-xnu-bun-timings-dev-0-');
  expect(parallelism).toBe(3);
  const validate = steps.find((step) => step.run?.name === 'Validate checks partition')!.run!;
  ['0', '1', '2', '3', '', '00'].forEach((index) => {
    const run = (total: string) => spawnSync('bash', ['-eo', 'pipefail', '-c', validate.command], {
      env: { XNU_CI_NODE_INDEX: index, XNU_CI_NODE_TOTAL: total },
    }).status;
    expect(run('3') === 0).toBe(['0', '1', '2'].includes(index));
    expect(run('2')).not.toBe(0);
    expect(run('1')).not.toBe(0);
  });
  const commands = steps.flatMap((step) => step.run?.command ?? []);
  const coverage = commands.filter((command) => command.includes('bash .circleci/test-suite.sh "bun-coverage"'));
  expect(coverage).toHaveLength(1);
  expect(coverage[0]).toContain('[ "$XNU_CI_NODE_INDEX" != 2 ] || exit 0');
  expect(coverage[0]).toContain('CIRCLE_NODE_INDEX=0 CIRCLE_NODE_TOTAL=1');
  const staticChecks = commands
    .filter((command) => command.includes('[ "$XNU_CI_NODE_INDEX" = 2 ] || exit 0'))
    .join('\n');
  expect(staticChecks).not.toContain('test:coverage');
  expect(staticChecks).not.toContain('bun-coverage');
  ['bun run lint', 'bun run typecheck', 'bun run secrets', 'bun audit', 'bun run --filter',
    'bun run guard history'].forEach((gate) => expect(staticChecks).toContain(gate));
  const fanIn = configuration.jobs.checks!;
  expect(fanIn.parallelism ?? 1).toBe(1);
  const aggregate = fanIn.steps.map((step) => step.run?.command ?? '').join('\n');
  expect(aggregate.match(/bun run test:coverage/g)).toHaveLength(1);
  expect(JSON.stringify(steps)).toContain('coverage-parts');
  expect(JSON.stringify(fanIn.steps)).toContain('attach_workspace');
  expect(JSON.stringify(fanIn.steps)).toContain('coverage/lcov.info');
  const config = readFileSync('.circleci/pipeline.yml', 'utf8').split('  e2e-main:')[0]!;
  expect(config).toContain('v1-xnu-bun-timings-dev-0-');
  expect(config).toMatch(/equal: \[dev, << pipeline.git.branch >>\][\s\S]*save_cache:[\s\S]*xnu-bun-timings-v1/);
});

it('024/AC-013.1 fails on any scanner error, malformed report or stale report', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'xnu zap '));
  try {
    const script = path.join(dir, 'zap.sh');
    writeFileSync(script, readFileSync('.circleci/zap-baseline.sh', 'utf8')
      .replace('REPORTS="$ROOT/zap-reports"', 'REPORTS="$TEST_ROOT/reports"'));
    writeFileSync(path.join(dir, 'curl'), '#!/bin/sh\necho "$@" >> "$TEST_ROOT/probes"\n', { mode: 0o700 });
    writeFileSync(path.join(dir, 'docker'), `#!/bin/bash
set -eu
while [ "$#" -gt 0 ]; do
  case "$1" in
    -v) work="\${2%:/zap/wrk:rw}"; shift ;;
    -r) html="$2"; shift ;;
    -J) json="$2"; shift ;;
    -t) origin="$2"; shift ;;
  esac
  shift
done
echo "$html" >> "$TEST_ROOT/calls"
if [ "$FAIL" = "$html" ]; then exit 3; fi
if [ "$FAIL" = "absent" ]; then exit 0; fi
if [ "$FAIL" = "wrong-target" ]; then origin=http://127.0.0.1:9999; fi
echo "<html><body>Report for $origin</body></html>" > "$work/$html"
if [ "$FAIL" = "broken-html" ]; then echo error > "$work/$html"; fi
if [ "$FAIL" = "invalid" ]; then echo error > "$work/$json"
elif [ "$FAIL" = "no-origin" ]; then echo '{"site":[{"alerts":[]}]}' > "$work/$json"
else printf '{"site":[{"@name":"%s","alerts":[]}]}' "$origin" > "$work/$json"; fi
`, { mode: 0o700 });
    [
      '', 'zap-site.html', 'zap-web.html', 'zap-backoffice.html', 'absent', 'invalid',
      'no-origin', 'wrong-target', 'broken-html',
    ]
      .forEach((failure) => {
        writeFileSync(path.join(dir, 'calls'), '');
        writeFileSync(path.join(dir, 'probes'), '');
        const result = spawnSync('bash', [script, 'scan', 'all'], {
          env: { TEST_ROOT: dir, PATH: `${dir}:${process.env.PATH}`, FAIL: failure },
          encoding: 'utf8',
        });
        expect(result.status === 0, result.stderr).toBe(failure === '');
        const probes = readFileSync(path.join(dir, 'probes'), 'utf8').trim().split('\n');
        expect(probes).toHaveLength(3);
        probes.forEach((line) => expect(line).toMatch(/--max-time ([1-9]|[12][0-9]|30) /u));
        expect(readFileSync(path.join(dir, 'calls'), 'utf8').trim().split('\n').sort())
          .toEqual(['zap-backoffice.html', 'zap-site.html', 'zap-web.html']);
      });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('024/FR-013 bounds worker logs without hiding a failed test or its location', () => {
  const job = configuration.jobs.verification!.steps
    .find((step) => step.run?.command.includes('bash .circleci/test-suite.sh "bun-coverage"'))!.run!;
  expect(job.command).toContain('set -eo pipefail');
  expect(job.command).toMatch(/bash \.circleci\/test-suite\.sh "bun-coverage"[\s\S]+git diff --quiet HEAD -- seed tools\/guide-insights\/data/u);
  expect(job.command).toContain('bash .circleci/test-suite.sh "bun-coverage" 2>&1 | bash .circleci/coverage-log.sh');
  const lines = [
    'Bun coverage using normal full discovery and order.',
    'apps/site/src/site-pages.test.ts:',
    'error: expect(received).toBe(expected)',
    '  private-response'.repeat(20000),
    '   at <anonymous> (/home/circleci/project/apps/site/src/site-pages.test.ts:256:43)',
    '(fail) 024/AC-006.2 private-response',
    'apps/site/src/unrelated.test.ts:',
    '1 test failed:',
    '(fail) 024/AC-006.2 private-response',
    ' 3 pass', ' 1 fail', 'Ran 4 tests across 2 files. [3.12s]',
    'error: Invalid coverage order identity.',
    'error: Missing selector [data-testid="prov-confirmer-protein"]',
    'error: Missing text matching /secret/',
  ];
  const filtered = spawnSync('bash', [
    '-eo', 'pipefail', '-c', '(cat; exit 17) | bash .circleci/coverage-log.sh',
  ], { encoding: 'utf8', input: lines.join('\n') });
  expect(filtered.status).toBe(17);
  expect(filtered.stdout).toContain('Bun coverage using normal full discovery and order.');
  expect(filtered.stdout).not.toContain('private-response');
  expect(filtered.stdout).toContain('apps/site/src/site-pages.test.ts:256:43');
  expect(filtered.stdout).toContain('apps/site/src/site-pages.test.ts: failed');
  expect(filtered.stdout).not.toContain('unrelated.test.ts: failed');
  expect(filtered.stdout).toContain('1 fail');
  expect(filtered.stdout).toContain('error: Invalid coverage order identity.');
  expect(filtered.stdout).not.toContain('prov-confirmer-protein');
  expect(filtered.stdout).not.toContain('Missing text matching');
  expect(filtered.stdout.length).toBeLessThan(500);
});

it('024/T-012 waits for both the ZAP image and all builds before scanning', () => {
  const { steps } = (configuration.jobs['zap-baseline']!);
  const build = steps.find((s) => s.run?.command.includes('zap-baseline.sh build'))?.run?.command;
  expect(build).toContain('bash .circleci/zap-baseline.sh pull &');
  const script = readFileSync('.circleci/zap-baseline.sh', 'utf8');
  expect(script).toContain('pull) docker pull "$ZAP_IMAGE"');
  ['pull', 'build', 'neither'].forEach((failure) => {
    const command = `bash() { test "$2" != "$FAIL"; }\n${build}`;
    const run = spawnSync('bash', ['-c', command], { env: { FAIL: failure } });
    expect(run.status).toBe(failure === 'neither' ? 0 : 1);
  });
});

it('027/AC-004.1 replaces the legacy browser split with named test suites', () => {
  const config = readFileSync('.circleci/pipeline.yml', 'utf8');
  expect(config).not.toContain('circleci tests split');
  expect(config).not.toContain('circleci tests glob');
  ['bun-coverage', 'e2e-main', 'e2e-site-cache', 'e2e-guide-seed', 'e2e-empty-catalog',
    'e2e-catalog-ac', 'e2e-development', 'e2e-legal'].forEach((suite) => {
    expect(config).toContain(`bash .circleci/test-suite.sh "${suite}"`);
  });
});

it('027/AC-007.1 uploads unit results once and keeps one browser store path', () => {
  const suites = readFileSync('.circleci/test-suites.yml', 'utf8');
  expect(suites).toContain('name: bun-coverage');
  expect(suites).toMatch(/name: bun-coverage[\s\S]*store-test-results: true/);
  expect(JSON.stringify(configuration.jobs.verification!.steps)).not.toContain('store_test_results');
  ['e2e-main', 'e2e-isolated', 'e2e'].forEach((job) => {
    const serialized = JSON.stringify(configuration.jobs[job]!.steps);
    expect(serialized).toContain('store_test_results');
    expect(serialized).toContain('browser-junit');
  });
  expect(suites).not.toMatch(/name: e2e-[\s\S]*store-test-results: true/);
});

it('027/AC-008.1 leaves credit-charged Smarter Testing options off', () => {
  const suites = readFileSync('.circleci/test-suites.yml', 'utf8');
  ['test-impact-analysis', 'dynamic-test-splitting', 'max-auto-rerun', 'auto-rerun-duration']
    .forEach((option) => expect(suites).not.toContain(option));
  expect(readFileSync('.circleci/pipeline.yml', 'utf8')).not.toContain('dynamic-parallelism');
});

it('027 review: browser jobs restore the assigned slice before a failed rerun', () => {
  const main = JSON.stringify(configuration.jobs['e2e-main']!.steps);
  const isolated = JSON.stringify(configuration.jobs['e2e-isolated']!.steps);
  const legal = JSON.stringify(configuration.jobs.e2e!.steps);
  expect(main).toContain('v1-xnu-e2e-slice-{{ .Revision }}-e2e-main-{{ .Environment.CIRCLE_NODE_INDEX }}');
  expect(isolated).toContain('v1-xnu-e2e-slice-{{ .Revision }}-e2e-isolated');
  expect(legal).toContain('v1-xnu-e2e-slice-{{ .Revision }}-e2e-legal');
  ['e2e-main', 'e2e-isolated'].forEach((job) => {
    expect(JSON.stringify(configuration.jobs[job]!.steps)).toContain('tools/e2e/.e2e-slices');
  });
});

it('027/AC-010.4 saves the slice cache only after every required slice file exists', () => {
  ['e2e-main', 'e2e-isolated', 'e2e'].forEach((job) => {
    const { steps } = configuration.jobs[job]!;
    const serialized = JSON.stringify(steps);
    expect(serialized).toContain('XNU_E2E_SLICES_RESTORED');
    expect(serialized).toContain('keep-e2e-status.sh');
    expect(serialized).toContain('Restore browser test status');
    const save = steps.find((step) => step.save_cache?.key.includes('v1-xnu-e2e-slice'));
    expect(save?.save_cache?.when).toBeUndefined();
  });
  const isolatedGuard = configuration.jobs['e2e-isolated']!.steps
    .find((step) => step.run?.name === 'Keep assigned browser slices only when they exist')!.run!;
  ['e2e-site-cache', 'e2e-guide-seed', 'e2e-empty-catalog', 'e2e-catalog-ac', 'e2e-development']
    .forEach((suite) => expect(isolatedGuard.command).toContain(suite));
  expect(isolatedGuard.command).not.toContain("find tools/e2e/.e2e-slices -name '*.txt'");
});

it('027/AC-010.4 keeps the first browser failure and continues on CircleCI', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'xnu-e2e-status-'));
  const file = path.join(dir, 'status');
  try {
    const first = spawnSync('bash', ['.circleci/keep-e2e-status.sh', 'bash', '-c', 'exit 7'], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, CIRCLECI: 'true', XNU_E2E_STATUS_FILE: file },
    });
    expect(first.status, first.stderr).toBe(0);
    expect(readFileSync(file, 'utf8').trim()).toBe('7');
    const second = spawnSync('bash', ['.circleci/keep-e2e-status.sh', 'bash', '-c', 'exit 0'], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, CIRCLECI: 'true', XNU_E2E_STATUS_FILE: file },
    });
    expect(second.status, second.stderr).toBe(0);
    expect(readFileSync(file, 'utf8').trim()).toBe('7');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('026/AC-011.1, 027/AC-010.5 stops the job at the first failed browser suite on GitHub Actions', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'xnu-e2e-status-'));
  const file = path.join(dir, 'status');
  const run = (code: number) => spawnSync('bash', ['.circleci/keep-e2e-status.sh', 'bash', '-c', `exit ${code}`], {
    env: { PATH: process.env.PATH, XNU_E2E_STATUS_FILE: file },
  }).status;
  try {
    expect(run(0)).toBe(0);
    expect(run(7)).toBe(7);
    expect(readFileSync(file, 'utf8').trim()).toBe('7');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('027/AC-009.1 keeps the required status names and the local complete commands', () => {
  expect(configuration.jobs.checks).toBeDefined();
  expect(configuration.jobs.e2e).toBeDefined();
  expect(configuration.jobs['zap-baseline']).toBeDefined();
  const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts: Record<string, string>;
  };
  expect(manifest.scripts['test:coverage']).toContain('tools/affected/src/cli.ts coverage');
  expect(manifest.scripts.e2e).toContain('tools/e2e/local-database.mjs');
});
