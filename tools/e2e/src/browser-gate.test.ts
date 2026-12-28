import {
  afterEach, describe, expect, test,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import BrowserGate, { type BrowserCase } from './browser-gate.ts';

const roots: string[] = [];
const env = { XNU_CI_SHA: 'a'.repeat(40), XNU_CI_WORKFLOW_ID: 'workflow-5' };
const main = ['first', 'second', 'third', 'public-catalog-isolation'];
const isolated = ['guide-seed', 'empty-catalog', 'site-cache', 'catalog-ac', 'development'];
const legal = 'e2e/legal-acceptance.spec.ts';
const files = [
  ...main.map((name) => `e2e/${name}.spec.ts`), legal,
  ...isolated.map((name) => `e2e/${name}/test.spec.ts`),
];
const cases = files.map((file, index): BrowserCase => ({
  file,
  id: index === 3 ? 'ef6db21e76dabf1be598-04386cbe16c2b43ffab0'
    : `${'a'.repeat(20)}-${String(index).padStart(20, '0')}`,
  attempts: index === 0 ? ['failed', 'passed'] : ['passed'],
  duration: 1250,
}));
const skipped = 'e2e/public-catalog-isolation.spec.ts';
const one = (index: number) => cases.slice(index, index + 1);

function setup() {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-browser-'));
  roots.push(root);
  const gate = new BrowserGate(root, env);
  files.forEach((file) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), '');
  });
  mkdirSync(path.join(root, 'tools/e2e'), { recursive: true });
  writeFileSync(
    path.join(root, 'tools/e2e/browser-baseline.txt'),
    cases.map(({ file, id }) => `${file} ${id}`).join('\n'),
  );
  gate.inventory('main', cases.slice(0, 5));
  isolated.forEach((lane, i) => {
    gate.inventory(lane, one(i + 5));
    gate.record(lane, one(i + 5));
  });
  main.forEach((_, i) => {
    gate.record(`main-${i}`, one(i).map((item) => (
      item.file === skipped ? { ...item, attempts: ['skipped'] } : item
    )));
  });
  return { root, gate };
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

describe('024/T-005, T-008, T-011 exact browser inventory', () => {
  test('024/AC-012.1 legal follows all four slices, with retries separate and one local-only skip', () => {
    const { gate, root } = setup();
    expect(gate.verify('before-legal')).toEqual({ cases: 9, retries: 1, skipped: 1 });
    expect(() => gate.verify('complete')).toThrow();
    gate.record('legal', one(4));
    expect(gate.verify('complete')).toEqual({ cases: 10, retries: 1, skipped: 1 });
    expect(() => gate.verify('before-legal')).toThrow();
    const xml = readFileSync(path.join(root, 'browser-junit/main-0.xml'), 'utf8');
    expect(xml).toContain('file="e2e/first.spec.ts"');
    expect(xml).toContain('time="1.25"');
    expect(readFileSync(path.join(root, 'browser-junit/main-3.xml'), 'utf8')).toContain('<skipped');
    expect(() => gate.record('legal', one(4))).toThrow();
  });

  test('024/AC-004.1 rejects stale, absent, duplicate, cancelled and wrong-lane receipts', () => {
    const { gate, root } = setup();
    expect(() => new BrowserGate(root, {}).verify('complete')).toThrow();
    expect(() => gate.verify('unsupported')).toThrow();
    expect(() => gate.record('main-0', [{
      id: '12345678901234567890-12345678901234567890',
      file: skipped,
      duration: 0,
      attempts: ['skipped'],
    }])).toThrow(/Incomplete/u);
    expect(() => new BrowserGate(root, { ...env, XNU_CI_WORKFLOW_ID: 'stale' }).verify('before-legal')).toThrow();
    expect(() => new BrowserGate(root, { ...env, XNU_CI_SHA: 'b'.repeat(40) }).verify('before-legal')).toThrow();
    const receipt = path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/main-0.json');
    const valid = JSON.parse(readFileSync(receipt, 'utf8')) as Record<string, unknown>;
    const replace = (items: unknown) => {
      writeFileSync(receipt, JSON.stringify({ ...valid, cases: items }));
      expect(() => gate.verify('before-legal')).toThrow();
    };
    replace([]);
    replace([...one(0), ...one(0)]);
    replace(one(1));
    replace(one(4));
    replace([null]);
    replace('invalid');
    ['skipped', 'failed', 'interrupted', 'timedOut'].forEach((status) => {
      replace([{ ...cases[0], attempts: [status] }]);
    });
    replace([{ ...cases[0], duration: -1 }]);
    replace([{ ...cases[0], id: 'invalid' }]);
    replace([{ ...cases[0], attempts: ['passed', 'passed'] }]);
    replace([{ ...cases[0], attempts: ['skipped', 'passed'] }]);
    replace([{ ...cases[0], attempts: ['interrupted', 'passed'] }]);
    replace([{ ...cases[0], attempts: ['failed', 'skipped'] }]);
    replace([{ ...cases[0], attempts: ['failed', 'failed', 'passed'] }]);
    replace([{ ...cases[0], attempts: [] }]);
    replace([{ ...cases[0], file: '../injected.spec.ts' }]);
    rmSync(receipt);
    expect(() => gate.verify('before-legal')).toThrow();
  });

  test('024/AC-012.1 serial replay needs a contiguous retry in the same file', () => {
    const { gate, root } = setup();
    const receipt = path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/main-0.json');
    const trigger = cases[0]!;
    const deferred = { ...trigger, id: `${'b'.repeat(20)}-${'3'.repeat(20)}`, attempts: ['skipped', 'passed'] };
    const earlier = { ...trigger, id: `${'b'.repeat(20)}-${'1'.repeat(20)}`, attempts: ['passed', 'passed'] };
    rmSync(receipt);
    expect(() => gate.record('main-0', [deferred, trigger])).toThrow();
    expect(() => gate.record('main-0', [trigger, earlier])).toThrow();
    expect(() => gate.record('main-0', [trigger, { ...deferred, file: files[1]! }])).toThrow();
    expect(() => gate.record('main-0', [trigger, { ...earlier, attempts: ['passed'] }, deferred]))
      .toThrow();
    gate.record('main-0', [earlier, trigger, deferred]);
    expect(readFileSync(path.join(root, 'browser-junit/main-0.xml'), 'utf8'))
      .toContain('tests="3" skipped="0"');
    rmSync(path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/inventory-main.json'));
    gate.inventory('main', [earlier, ...cases.slice(0, 5), deferred]);
    expect(gate.verify('before-legal')).toEqual({ cases: 11, retries: 3, skipped: 1 });
  });

  test('024/AC-001.1 rejects removal of a pre-existing title even when discovery and results agree', () => {
    const { gate, root } = setup();
    writeFileSync(path.join(root, 'tools/e2e/browser-baseline.txt'), 'e2e/dropped.spec.ts absent');
    expect(() => gate.verify('before-legal')).toThrow(/baseline/u);
  });

  test('027 review: a partial lane receipt fails the browser gate', () => {
    const { gate, root } = setup();
    const extra: BrowserCase = {
      file: 'e2e/first.spec.ts',
      id: `${'d'.repeat(20)}-${'4'.repeat(20)}`,
      attempts: ['passed'],
      duration: 1250,
    };
    const receipt = path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/main-0.json');
    rmSync(receipt);
    rmSync(path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/inventory-main.json'));
    gate.inventory('main', [...cases.slice(0, 5), extra]);
    gate.record('main-0', [...one(0), extra]);
    expect(gate.verify('before-legal')).toEqual({ cases: 10, retries: 1, skipped: 1 });
    rmSync(receipt);
    gate.record('main-0', one(0));
    expect(() => gate.verify('before-legal')).toThrow(/Missing browser cases/u);
  });

  test('027 review: a development case with a retry fails the browser gate', () => {
    const { gate, root } = setup();
    const receipt = path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/development.json');
    rmSync(receipt);
    const development = cases.find((item) => item.file === 'e2e/development/test.spec.ts');
    if (!development) throw new Error('Missing development fixture.');
    expect(() => gate.record('development', [{ ...development, attempts: ['failed', 'passed'] }]))
      .toThrow(/Incomplete browser case/u);
  });

  test('024/AC-012.1 clinic proof capture is not a CI discovery case', () => {
    const { gate, root } = setup();
    writeFileSync(path.join(root, 'e2e/clinic-proof-capture.spec.ts'), '');
    expect(gate.verify('before-legal')).toEqual({ cases: 9, retries: 1, skipped: 1 });
  });

  test('024/AC-001.1 catches uncollected files and dropped identities', () => {
    const { gate, root } = setup();
    const extra = path.join(root, 'e2e/new.spec.ts');
    writeFileSync(extra, '');
    expect(() => gate.verify('before-legal')).toThrow();
    rmSync(extra);
    // The capture for a review has no lane. It may be there, but no lane may claim it.
    const capture = path.join(root, 'e2e/clinic-proof-capture.spec.ts');
    writeFileSync(capture, '');
    expect(() => gate.verify('before-legal')).not.toThrow();
    writeFileSync(path.join(root, 'e2e/another-capture.spec.ts'), '');
    expect(() => gate.verify('before-legal')).toThrow(/on-disk/u);
    rmSync(path.join(root, 'e2e/another-capture.spec.ts'));
    rmSync(capture);
    const missing = path.join(root, 'tools/e2e/.e2e-receipts/workflow-5/main-0.json');
    rmSync(missing);
    gate.record('main-0', one(0).map((item) => ({ ...item, id: `${'c'.repeat(20)}-${'a'.repeat(20)}` })));
    expect(() => gate.verify('before-legal')).toThrow();
  });
});

test('027/T-011 AC-010.1 reruns a whole lane in its original workspace only', () => {
  const { root } = setup();
  const original = { ...env, XNU_CI_WORKSPACE_ID: 'workspace-7' };
  const first = new BrowserGate(root, original);
  const second = new BrowserGate(root, { ...original, XNU_CI_WORKFLOW_ID: 'retry' });
  first.inventory('main', cases.slice(0, 5));
  isolated.forEach((lane, i) => {
    first.inventory(lane, one(i + 5));
    first.record(lane, one(i + 5));
  });
  main.slice(1).forEach((_, i) => first.record(`main-${i + 1}`, one(i + 1)));
  expect(() => second.verify('before-legal')).toThrow();
  second.record('main-0', one(0));
  expect(second.verify('before-legal').cases).toBe(9);
  expect(() => second.record('main-0', one(0))).toThrow();
  second.record('legal', one(4));
  expect(second.verify('complete').cases).toBe(10);
  const foreign = (patch: Record<string, string>) => (
    new BrowserGate(root, { ...original, ...patch }).verify('complete')
  );
  expect(() => foreign({ XNU_CI_WORKSPACE_ID: 'other' })).toThrow();
  expect(() => foreign({ XNU_CI_WORKSPACE_ID: '../escape' })).toThrow();
  expect(() => foreign({ XNU_CI_SHA: 'b'.repeat(40) })).toThrow();
  expect(() => foreign({ XNU_CI_WORKFLOW_ID: '../escape' })).toThrow();
  expect(() => foreign({ XNU_CI_WORKSPACE_ID: '', XNU_CI_WORKFLOW_ID: 'workspace-7' })).toThrow();
  const file = path.join(root, 'tools/e2e/.e2e-receipts/workspace-7/main-0.json');
  const receipt = JSON.parse(readFileSync(file, 'utf8'));
  expect(receipt.workflow).toBe('retry');
  writeFileSync(file, JSON.stringify({ ...receipt, workspace: 'foreign' }));
  expect(() => second.verify('complete')).toThrow();
});
