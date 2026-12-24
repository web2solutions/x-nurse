import {
  afterEach, expect, test,
} from 'bun:test';
import {
  existsSync, mkdtempSync, readFileSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import BrowserReporter from './browser-reporter.ts';

const roots: string[] = [];
const env = {
  CIRCLE_WORKFLOW_ID: 'flow',
  CIRCLE_SHA1: 'a'.repeat(40),
  CIRCLE_JOB: 'e2e-main',
  CIRCLE_NODE_INDEX: '2',
  CIRCLE_NODE_TOTAL: '4',
  CI: 'true',
};

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-report-'));
  roots.push(root);
  const item = {
    id: `${'f'.repeat(20)}-${'3'.repeat(20)}`,
    location: { file: path.join(root, 'e2e/customer.spec.ts') },
    results: [{ status: 'failed', duration: 101 }, { status: 'passed', duration: 453 }],
  };
  return { root, item };
}

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

test('024/AC-012.1 keeps file durations, attempts and identifiers without stdout or private details', () => {
  const { root, item } = fixture();
  const source = { ...item, title: 'private' };
  BrowserReporter.publish(root, env, [source]);
  const raw = readFileSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/main-2.json'), 'utf8');
  expect(raw).not.toContain('private');
  expect(JSON.parse(raw)).toMatchObject({
    cases: [{
      file: 'e2e/customer.spec.ts', id: item.id, attempts: ['failed', 'passed'], duration: 554,
    }],
  });
  expect(() => BrowserReporter.publish(root, { ...env, CIRCLE_NODE_TOTAL: '3' }, [item])).toThrow();
  expect(() => BrowserReporter.publish(root, { ...env, CIRCLE_NODE_INDEX: '4' }, [item])).toThrow();
  expect(() => BrowserReporter.publish(root, { ...env, CIRCLE_JOB: 'unknown' }, [item])).toThrow();
});

test('024/AC-012.1 discovery is independent from actual browser execution', () => {
  const { root, item } = fixture();
  BrowserReporter.publish(root, { ...env, XNU_BROWSER_DISCOVERY: '1' }, [{ ...item, results: [] }]);
  expect(existsSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/inventory-main.json'))).toBe(true);
  expect(existsSync(path.join(root, 'tools/e2e/.e2e-receipts/flow/main-2.json'))).toBe(false);
  expect(BrowserReporter.lane({ ...env, CIRCLE_JOB: 'e2e' })).toBe('legal');
  expect(BrowserReporter.lane({ ...env, CIRCLE_JOB: 'e2e-isolated', E2E_SUITE: 'guide-seed' })).toBe('guide-seed');
});

test('024/AC-004.1 reporter preserves an interrupted run and rejects any write error', async () => {
  const { root, item } = fixture();
  const reporter = new BrowserReporter();
  const saved = { ...process.env };
  try {
    delete process.env.CI;
    expect(BrowserReporter.reporters('results')).toBe('list');
    Object.assign(process.env, env, { XNU_BROWSER_EVIDENCE: '1' });
    delete process.env.XNU_BROWSER_DISCOVERY;
    expect(BrowserReporter.reporters('results')).toContainEqual(['./tools/e2e/src/browser-reporter.ts']);
    reporter.onBegin({ configFile: path.join(root, 'playwright.config.ts') }, { allTests: () => [item] });
    const result = { startTime: new Date(), duration: 32 };
    expect((await reporter.onEnd({ ...result, status: 'interrupted' })).status).toBe('interrupted');
    expect((await reporter.onEnd({ ...result, status: 'passed' })).status).toBe('passed');
    expect((await reporter.onEnd({ ...result, status: 'passed' })).status).toBe('failed');
  } finally {
    [...Object.keys(env), 'XNU_BROWSER_EVIDENCE', 'XNU_BROWSER_DISCOVERY'].forEach((key) => {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    });
  }
});
