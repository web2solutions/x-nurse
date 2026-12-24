import { execFileSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, beforeEach, expect, test,
} from 'bun:test';
import Selection from './selection.ts';
import TestCommand from './cli.ts';
import Timings from './timings.ts';

const source = 'apps/web/src/value.tsx';
const testFile = 'apps/web/src/value.test.tsx';
const harness = 'apps/web/src/front-end-coverage.test.ts';
const pages = 'apps/site/src/site-pages.test.ts';
const architecture = 'tools/architecture/src/architecture.test.ts';
const unaffected = 'packages/other/src/example.test.ts';
let root: string;

function write(file: string, contents = ''): void {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), contents);
}

function git(...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', HOME: root },
  }).trim();
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'xnu-impact-'));
  git('init', '-q', '-b', 'fixture');
  git('remote', 'add', 'origin', '.');
  write('package.json', readFileSync('package.json', 'utf8'));
  write('bun.lock', 'pinned');
  write(source, 'export default 1;');
  write('e2e/other.spec.ts');
  write('bunfig.toml', '[test]\npathIgnorePatterns = ["e2e/**"]\n');
  write('.gitignore', 'node_modules/\ncoverage/\n');
  write('packages/other/package.json', '{"name":"@x-nurse/other","exports":"./src/value.ts"}');
  write('packages/other/src/value.ts', 'export default 2;');
  mkdirSync(path.join(root, 'node_modules/@x-nurse'), { recursive: true });
  symlinkSync(path.join(root, 'packages/other'), path.join(root, 'node_modules/@x-nurse/other'));
  write(unaffected, `import { test, expect } from 'bun:test';
    import { existsSync } from 'node:fs';
    import value from '@x-nurse/other';
    test('unrelated', () => expect(value).toBe(existsSync('.git/fail') ? 4 : 2));`);
  [testFile, harness, architecture, pages].forEach((file) => {
    write(file, `import { test, expect } from 'bun:test';
      ${file === testFile ? "import value from './value.tsx';" : ''}
      test('fixture', () => expect(${file === testFile ? 'value' : '2'}).toBe(2));`);
  });
  git('add', '.');
  const id = git(
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'user.name=Fixture',
    'commit-tree',
    git('write-tree'),
    '-m',
    '024/AC-011.1 fixture',
  );
  ['HEAD', 'refs/remotes/origin/dev', 'refs/heads/dev'].forEach((ref) => git('update-ref', ref, id));
  write(source, 'export default 2;');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test('024/AC-011.1 pinned import CLI finds TSX edits, architecture and dynamic readers', () => {
  const fresh = 'tools/root.test.ts';
  write(fresh);
  const expected = [testFile, harness, architecture, fresh];
  expect(new Selection(root).files().sort()).toEqual(expected.sort());
});

test('024/AC-011.1 local filters unrelated failures and follows workspace links and dynamic readers', () => {
  write('.git/fail');
  const command = new TestCommand(root, {}, 'ignore');
  expect(command.execute('local')).toBe(0);
  expect(command.execute('coverage')).toBe(1);
  write('packages/other/src/value.ts', 'export default 3;');
  const expected = [testFile, harness, architecture, unaffected, pages];
  expect(new Selection(root).files().sort()).toEqual(expected.sort());
  expect(command.execute('local')).toBe(1);
});

test('024/AC-011.1 stale dev, unavailable dev and timeout use the full suite', () => {
  const other = git(
    '-c',
    'user.email=fixture@example.invalid',
    '-c',
    'user.name=Fixture',
    'commit-tree',
    git('write-tree'),
    '-m',
    '024/AC-011.1 new tip',
  );
  git('update-ref', 'refs/heads/dev', other);
  expect(new Selection(root).files()).toEqual([]);
  git('update-ref', 'refs/heads/dev', git('rev-parse', 'HEAD'));
  expect(new Selection(root, 1).files()).toEqual([]);
  git('update-ref', '-d', 'refs/heads/dev');
  expect(new Selection(root).files()).toEqual([]);
  git('update-ref', '-d', 'refs/remotes/origin/dev');
  expect(new Selection(root).files()).toEqual([]);
});

test('024/AC-011.1 a single unknown, deleted, global or unexplained change invalidates a partial match', () => {
  const selector = new Selection(root);
  write('packages/adapters/migrations/new.cjs');
  expect(selector.files()).toEqual([]);
  rmSync(path.join(root, 'packages/adapters/migrations/new.cjs'));
  write('apps/web/src/unused.ts');
  expect(selector.files()).toEqual([]);
  rmSync(path.join(root, 'apps/web/src/unused.ts'));
  write('bunfig.toml');
  expect(selector.files()).toEqual([]);
  git('restore', 'bunfig.toml');
  rmSync(path.join(root, unaffected));
  expect(selector.files()).toEqual([]);
});

test('024/AC-011.1 executable config and symlink inputs are never accepted', () => {
  write('bun-affected.config.ts', "throw new Error('refuse');");
  expect(new Selection(root).files()).toEqual([]);
  rmSync(path.join(root, 'bun-affected.config.ts'));
  symlinkSync(path.join(root, source), path.join(root, 'extra.test.ts'));
  expect(new Selection(root).files()).toEqual([]);
});

test('024/T-010 reject malformed, stale, partial, duplicate and off-inventory selector data', () => {
  const id = git('rev-parse', 'HEAD');
  const entry = { file: testFile, reasons: [source] };
  const report = {
    version: 1,
    mode: 'imports',
    base: 'origin/dev',
    baseCommit: id,
    comparedWith: id,
    changed: [source],
    total: 5,
    selected: 1,
    files: [entry],
    fallbacks: [],
    deleted: [],
    everything: [],
    map: null,
  };
  const selector = new Selection(root);
  const parse = (input: unknown) => selector.validate(input, id, id, [source]);
  expect(parse(report).sort()).toEqual([testFile, harness, architecture].sort());
  [
    null, {}, { ...report, baseCommit: 'bad' }, { ...report, comparedWith: 'bad' },
    { ...report, changed: [] }, { ...report, total: 1 }, { ...report, selected: 0, files: [] },
    { ...report, files: [entry, entry], selected: 2 }, { ...report, everything: [{}] },
    { ...report, files: [{ ...entry, reasons: ['other.ts'] }] },
    ...['--bail', '../x.test.ts', 'e2e/other.spec.ts', 'apps/web/src/ghost.test.ts']
      .map((file) => ({ ...report, files: [{ ...entry, file }] })),
  ].forEach((bad) => expect(parse(bad)).toEqual([]));
});

test('024/T-010 only fresh complete dev runs provide trusted hints for one full PR run', () => {
  const cache = path.join(root, '.cache/last.json');
  write('.git/info/exclude', 'coverage/\n.cache/\n');
  const revision = git('rev-parse', 'HEAD');
  const env = { CIRCLECI: 'true', CIRCLE_SHA1: revision, CIRCLE_BRANCH: 'dev' };
  const dev = new TestCommand(root, env, 'ignore', cache);
  expect(dev.execute('coverage')).toBe(0);
  expect(Timings.restore(cache, root)).toBeDefined();
  const trusted = readFileSync(cache, 'utf8');
  const stale = new TestCommand(root, { ...env, CIRCLE_SHA1: '0'.repeat(40) }, 'ignore', cache);
  expect(stale.execute('coverage')).toBe(0);
  expect(readFileSync(cache, 'utf8')).toBe(trusted);
  const pr = new TestCommand(root, { ...env, CIRCLE_BRANCH: 'feature' }, 'ignore', cache);
  expect(pr.execute('coverage')).toBe(0);
  expect(readFileSync(cache, 'utf8')).toBe(trusted);
  write('bun.lock', 'different');
  expect(Timings.restore(cache, root)).toBeUndefined();
  write('.cache/last.json', 'invalid');
  expect(pr.execute('coverage')).toBe(0);
  expect(new Timings([testFile]).publish(cache, root, cache, revision)).toBe(false);
  write('.cache/last.json', JSON.stringify({ version: 1, files: {} }));
  expect(new Timings([testFile]).publish(cache, root, cache, revision)).toBe(false);
  expect(() => dev.execute('invalid')).toThrow('Expected local or coverage.');
});
