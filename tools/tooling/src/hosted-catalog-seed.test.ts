import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, describe, expect, it,
} from 'bun:test';

// 019/T-001: the hosted catalog seed script skips, retries, and refuses missing
// credentials without printing them. Only migration and seed writes are stubbed.
// URL checks and signing run on the pinned Bun executable without a Node fallback.
// Skip and refresh after a recorded success use a real git checkout (019/AC-003.1).

const script = path.resolve('.circleci/hosted-catalog-seed.sh');
const fixtures: string[] = [];
const seedInputs = [
  'tools/seed/data/compounds.json',
  'tools/seed/data/foods.json',
  'tools/seed/data/change-set.json',
  'tools/seed/data/demo-programs.json',
  'packages/adapters/data/sourced-nutrient-fills-3.json',
  'tools/seed/data/keto-foods.json',
  'tools/seed/data/pharmacopoeia-items.json',
  'tools/seed/data/scientific-names.json',
  'tools/seed/data/supplement-names.json',
  'tools/seed/data/glycemic-indices.json',
  'tools/seed/data/ingredient-names.json',
  'tools/seed/data/food-diets.json',
  'tools/seed/data/diets.json',
  'tools/seed/data/diet-recipes.json',
  'tools/seed/data/diet-menus.json',
  'seed/sarms-supplies.json',
  'seed/stacks.json',
  'seed/harm-control.json',
  'seed/collaterals.json',
  'seed/body-places.json',
  'seed/product-classes.json',
  'seed/product-facts.json',
  'seed/peptide-guide.json',
  'seed/peptide-guide-insights.json',
  'seed/offered-vial-mg.json',
  'seed/glossary-import.json',
  'tools/seed/src/peptide-cards.ts',
  'packages/adapters/migrations/0001.sql',
  'packages/adapters/data/food-corrections.json',
  'packages/adapters/data/keto-food-sources.json',
  'packages/adapters/data/sr-legacy-empty-fills.json',
  'packages/adapters/data/sourced-nutrient-fills.json',
  'packages/adapters/data/sourced-nutrient-fills-2.json',
  'packages/adapters/data/exercises.json',
] as const;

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

function isolatedGitEnv(): NodeJS.ProcessEnv {
  // Husky sets GIT_DIR during pre-push. Fixture git commands must ignore it,
  // or they commit onto the real branch and can mark the shared checkout bare.
  return Object.fromEntries(
    Object.entries(runnerEnv()).filter(([key]) => ![
      'GIT_DIR',
      'GIT_WORK_TREE',
      'GIT_INDEX_FILE',
      'GIT_OBJECT_DIRECTORY',
      'GIT_COMMON_DIR',
      'GIT_PREFIX',
      'GIT_NAMESPACE',
      'GIT_ALTERNATE_OBJECT_DIRECTORIES',
    ].includes(key)),
  );
}

function gitEnv(): NodeJS.ProcessEnv {
  return {
    ...isolatedGitEnv(),
    GIT_AUTHOR_NAME: 'hosted-catalog-seed-test',
    GIT_AUTHOR_EMAIL: 'hosted-catalog-seed-test@example.test',
    GIT_COMMITTER_NAME: 'hosted-catalog-seed-test',
    GIT_COMMITTER_EMAIL: 'hosted-catalog-seed-test@example.test',
  };
}

function git(cwd: string, args: readonly string[]): string {
  const ran = spawnSync('git', [...args], {
    cwd,
    encoding: 'utf8',
    env: gitEnv(),
  });
  expect(ran.status, ran.stderr).toBe(0);
  return ran.stdout.trim();
}

function writePromotion(root: string): void {
  const hash = (data: string) => createHash('sha256').update(data).digest('hex');
  const digest = (name: string) => hash(readFileSync(path.join(root, name), 'utf8'));
  const files = Object.fromEntries(seedInputs.filter((f) => f.endsWith('.json'))
    .map((name) => [name, digest(name)]));
  const name = 'tools/seed/src/peptide-cards.ts';
  files['seed/lake-derivations.json'] = hash(JSON.stringify([{ name, sha256: digest(name) }]));
  writeFileSync(path.join(root, 'tools/lake/promotion.json'), JSON.stringify({ Files: files }));
}

function writeSeedTree(root: string): void {
  seedInputs.forEach((relative) => {
    const target = path.join(root, relative);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify(relative));
  });
  mkdirSync(path.join(root, 'tools/lake/src'), { recursive: true });
  copyFileSync('tools/lake/src/export.ts', path.join(root, 'tools/lake/src/export.ts'));
  writePromotion(root);
  writeFileSync(path.join(root, 'README.md'), 'hosted catalog seed fixture\n');
}

function fixture(): {
  dir: string;
  state: string;
  log: string;
  curlLog: string;
  bin: string;
  script: string;
} {
  const dir = mkdtempSync(path.join(tmpdir(), 'xnu hosted catalog seed '));
  fixtures.push(dir);
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  const log = path.join(dir, 'bun.log');
  const curlLog = path.join(dir, 'curl.log');
  const caFile = path.resolve('.circleci/prod-ca-2021.crt');
  writeFileSync(path.join(bin, 'node'), '#!/bin/sh\nexit 127\n', { mode: 0o700 });
  writeFileSync(path.join(bin, 'bun'), `#!/bin/sh
if [ "$1" != run ]; then
  if [ "\${HOSTED_CATALOG_FAIL-}" = runtime ]; then exit 1; fi
  exec "$TEST_BUN" "$@"
fi
printf '%s\\n' "$*" >> '${log}'
printf 'APP_ENV=%s GUIDE_SEED=%s\\n' "\${APP_ENV-}" "\${GUIDE_SEED-unset}" >> '${log}'
if [ -n "\${MIGRATION_DATABASE_URL-}" ]; then
  printf 'MIGRATION_DATABASE_URL=present\\n' >> '${log}'
else
  printf 'MIGRATION_DATABASE_URL=missing\\n' >> '${log}'
fi
if [ -n "\${DATABASE_URL-}" ]; then
  printf 'DATABASE_URL=present\\n' >> '${log}'
else
  printf 'DATABASE_URL=missing\\n' >> '${log}'
fi
if [ -n "\${NODE_EXTRA_CA_CERTS-}" ] && grep -q 'BEGIN CERTIFICATE' "\${NODE_EXTRA_CA_CERTS}"; then
  printf 'NODE_EXTRA_CA_CERTS=present\\n' >> '${log}'
else
  printf 'NODE_EXTRA_CA_CERTS=missing\\n' >> '${log}'
fi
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
  writeFileSync(path.join(bin, 'curl'), `#!/bin/sh
out=''
prev=''
for arg in "$@"; do
  if [ "$prev" = '-o' ]; then
    out=$arg
  fi
  prev=$arg
done
case "$*" in
  *prod-ca-2021.crt*)
    if [ -z "$out" ]; then
      exit 1
    fi
    if [ "\${HOSTED_CATALOG_CA_STUB-}" = 'not-pem' ]; then
      printf 'not-a-certificate\\n' > "$out"
      exit 0
    fi
    if [ "\${HOSTED_CATALOG_CA_STUB-}" = 'mismatch' ]; then
      printf '%s\\n' '-----BEGIN CERTIFICATE-----' 'MIIB' '-----END CERTIFICATE-----' > "$out"
      exit 0
    fi
    cp '${caFile}' "$out"
    exit 0
    ;;
esac
printf '%s\\n' "$*" >> '${curlLog}'
printf '204'
`, { mode: 0o700 });
  chmodSync(path.join(bin, 'curl'), 0o700);
  return {
    dir, state: path.join(dir, 'state'), log, curlLog, bin, script,
  };
}

function gitFixture(): ReturnType<typeof fixture> & { commit: string } {
  const box = fixture();
  mkdirSync(path.join(box.dir, '.circleci'));
  mkdirSync(path.join(box.dir, 'tools/toolchain'), { recursive: true });
  ['.bun-version', 'tools/toolchain/runtime.cjs'].forEach((file) => {
    copyFileSync(file, path.join(box.dir, file));
  });
  copyFileSync(script, path.join(box.dir, '.circleci/hosted-catalog-seed.sh'));
  writeSeedTree(box.dir);
  git(box.dir, ['init']);
  git(box.dir, ['add', '.']);
  git(box.dir, ['commit', '-m', 'seed inputs']);
  expect(realpathSync(git(box.dir, ['rev-parse', '--show-toplevel']))).toBe(realpathSync(box.dir));
  return {
    ...box,
    script: path.join(box.dir, '.circleci/hosted-catalog-seed.sh'),
    commit: git(box.dir, ['rev-parse', 'HEAD']),
  };
}

function commitChange(box: ReturnType<typeof gitFixture>, relative: string, body: string): string {
  writeFileSync(path.join(box.dir, relative), body);
  git(box.dir, ['add', relative]);
  git(box.dir, ['commit', '-m', `change ${relative}`]);
  return git(box.dir, ['rev-parse', 'HEAD']);
}

function leftoverCaFiles(directory: string): string[] {
  return readdirSync(directory).filter((name) => name.startsWith('tmp.'));
}

function runSeed(
  box: ReturnType<typeof fixture>,
  extra: Record<string, string> = {},
): SpawnSyncReturns<string> {
  return spawnSync('bash', [box.script], {
    cwd: path.resolve(path.dirname(box.script), '..'),
    encoding: 'utf8',
    env: {
      ...isolatedGitEnv(),
      TEST_BUN: process.execPath,
      XNU_NODE_EXECUTABLE: path.join(box.bin, 'node'),
      PATH: extra.PATH ?? `${box.bin}${path.delimiter}${process.env.PATH ?? ''}`,
      XNU_CI_BRANCH: 'main',
      XNU_CI_SHA: extra.XNU_CI_SHA ?? 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      MIGRATION_DATABASE_URL: 'postgres://owner:secret-owner@db.example/xnurse',
      DATABASE_URL: 'postgres://api:secret-api@db.example/xnurse',
      HOSTED_CATALOG_STATE_FILE: box.state,
      HOSTED_CATALOG_SKIP_FETCH: '1',
      HOSTED_DATABASE_REFRESH: 'on',
      TMPDIR: extra.TMPDIR ?? tmpdir(),
      ...extra,
    },
  });
}

describe('hosted catalog seed script (019)', () => {
  it('019/AC-004.1 refuses a branch that is not main', () => {
    const box = fixture();
    const refused = runSeed(box, { XNU_CI_BRANCH: 'dev' });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr + refused.stdout).toContain('runs only on main');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it.each(['', 'off', 'true', 'ON'])('019/AC-011.1 writes nothing while the refresh is "%s"', (value) => {
    const box = fixture();
    const refused = runSeed(box, { HOSTED_DATABASE_REFRESH: value });
    expect(refused.status).not.toBe(0);
    expect(refused.stderr).toContain('the hosted database refresh is off');
    [box.log, box.curlLog, box.state].forEach((file) => expect(existsSync(file)).toBe(false));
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

  it('019/AC-007.1 refuses a loopback database URL and prints no secret', () => {
    const box = fixture();
    const refused = runSeed(box, {
      DATABASE_URL: 'postgres://api:secret-api@127.0.0.1:5432/xnurse',
      MIGRATION_DATABASE_URL: 'postgres://owner:secret-owner@localhost:5432/xnurse',
    });
    expect(refused.status).not.toBe(0);
    const output = `${refused.stdout}${refused.stderr}`;
    expect(output).toContain('remote database credential is not the hosted database');
    expect(output).not.toContain('postgres://');
    expect(output).not.toContain('secret-owner');
    expect(output).not.toContain('secret-api');
    expect(output).not.toContain('127.0.0.1');
    expect(output).not.toContain('localhost');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-007.1 refuses a 127.0.0.1 database URL on its own and prints no secret', () => {
    const box = fixture();
    const refused = runSeed(box, {
      MIGRATION_DATABASE_URL: 'postgres://owner:secret-owner@127.0.0.1:5432/xnurse',
    });
    expect(refused.status).not.toBe(0);
    const output = `${refused.stdout}${refused.stderr}`;
    expect(output).toContain('remote database credential is not the hosted database');
    expect(output).not.toContain('postgres://');
    expect(output).not.toContain('secret-owner');
    expect(output).not.toContain('127.0.0.1');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-007.1 refuses a 127.0.0.1 API URL when the owner URL is hosted', () => {
    const box = fixture();
    const refused = runSeed(box, {
      DATABASE_URL: 'postgres://api:secret-api@127.0.0.1:5432/xnurse',
    });
    expect(refused.status).not.toBe(0);
    const output = `${refused.stdout}${refused.stderr}`;
    expect(output).toContain('remote database credential is not the hosted database');
    expect(output).not.toContain('postgres://');
    expect(output).not.toContain('secret-api');
    expect(output).not.toContain('127.0.0.1');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-007.1 refuses an IPv6 loopback database URL and prints no secret', () => {
    const box = fixture();
    const refused = runSeed(box, {
      DATABASE_URL: 'postgres://api:secret-api@[::1]:5432/xnurse',
    });
    expect(refused.status).not.toBe(0);
    const output = `${refused.stdout}${refused.stderr}`;
    expect(output).toContain('remote database credential is not the hosted database');
    expect(output).not.toContain('postgres://');
    expect(output).not.toContain('secret-api');
    expect(output).not.toContain('::1');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-007.1 fails closed when the loopback check cannot run', () => {
    const box = fixture();
    const refused = runSeed(box, {
      HOSTED_CATALOG_FAIL: 'runtime',
      DATABASE_URL: 'postgres://api:secret-api@127.0.0.1:5432/xnurse',
      MIGRATION_DATABASE_URL: 'postgres://owner:secret-owner@localhost:5432/xnurse',
    });
    expect(refused.status).not.toBe(0);
    const output = `${refused.stdout}${refused.stderr}`;
    expect(output).toContain('remote database credential is not usable');
    expect(output).not.toContain('postgres://');
    expect(output).not.toContain('secret-owner');
    expect(output).not.toContain('secret-api');
    expect(output).not.toContain('127.0.0.1');
    expect(output).not.toContain('localhost');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-007.1 rejects an empty host before a seed can use local defaults', () => {
    const box = fixture();
    const result = runSeed(box, { DATABASE_URL: 'postgres:///secret-api' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('remote database credential is not usable');
    expect(result.stderr + result.stdout).not.toContain('secret-api');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('010/AC-006.2 T-361b fails before writing if the Bun pin is wrong', () => {
    const box = gitFixture();
    writeFileSync(path.join(box.dir, '.bun-version'), '0.0.0');
    const result = runSeed(box, { XNU_CI_SHA: box.commit });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('remote database credential is not usable');
    expect(result.stderr + result.stdout).not.toContain('secret-owner');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-005.2 refuses a hosted CA that is not PEM', () => {
    const box = gitFixture();
    const refused = runSeed(box, { HOSTED_CATALOG_CA_STUB: 'not-pem', TMPDIR: box.dir });
    expect(refused.status).not.toBe(0);
    expect(`${refused.stdout}${refused.stderr}`).toContain('hosted database certificate is not PEM');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
    expect(leftoverCaFiles(box.dir)).toEqual([]);
  });

  it('019/AC-005.2 refuses a hosted CA whose checksum does not match the pin', () => {
    const box = gitFixture();
    const refused = runSeed(box, { HOSTED_CATALOG_CA_STUB: 'mismatch', TMPDIR: box.dir });
    expect(refused.status).not.toBe(0);
    expect(`${refused.stdout}${refused.stderr}`)
      .toContain('hosted database certificate checksum mismatch');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
    expect(leftoverCaFiles(box.dir)).toEqual([]);
  });

  it('019/AC-003.3 refreshes when no success is recorded, even with no seed change', () => {
    const box = gitFixture();
    const first = runSeed(box, { TMPDIR: box.dir });
    expect(first.status, first.stderr).toBe(0);
    const log = readFileSync(box.log, 'utf8');
    expect(log).toContain('run db:migrate');
    expect(log).toContain('run seed');
    expect(log).toContain('APP_ENV=production');
    expect(log).toContain('GUIDE_SEED=unset');
    expect(log).toContain('MIGRATION_DATABASE_URL=present');
    expect(log).toContain('DATABASE_URL=present');
    expect(log).toContain('NODE_EXTRA_CA_CERTS=present');
    expect(leftoverCaFiles(box.dir)).toEqual([]);
    expect(log).not.toContain('MIGRATION_DATABASE_URL=missing');
    expect(log).not.toContain('DATABASE_URL=missing');
    expect(log).not.toContain('secret-owner');
    expect(log).not.toContain('secret-api');
    expect(readFileSync(box.state, 'utf8')).toContain('status=success');
    expect(`${first.stdout}${first.stderr}`).not.toContain('postgres://');
  });

  it('019/AC-003.1 skips only after a recorded success whose seed inputs still match', () => {
    const box = gitFixture();
    writeFileSync(box.state, [
      'status=success',
      `commit=${box.commit}`,
      'inputs=match',
      '',
    ].join('\n'));
    const skipped = runSeed(box, { XNU_CI_SHA: box.commit });
    expect(skipped.status, skipped.stderr).toBe(0);
    expect(`${skipped.stdout}${skipped.stderr}`).toContain('skipped');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it('019/AC-003.1 skips when a later commit changes no committed seed input', () => {
    const box = gitFixture();
    writeFileSync(box.state, [
      'status=success',
      `commit=${box.commit}`,
      'inputs=match',
      '',
    ].join('\n'));
    const later = commitChange(box, 'README.md', 'application only\n');
    const skipped = runSeed(box, { XNU_CI_SHA: later });
    expect(skipped.status, skipped.stderr).toBe(0);
    expect(`${skipped.stdout}${skipped.stderr}`).toContain('skipped');
    expect(() => readFileSync(box.log, 'utf8')).toThrow();
  });

  it.each(['tools/seed/data/foods.json', 'tools/seed/data/change-set.json',
    'tools/seed/data/demo-programs.json', 'packages/adapters/data/sourced-nutrient-fills-3.json',
    'tools/lake/promotion.json'])('034/FR-018 refreshes on a change to %s', (file) => {
    const box = gitFixture();
    writeFileSync(box.state, [
      'status=success',
      `commit=${box.commit}`,
      'inputs=old',
      '',
    ].join('\n'));
    const body = readFileSync(path.join(box.dir, file), 'utf8');
    const changed = commitChange(box, file, `${body}\n`);
    if (file !== 'tools/lake/promotion.json') writePromotion(box.dir);
    const refreshed = runSeed(box, { XNU_CI_SHA: changed });
    expect(refreshed.status, refreshed.stderr).toBe(0);
    expect(readFileSync(box.log, 'utf8')).toContain('run seed');
  });

  it('034/FR-018 rejects mismatched promotion before skip or migration', () => {
    const box = gitFixture();
    writeFileSync(box.state, `status=success\ncommit=${box.commit}\n`);
    writeFileSync(path.join(box.dir, 'tools/lake/promotion.json'), '{"Files":{}}');
    const result = runSeed(box, { XNU_CI_SHA: box.commit });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Seed differs');
  });

  it('019/AC-003.2 retries after a failed refresh even when seed inputs still match', () => {
    const box = gitFixture();
    writeFileSync(box.state, [
      'status=failed',
      `commit=${box.commit}`,
      '',
    ].join('\n'));
    const retried = runSeed(box, { XNU_CI_SHA: box.commit });
    expect(retried.status, retried.stderr).toBe(0);
    expect(readFileSync(box.log, 'utf8')).toContain('run db:migrate');
  });

  it('019/FR-005 records failure and redacts the credential when migrate fails', () => {
    const box = gitFixture();
    const failed = runSeed(box, { HOSTED_CATALOG_FAIL: 'migrate' });
    expect(failed.status).not.toBe(0);
    const output = `${failed.stdout}${failed.stderr}`;
    expect(output).not.toContain('secret-owner');
    expect(output).not.toContain('secret-api');
    expect(output).not.toContain('postgres://owner');
    expect(readFileSync(box.state, 'utf8')).toContain('status=failed');
    const log = readFileSync(box.log, 'utf8');
    expect(log).toContain('run db:migrate');
    expect(log).not.toContain('run seed');
    expect(log).toContain('MIGRATION_DATABASE_URL=present');
    expect(log).toContain('DATABASE_URL=present');
  });

  it('019/FR-002 sets APP_ENV=production and leaves GUIDE_SEED unset', () => {
    const box = gitFixture();
    const ran = runSeed(box, { GUIDE_SEED: 'off', APP_ENV: 'development' });
    expect(ran.status, ran.stderr).toBe(0);
    const log = readFileSync(box.log, 'utf8');
    expect(log).toContain('APP_ENV=production');
    expect(log).toContain('GUIDE_SEED=unset');
  });

  it('019/FR-006 signs the catalog refresh with the first rotation secret', () => {
    const box = gitFixture();
    const ran = runSeed(box, {
      SITE_URL: 'https://site.example',
      SITE_REFRESH_SECRET: 'first-secret,second-secret',
      NODE_OPTIONS: `--require="${path.resolve('tools/toolchain/runtime.cjs')}"`,
      XNU_TOOLING_RUNTIME: 'required',
    });
    expect(ran.status, ran.stderr).toBe(0);
    const curl = readFileSync(box.curlLog, 'utf8');
    expect(curl).toContain('https://site.example/internal/refresh');
    expect(curl).not.toContain('first-secret');
    expect(curl).not.toContain('second-secret');
    expect(`${ran.stdout}${ran.stderr}`).not.toContain('first-secret');
    const signature = /x-signature: ([0-9a-f]+)/u.exec(curl)?.[1];
    const timestamp = /x-timestamp: ([0-9]+)/u.exec(curl)?.[1];
    expect(signature).toBeTruthy();
    expect(timestamp).toBeTruthy();
    const expected = createHmac('sha256', 'first-secret')
      .update(`${timestamp}{"tags":["catalog"]}`)
      .digest('hex');
    expect(signature).toBe(expected);
  });
});
