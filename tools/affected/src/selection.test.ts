import { execFileSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  afterEach, beforeEach, expect, test,
} from 'bun:test';
import Selection from './selection.ts';
import TestCommand from './cli.ts';
import Timings, { type Report } from './timings.ts';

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

function commitFixture(): void {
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
  commitFixture();
  write(source, 'export default 2;');
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

test('024/AC-011.1 pinned import CLI finds TSX edits, architecture and dynamic readers', () => {
  const fresh = 'tools/root.test.ts';
  write(fresh);
  const expected = [testFile, harness, architecture, fresh];
  expect(new Selection(root).files().sort()).toEqual(expected.sort());
});

test('024/AC-011.1 fixture selection ignores a leaked GIT_DIR', () => {
  const previous = process.env.GIT_DIR;
  process.env.GIT_DIR = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
    encoding: 'utf8',
  }).trim();
  try {
    const fresh = 'tools/root.test.ts';
    write(fresh);
    const expected = [testFile, harness, architecture, fresh];
    expect(new Selection(root).files().sort()).toEqual(expected.sort());
  } finally {
    if (previous === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = previous;
  }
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

test('024/AC-011.1 includes the model directory scan when a test itself changes', () => {
  const board = 'apps/model/src/board.test.ts';
  const reader = 'apps/model/src/read-schemas.test.ts';
  write(board);
  write(reader);
  commitFixture();
  write(board, '// also read by the model scan');
  expect(new Selection(root).files().sort()).toEqual([board, reader].sort());
});

test('024/AC-011.1 includes both HTML-driven Vite builds even with a static test match', () => {
  const builds = ['apps/client/src/shell.test.ts', 'apps/backoffice/src/origin.test.ts'];
  const entries = ['apps/client/src/main.ts', 'apps/backoffice/src/main.ts'];
  const witness = 'tools/vite.test.ts';
  builds.forEach((file) => write(file));
  entries.forEach((file) => write(file, 'export default 1;'));
  write(witness, entries.map((file) => `import '../${file}';`).join('\n'));
  commitFixture();
  entries.forEach((file) => write(file, 'export default 2;'));
  const selected = new Selection(root).files();
  expect(selected).toContain(witness);
  builds.forEach((file) => expect(selected).toContain(file));
  expect(selected).not.toContain(unaffected);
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

const subject = (job: string, index: string, branch = 'dev') => ({
  XNU_CI: 'true',
  XNU_CI_JOB: job,
  XNU_CI_NODE_TOTAL: job === 'verification' ? '3' : '1',
  XNU_CI_NODE_INDEX: index,
  XNU_CI_WORKFLOW_ID: 'workflow-024',
  XNU_CI_SHA: git('rev-parse', 'HEAD'),
  XNU_CI_BRANCH: branch,
});
function lane(job: string, index: string, branch = 'dev') {
  const cache = path.join(root, '.cache/last.json');
  return new TestCommand(root, subject(job, index, branch), 'ignore', cache);
}

test('026/AC-011.1 a coverage shard stops at its first failure', () => {
  write('.git/info/exclude', 'coverage/\ncoverage-parts/\n.cache/\n');
  const files = Array.from({ length: 40 }, (_, index) => `packages/example/src/stop-${index}.test.ts`);
  files.forEach((file) => write(file, `import { appendFileSync } from 'node:fs';
    import { expect, test } from 'bun:test';
    test('fails', async () => {
      appendFileSync('.git/stopped', '${file}\\n');
      await Bun.sleep(100);
      expect(1).toBe(2);
    });`));
  git('add', '.');
  expect(lane('coverage-order', '0').execute('order')).toBe(0);
  expect(lane('verification', '0').execute('coverage')).not.toBe(0);
  const ran = readFileSync(path.join(root, '.git/stopped'), 'utf8').trim().split('\n');
  // Four workers run at the same time. Without the stop, the shard runs about twenty of the forty.
  expect(ran.length).toBeLessThan(12);
});

test('024/FR-001 AC-011.2 includes infrastructure tests in current and historical inventories', () => {
  const infrastructure = 'infra/server/panel/client/components/UI/source-state.test.tsx';
  write(infrastructure, "import { test, expect } from 'bun:test'; test('infra', () => expect(1).toBe(1));");
  const plain = 'infra/server/example.test.ts';
  write(plain);
  const generated = ['apps', 'packages', 'tools', 'infra'].flatMap((scope) => (
    ['dist', 'node_modules'].flatMap((folder) => (
      [`${scope}/${folder}/omitted.test.ts`, `${scope}/nested/${folder}/omitted.test.tsx`]
    ))
  ));
  generated.forEach((file) => write(file));
  commitFixture();
  [new Selection(root).inventory(), new Selection(root).inventory('HEAD')].forEach((files) => {
    expect(files).toContain(infrastructure);
    expect(files).toContain(plain);
    generated.forEach((file) => expect(files).not.toContain(file));
  });
});

test('024/AC-011.1 infrastructure runtime edits still request full verification', () => {
  write('infra/server/panel/topics.ts', 'export default 42;');
  expect(new Selection(root).files()).toEqual([]);
  expect(new Selection(root).files('ci')).toEqual([]);
});

test('024/T-014 two native shards run every Bun file once and only the full dev gate saves history', () => {
  write(
    'infra/server/panel/client/components/UI/source-state.test.tsx',
    `import { test, expect } from 'bun:test';
     import value from '../../../../../../apps/web/src/value.tsx';
     test('infra', () => expect(value).toBe(2));`,
  );
  commitFixture();
  write('.git/info/exclude', 'coverage/\ncoverage-parts/\n.cache/\n');
  const files = new Selection(root).inventory();
  files.forEach((file) => {
    write(file, `import { appendFileSync } from 'node:fs';
      appendFileSync('.git/ran', '${file}\\n');
      ${readFileSync(path.join(root, file), 'utf8')}`);
  });
  const cache = path.join(root, '.cache/last.json');
  const combined = path.join(root, 'coverage/lcov.info');
  const first = lane('verification', '0');
  const final = lane('checks', '0');
  const order = lane('coverage-order', '0');
  expect(() => first.execute('coverage')).toThrow();
  expect(() => first.execute('order')).toThrow();
  expect(() => order.execute('coverage')).toThrow();
  expect(order.execute('order')).toBe(0);
  const orderFile = path.join(root, 'coverage-order.json');
  const cold = readFileSync(orderFile, 'utf8');
  expect(JSON.parse(cold)).toMatchObject({ hints: null, revision: git('rev-parse', 'HEAD') });
  expect(() => order.execute('order')).toThrow();
  [{ workflow: 'previous' }, { hints: { version: 1, files: { ghost: 5 } } }].forEach((change) => {
    writeFileSync(orderFile, JSON.stringify({ ...JSON.parse(cold), ...change }));
    expect(() => first.execute('coverage')).toThrow('Invalid coverage order');
  });
  writeFileSync(orderFile, cold);
  expect(first.execute('coverage')).toBe(0);
  expect(existsSync(combined)).toBe(false);
  expect(existsSync(cache)).toBe(false);
  expect(() => final.execute('coverage')).toThrow();
  expect(() => first.execute('coverage')).toThrow();
  expect(lane('verification', '1').execute('coverage')).toBe(0);
  expect(existsSync(cache)).toBe(false);
  const serial: NodeJS.ProcessEnv = subject('checks', '0', 'feature');
  delete serial.XNU_CI_NODE_TOTAL;
  expect(() => new TestCommand(root, serial, 'ignore', cache).execute('coverage')).toThrow();
  delete serial.XNU_CI_NODE_INDEX;
  expect(new TestCommand(root, serial, 'ignore', cache).execute('coverage')).toBe(0);
  expect(lane('checks', '0', 'feature').execute('coverage')).toBe(0);
  expect(existsSync(cache)).toBe(false);
  expect(final.execute('coverage')).toBe(0);
  expect(readFileSync(path.join(root, '.git/ran'), 'utf8').trim().split('\n').sort()).toEqual(files.sort());
  const raw = ['0', '1'].map((index) => readFileSync(path.join(root, 'coverage-parts', index, 'lcov.info'), 'utf8'));
  expect(readFileSync(combined, 'utf8')).toBe(raw.join('\n'));
  const history = Timings.restore(cache, root);
  if (!history) throw new Error('No complete history was published.');
  expect(Object.keys(history.report.files).sort()).toEqual(files.sort());
  const trusted = readFileSync(cache, 'utf8');
  rmSync(path.join(root, 'coverage-parts'), { recursive: true });
  rmSync(orderFile);
  expect(order.execute('order')).toBe(0);
  expect(lane('verification', '0', 'feature').execute('coverage')).toBe(0);
  // New or stale dev history arriving between executor starts cannot change the frozen order.
  write('.cache/last.json', 'invalid');
  expect(lane('verification', '1', 'feature').execute('coverage')).toBe(0);
  writeFileSync(cache, trusted);
  expect(lane('checks', '0', 'feature').execute('coverage')).toBe(0);
  expect(readFileSync(cache, 'utf8')).toBe(trusted);
  write('bun.lock', 'different');
  expect(Timings.restore(cache, root)).toBeUndefined();
  write('.cache/last.json', 'invalid');
  expect(Timings.restore(cache, root)).toBeUndefined();
  expect(new Timings([testFile]).publish(cache, root, cache, git('rev-parse', 'HEAD'))).toBe(false);
  write('.cache/last.json', JSON.stringify({ version: 1, files: {} }));
  expect(new Timings([testFile]).publish(cache, root, cache, git('rev-parse', 'HEAD'))).toBe(false);
  expect(() => final.execute('invalid')).toThrow('Expected local, order or coverage.');
});

test('024/T-014 stale, conflicting, partial or malformed coverage evidence fails before publishing', () => {
  const final = lane('checks', '0');
  const node = subject('verification', '0');
  expect(lane('coverage-order', '0').execute('order')).toBe(0);
  [
    { XNU_CI_JOB: 'unknown' }, { XNU_CI_NODE_INDEX: '2' }, { XNU_CI_NODE_TOTAL: '2' },
    { XNU_CI_WORKFLOW_ID: '' }, { XNU_CI_SHA: '0'.repeat(40) },
  ].forEach((invalid) => {
    expect(() => new TestCommand(root, { ...node, ...invalid }, 'ignore').execute('coverage')).toThrow();
  });
  ['0', '1'].forEach((index) => expect(lane('verification', index).execute('coverage')).toBe(0));
  const receipt = (i: number) => path.join(root, 'coverage-parts', String(i), 'receipt.json');
  const original = readFileSync(receipt(0), 'utf8');
  const first = JSON.parse(original) as { report: Report };
  const second = JSON.parse(readFileSync(receipt(1), 'utf8')) as typeof first;
  const duplicate = Object.keys(second.report.files)[0]!;
  const incomplete = { ...first.report.files };
  delete incomplete[Object.keys(incomplete)[0]!];
  [
    { workflow: 'other' }, { revision: 'f'.repeat(40) }, { index: 1 }, { plan: 'f'.repeat(64) },
    { report: { version: 1, files: incomplete } },
    { report: { version: 1, files: { ...first.report.files, [duplicate]: 20 } } },
    { report: { version: 1, files: { ...first.report.files, 'apps/ghost.test.ts': 30 } } },
    { report: { version: 1, files: { ...first.report.files, [testFile]: -1 } } },
    { report: null },
  ].forEach((problem) => {
    writeFileSync(receipt(0), JSON.stringify({ ...first, ...problem }));
    expect(() => final.execute('coverage')).toThrow();
  });
  writeFileSync(receipt(0), original);
  write('apps/web/src/omitted.ts', 'export default 2;');
  expect(() => final.execute('coverage')).toThrow('omits executable source');
  rmSync(path.join(root, 'apps/web/src/omitted.ts'));
  write('coverage-parts/0/lcov.info', '');
  writeFileSync(receipt(0), JSON.stringify({ ...first, lcov: Bun.SHA256.hash('', 'hex') }));
  expect(() => final.execute('coverage')).toThrow('no LCOV source records');
  writeFileSync(receipt(0), original);
  write('coverage-parts/0/lcov.info', 'truncated');
  expect(() => final.execute('coverage')).toThrow();
  rmSync(receipt(0));
  expect(() => final.execute('coverage')).toThrow();
  expect(existsSync(path.join(root, '.cache/last.json'))).toBe(false);
});

test('024/T-014 a sub-99% union rejects the gate and never creates a dev cache', () => {
  expect(lane('coverage-order', '0').execute('order')).toBe(0);
  write(source, 'export function notCalled() {\n  return 8;\n}\nexport default 2;');
  ['0', '1'].forEach((index) => expect(lane('verification', index).execute('coverage')).toBe(0));
  expect(() => lane('checks', '0').execute('coverage')).toThrow('Global line coverage below 99%');
  expect(existsSync(path.join(root, '.cache/last.json'))).toBe(false);
});

test('027/AC-011.1 a verification rerun keeps the original workspace coverage order', () => {
  expect(lane('coverage-order', '0').execute('order')).toBe(0);
  const rerun = (job: string, index: string) => new TestCommand(root, {
    ...subject(job, index),
    XNU_CI_WORKFLOW_ID: 'rerun-027',
    XNU_CI_WORKSPACE_ID: 'workflow-024',
  }, 'ignore');
  expect(rerun('verification', '0').execute('coverage')).toBe(0);
  expect(rerun('verification', '1').execute('coverage')).toBe(0);
  expect(rerun('checks', '0').execute('coverage')).toBe(0);
  expect(() => new TestCommand(root, {
    ...subject('verification', '0'),
    XNU_CI_WORKFLOW_ID: 'rerun-027',
    XNU_CI_WORKSPACE_ID: 'other-workspace',
  }, 'ignore').execute('coverage')).toThrow('Invalid coverage order');
});

test('027/AC-011.1 a verification rerun replaces a shard receipt left by the failed attempt', () => {
  expect(lane('coverage-order', '0').execute('order')).toBe(0);
  expect(lane('verification', '0').execute('coverage')).toBe(0);
  expect(() => lane('verification', '0').execute('coverage')).toThrow();
  const rerun = new TestCommand(root, {
    ...subject('verification', '0'),
    XNU_CI_WORKFLOW_ID: 'rerun-027',
    XNU_CI_WORKSPACE_ID: 'workflow-024',
  }, 'ignore');
  expect(rerun.execute('coverage')).toBe(0);
  expect(existsSync(path.join(root, 'coverage-parts/0/receipt.json'))).toBe(true);
});

test('024/T-014 a failed shard writes no success receipt and CI never retries it', () => {
  write('.git/fail');
  expect(lane('coverage-order', '0').execute('order')).toBe(0);
  const results = ['0', '1'].map((index) => lane('verification', index).execute('coverage'));
  expect([...results].sort()).toEqual([0, 1]);
  const failed = results.indexOf(1);
  expect(existsSync(path.join(root, 'coverage-parts', String(failed), 'receipt.json'))).toBe(false);
  expect(() => lane('checks', '0').execute('coverage')).toThrow();
});

test('024/AC-011.2 restore verifies the entire publishing revision before applying branch changes', () => {
  const selector = new Selection(root);
  const revision = git('rev-parse', 'HEAD');
  const cache = path.join(root, '.git/last.json');
  const measured = path.join(root, '.git/run.json');
  const before = selector.inventory();
  const files = Object.fromEntries(before.map((file, i) => [file, i + 1]));
  writeFileSync(measured, JSON.stringify({ version: 1, files }));
  expect(new Timings(before).publish(cache, root, measured, revision)).toBe(true);
  const trusted = readFileSync(cache, 'utf8');
  const fresh = 'tools/added.test.tsx';
  git('rm', unaffected);
  // Every worker imports production code, including after removing the old workspace test.
  write(fresh, "import '@x-nurse/other'; import { test } from 'bun:test'; test('new', () => {});");
  [architecture, harness].forEach((file) => {
    write(file, `import '@x-nurse/other';\n${readFileSync(path.join(root, file), 'utf8')}`);
  });
  git('add', fresh);
  expect(selector.files()).toEqual([]);
  const history = Timings.restore(cache, root);
  if (!history) throw new Error('Source revision must remain valid after a feature replaces a test.');
  const selected = selector.files('ci');
  expect(selected.sort()).toEqual([fresh, testFile, architecture, harness].sort());
  const timings = new Timings(selector.inventory());
  const hints = timings.priority(history.report, selected, history.inventory);
  expect(hints).toEqual({ version: 1, files: { [pages]: files[pages]! } });
  const prepare = new TestCommand(root, subject('coverage-order', '0', 'feature'), 'ignore', cache);
  expect(prepare.execute('order')).toBe(0);
  const frozen = readFileSync(path.join(root, 'coverage-order.json'), 'utf8');
  expect(JSON.parse(frozen)).toMatchObject({ hints });
  expect(lane('verification', '0', 'feature').execute('coverage')).toBe(0);
  const metadata = JSON.parse(trusted) as { report: { files: Record<string, number> } };
  delete metadata.report.files[unaffected];
  writeFileSync(cache, JSON.stringify(metadata));
  expect(Timings.restore(cache, root)).toBeUndefined();
  expect(lane('verification', '1', 'feature').execute('coverage')).toBe(0);
  expect(lane('checks', '0', 'feature').execute('coverage')).toBe(0);
  expect(readFileSync(path.join(root, 'coverage-order.json'), 'utf8')).toBe(frozen);
  metadata.report.files[fresh] = 25;
  writeFileSync(cache, JSON.stringify(metadata));
  expect(Timings.restore(cache, root)).toBeUndefined();
  git('rm', '-f', source);
  expect(selector.files('ci')).toEqual([]);
});
