import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, describe, expect, it,
} from 'bun:test';

// 019/T-001: the hosted catalog seed script skips, retries, and refuses missing
// credentials without printing them. Tests drive the real script with a stub `bun`.

const script = path.resolve('.circleci/hosted-catalog-seed.sh');
const fixtures: string[] = [];

afterEach(() => {
  fixtures.splice(0).forEach((directory) => {
    rmSync(directory, { recursive: true, force: true });
  });
});

function runnerEnv(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== 'BASH_ENV' && key !== 'ENV'),
  );
}

function fixture(): {
  dir: string;
  state: string;
  log: string;
  bin: string;
} {
  const dir = mkdtempSync(path.join(tmpdir(), 'xnu hosted catalog seed '));
  fixtures.push(dir);
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  const log = path.join(dir, 'bun.log');
  writeFileSync(path.join(bin, 'bun'), `#!/bin/sh
printf '%s\\n' "$*" >> '${log}'
printf 'APP_ENV=%s GUIDE_SEED=%s\\n' "\${APP_ENV-}" "\${GUIDE_SEED-unset}" >> '${log}'
if [ "\${HOSTED_CATALOG_FAIL-}" = migrate ] && [ "$1" = run ] && [ "$2" = db:migrate ]; then
  printf 'could not connect to %s\\n' "$DATABASE_URL" >&2
  exit 1
fi
if [ "\${HOSTED_CATALOG_FAIL-}" = seed ] && [ "$1" = run ] && [ "$2" = seed ]; then
  printf 'seed failed for %s\\n' "$DATABASE_URL" >&2
  exit 1
fi
exit 0
`, { mode: 0o700 });
  chmodSync(path.join(bin, 'bun'), 0o700);
  return {
    dir, state: path.join(dir, 'state'), log, bin,
  };
}

function runSeed(
  box: ReturnType<typeof fixture>,
  extra: Record<string, string> = {},
): SpawnSyncReturns<string> {
  return spawnSync('bash', [script], {
    encoding: 'utf8',
    env: {
      ...runnerEnv(),
      PATH: `${box.bin}${path.delimiter}${process.env.PATH ?? ''}`,
      CIRCLE_BRANCH: 'main',
      CIRCLE_SHA1: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      MIGRATION_DATABASE_URL: 'postgres://owner:secret-owner@db.example/xnurse',
      DATABASE_URL: 'postgres://api:secret-api@db.example/xnurse',
      HOSTED_CATALOG_STATE_FILE: box.state,
      HOSTED_CATALOG_SKIP_FETCH: '1',
      ...extra,
    },
  });
}

describe('hosted catalog seed script (019)', () => {
  it('019/AC-004.1 refuses a branch that is not main', () => {
    const box = fixture();
    const refused = runSeed(box, { CIRCLE_BRANCH: 'dev' });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr + refused.stdout).toContain('runs only on main');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-005.1 fails when a remote credential is missing and prints no secret', () => {
    const box = fixture();
    const missing = runSeed(box, { DATABASE_URL: '', MIGRATION_DATABASE_URL: '' });
    expect(missing.status).not.toBe(0);
    const output = `${missing.stdout}${missing.stderr}`;
    expect(output).toContain('remote database credential is missing');
    expect(output).not.toContain('postgres://');
    expect(output).not.toContain('secret-owner');
    expect(output).not.toContain('secret-api');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-003.3 refreshes when no success is recorded, even with no seed change', () => {
    const box = fixture();
    const first = runSeed(box);
    expect(first.status, first.stderr).toBe(0);
    const log = readFileSync(box.log, 'utf8');
    expect(log).toContain('run db:migrate');
    expect(log).toContain('run seed');
    expect(log).toContain('APP_ENV=production');
    expect(log).toContain('GUIDE_SEED=unset');
    expect(readFileSync(box.state, 'utf8')).toContain('status=success');
    expect(`${first.stdout}${first.stderr}`).not.toContain('postgres://');
  });

  it('019/AC-003.1 skips only after a recorded success whose seed inputs still match', () => {
    const box = fixture();
    writeFileSync(box.state, [
      'status=success',
      'commit=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      'inputs=match',
      '',
    ].join('\n'));
    const skipped = runSeed(box, { HOSTED_CATALOG_INPUTS_MATCH: '1' });
    expect(skipped.status, skipped.stderr).toBe(0);
    expect(`${skipped.stdout}${skipped.stderr}`).toContain('skipped');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/FR-001 refreshes when a committed seed input changed since the last success', () => {
    const box = fixture();
    writeFileSync(box.state, [
      'status=success',
      'commit=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      'inputs=old',
      '',
    ].join('\n'));
    const refreshed = runSeed(box, { HOSTED_CATALOG_INPUTS_MATCH: '0' });
    expect(refreshed.status, refreshed.stderr).toBe(0);
    expect(readFileSync(box.log, 'utf8')).toContain('run seed');
  });

  it('019/AC-003.2 retries after a failed refresh even when seed inputs still match', () => {
    const box = fixture();
    writeFileSync(box.state, [
      'status=failed',
      'commit=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      '',
    ].join('\n'));
    const retried = runSeed(box, { HOSTED_CATALOG_INPUTS_MATCH: '1' });
    expect(retried.status, retried.stderr).toBe(0);
    expect(readFileSync(box.log, 'utf8')).toContain('run db:migrate');
  });

  it('019/FR-005 records failure and redacts the credential when migrate fails', () => {
    const box = fixture();
    const failed = runSeed(box, { HOSTED_CATALOG_FAIL: 'migrate' });
    expect(failed.status).not.toBe(0);
    const output = `${failed.stdout}${failed.stderr}`;
    expect(output).not.toContain('secret-owner');
    expect(output).not.toContain('secret-api');
    expect(output).not.toContain('postgres://owner');
    expect(readFileSync(box.state, 'utf8')).toContain('status=failed');
  });

  it('019/FR-002 sets APP_ENV=production and leaves GUIDE_SEED unset', () => {
    const box = fixture();
    const ran = runSeed(box, { GUIDE_SEED: 'off', APP_ENV: 'development' });
    expect(ran.status, ran.stderr).toBe(0);
    const log = readFileSync(box.log, 'utf8');
    expect(log).toContain('APP_ENV=production');
    expect(log).toContain('GUIDE_SEED=unset');
  });

  it('019/FR-006 signs the catalog refresh with the first rotation secret', () => {
    const box = fixture();
    const curlLog = path.join(box.dir, 'curl.log');
    writeFileSync(path.join(box.bin, 'curl'), `#!/bin/sh
printf '%s\\n' "$*" >> '${curlLog}'
printf '204'
`, { mode: 0o700 });
    chmodSync(path.join(box.bin, 'curl'), 0o700);
    const ran = runSeed(box, {
      SITE_URL: 'https://site.example',
      SITE_REFRESH_SECRET: 'first-secret,second-secret',
    });
    expect(ran.status, ran.stderr).toBe(0);
    const curl = readFileSync(curlLog, 'utf8');
    expect(curl).toContain('https://site.example/internal/refresh');
    expect(curl).not.toContain('first-secret');
    expect(curl).not.toContain('second-secret');
    expect(`${ran.stdout}${ran.stderr}`).not.toContain('first-secret');
    const signature = /x-signature: ([0-9a-f]+)/u.exec(curl)?.[1];
    const timestamp = /x-timestamp: ([0-9]+)/u.exec(curl)?.[1];
    expect(signature).toBeTruthy();
    expect(timestamp).toBeTruthy();
    const expected = spawnSync('openssl', [
      'dgst', '-sha256', '-hmac', 'first-secret',
    ], {
      encoding: 'utf8',
      input: `${timestamp}{"tags":["catalog"]}`,
    });
    expect(signature).toBe(expected.stdout.trim().split(/\s+/u).at(-1));
  });
});
