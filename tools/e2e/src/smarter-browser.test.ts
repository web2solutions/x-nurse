import {
  afterEach, expect, test,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import SmarterBrowser from './smarter-browser.ts';

const roots: string[] = [];

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

function browser(env: NodeJS.ProcessEnv = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-smarter-browser-'));
  roots.push(root);
  return { root, runner: new SmarterBrowser(root, env) };
}

test('026/AC-004.1 refuses an empty browser slice', () => {
  const { runner } = browser();
  expect(() => runner.execute('e2e-main', 'browser-junit/1', [])).toThrow('Empty browser slice for e2e-main.');
});

test('026/AC-004.1 refuses a browser atom outside the suite directory', () => {
  const { runner } = browser();
  expect(() => runner.execute(
    'e2e-main',
    'browser-junit/1',
    ['e2e/legal-acceptance.spec.ts', '../secret.spec.ts'],
  )).toThrow('Browser atom is outside e2e');
});

test('026 review: development argv keeps config retries at 0', () => {
  expect(SmarterBrowser.playwrightArgs('e2e-development')).toEqual([
    'e2e', '--config', 'playwright.development.config.ts',
  ]);
  expect(SmarterBrowser.playwrightArgs('e2e-development')).not.toContain('--retries=1');
  expect(SmarterBrowser.playwrightArgs('e2e-main')).toContain('--retries=1');
});

test('026 review: a failed-only browser rerun restores the full assigned slice', () => {
  const env = { CIRCLECI: 'true', CIRCLE_NODE_INDEX: '1' };
  const { root, runner } = browser(env);
  const slice = ['e2e/first.spec.ts', 'e2e/second.spec.ts'];
  expect(runner.assigned('e2e-main', slice)).toEqual(slice);
  expect(runner.assigned('e2e-main', ['e2e/second.spec.ts'])).toEqual(slice);
  const other = new SmarterBrowser(root, { CIRCLECI: 'true', CIRCLE_NODE_INDEX: '1' });
  expect(other.assigned('e2e-main', ['e2e/second.spec.ts'])).toEqual(slice);
});

test('026 review: an empty failed-rerun restores the saved slice', () => {
  const { runner } = browser({ CIRCLECI: 'true', CIRCLE_NODE_INDEX: '2' });
  const slice = ['e2e/first.spec.ts', 'e2e/second.spec.ts'];
  expect(runner.assigned('e2e-main', slice)).toEqual(slice);
  expect(runner.assigned('e2e-main', [])).toEqual(slice);
});

test('026 review: a new assignment that is not a subset replaces the saved slice', () => {
  const { runner } = browser({ CIRCLECI: 'true', CIRCLE_NODE_INDEX: '0' });
  runner.assigned('e2e-main', ['e2e/first.spec.ts']);
  expect(runner.assigned('e2e-main', ['e2e/other.spec.ts'])).toEqual(['e2e/other.spec.ts']);
});

test('026 review: an empty saved slice fails closed', () => {
  const { root, runner } = browser({ CIRCLECI: 'true', CIRCLE_NODE_INDEX: '0' });
  mkdirSync(path.join(root, 'tools/e2e/.e2e-slices'), { recursive: true });
  writeFileSync(path.join(root, 'tools/e2e/.e2e-slices/e2e-main-0.txt'), '\n');
  expect(() => runner.assigned('e2e-main', ['e2e/first.spec.ts']))
    .toThrow('Empty saved browser slice for e2e-main.');
});
