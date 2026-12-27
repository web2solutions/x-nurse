import { execFileSync } from 'node:child_process';
import {
  afterEach, expect, test,
} from 'bun:test';
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import cwdGitEnv from '../../affected/src/git-env.ts';
import SmarterDiscover from '../../affected/src/smarter-discover.ts';
import SmarterBrowser from './smarter-browser.ts';

const roots: string[] = [];

afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })));

function browser(env: NodeJS.ProcessEnv = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-smarter-browser-'));
  roots.push(root);
  return { root, runner: new SmarterBrowser(root, env) };
}

function fixtureGitEnv(): NodeJS.ProcessEnv {
  return cwdGitEnv();
}

function legalRoot(env: NodeJS.ProcessEnv) {
  const { root } = browser();
  mkdirSync(path.join(root, 'e2e'), { recursive: true });
  writeFileSync(path.join(root, 'e2e/legal-acceptance.spec.ts'), '');
  const git = { cwd: root, env: fixtureGitEnv() };
  execFileSync('git', ['init', '-q'], git);
  execFileSync('git', ['add', 'e2e/legal-acceptance.spec.ts'], git);
  return { root, runner: new SmarterBrowser(root, env) };
}

test('027/AC-004.1 refuses an empty browser slice', () => {
  const { runner } = browser();
  expect(() => runner.execute('e2e-main', 'browser-junit/1', [])).toThrow('Empty browser slice for e2e-main.');
});

test('027/AC-004.1 refuses a browser atom outside the suite directory', () => {
  const { runner } = browser();
  expect(() => runner.execute(
    'e2e-main',
    'browser-junit/1',
    ['e2e/legal-acceptance.spec.ts', '../secret.spec.ts'],
  )).toThrow('Browser atom is outside e2e');
});

test('027/AC-010.2 runner argv does not override Playwright retries', () => {
  expect(SmarterBrowser.playwrightArgs('e2e-development')).toEqual([
    'e2e', '--config', 'playwright.development.config.ts',
  ]);
  expect(SmarterBrowser.playwrightArgs('e2e-main')).toEqual(['e2e', '--project=chromium']);
  ['e2e-development', 'e2e-main', 'e2e-legal', 'e2e-site-cache'].forEach((suite) => {
    expect(SmarterBrowser.playwrightArgs(suite).some((arg) => arg.startsWith('--retries'))).toBe(false);
  });
});

test('026/AC-011.1 a browser suite in CI stops at its first failure', () => {
  const { root } = browser();
  // Stands in for `bun`: it keeps its arguments and fails.
  writeFileSync(path.join(root, 'bun'), '#!/bin/sh\nprintf "%s\\n" "$@" > "$XNU_ARGUMENTS"\nexit 3\n', { mode: 0o755 });
  const received = path.join(root, 'arguments');
  const { PATH } = process.env;
  process.env.PATH = `${root}:${PATH}`;
  try {
    const runner = new SmarterBrowser(root, { PATH: process.env.PATH, XNU_ARGUMENTS: received });
    expect(runner.execute('e2e-guide-seed', 'junit', ['e2e/guide-seed/one.spec.ts'])).toBe(3);
  } finally {
    process.env.PATH = PATH;
  }
  const sent = readFileSync(received, 'utf8').trim().split('\n');
  expect(sent.slice(0, 3)).toEqual(['run', 'e2e:guide-seed', '--']);
  expect(sent).toContain('--max-failures=1');
  expect(sent.some((argument) => argument.startsWith('--retries'))).toBe(false);
});

test('027 review: a failed-only browser rerun restores the full assigned slice', () => {
  const env = { CIRCLECI: 'true', CIRCLE_NODE_INDEX: '1' };
  const { root, runner } = browser(env);
  const slice = ['e2e/first.spec.ts', 'e2e/second.spec.ts'];
  expect(runner.assigned('e2e-main', slice)).toEqual(slice);
  expect(runner.assigned('e2e-main', ['e2e/second.spec.ts'])).toEqual(slice);
  const other = new SmarterBrowser(root, { CIRCLECI: 'true', CIRCLE_NODE_INDEX: '1' });
  expect(other.assigned('e2e-main', ['e2e/second.spec.ts'])).toEqual(slice);
});

test('027 review: an empty failed-rerun restores the saved slice', () => {
  const { runner } = browser({ CIRCLECI: 'true', CIRCLE_NODE_INDEX: '2' });
  const slice = ['e2e/first.spec.ts', 'e2e/second.spec.ts'];
  expect(runner.assigned('e2e-main', slice)).toEqual(slice);
  expect(runner.assigned('e2e-main', [])).toEqual(slice);
});

test('027 review: a resplit rerun keeps the saved slice', () => {
  const { runner } = browser({ CIRCLECI: 'true', CIRCLE_NODE_INDEX: '0' });
  runner.assigned('e2e-main', ['e2e/first.spec.ts']);
  expect(runner.assigned('e2e-main', ['e2e/other.spec.ts'])).toEqual(['e2e/first.spec.ts']);
});

test('027 review: an empty saved slice fails closed', () => {
  const { root, runner } = browser({ CIRCLECI: 'true', CIRCLE_NODE_INDEX: '0' });
  mkdirSync(path.join(root, 'tools/e2e/.e2e-slices'), { recursive: true });
  writeFileSync(path.join(root, 'tools/e2e/.e2e-slices/e2e-main-0.txt'), '\n');
  expect(() => runner.assigned('e2e-main', ['e2e/first.spec.ts']))
    .toThrow('Empty saved browser slice for e2e-main.');
});

test('027/AC-010.3 refuses a missing slice after restore', () => {
  const { runner } = browser({
    CIRCLECI: 'true',
    CIRCLE_NODE_INDEX: '0',
    XNU_E2E_SLICES_RESTORED: '1',
  });
  expect(() => runner.assigned('e2e-main', ['e2e/first.spec.ts']))
    .toThrow('Missing saved browser slice for e2e-main.');
});

test('027/AC-010.3 refuses a missing slice on a CircleCI rerun', () => {
  const { runner } = browser({
    CIRCLECI: 'true',
    CIRCLE_NODE_INDEX: '0',
    CIRCLE_WORKFLOW_ID: 'rerun-027',
    CIRCLE_WORKFLOW_WORKSPACE_ID: 'workspace-027',
  });
  expect(() => runner.assigned('e2e-main', ['e2e/first.spec.ts']))
    .toThrow('Missing saved browser slice for e2e-main.');
});

test('027/AC-010.3 first e2e-main split still writes a subset', () => {
  const slice = ['e2e/first.spec.ts'];
  const { runner } = browser({
    CIRCLECI: 'true',
    CIRCLE_NODE_INDEX: '0',
    CIRCLE_NODE_TOTAL: '4',
    CIRCLE_WORKFLOW_ID: 'workflow-027',
    CIRCLE_WORKFLOW_WORKSPACE_ID: 'workflow-027',
  });
  expect(runner.assigned('e2e-main', slice)).toEqual(slice);
});

test('027/AC-010.3 first single-node run writes the full inventory', () => {
  const env = {
    CIRCLECI: 'true',
    CIRCLE_NODE_INDEX: '0',
    CIRCLE_WORKFLOW_ID: 'workflow-027',
    CIRCLE_WORKFLOW_WORKSPACE_ID: 'workflow-027',
  };
  const { runner } = legalRoot(env);
  const inventory = ['e2e/legal-acceptance.spec.ts'];
  expect(runner.assigned('e2e-legal', inventory)).toEqual(inventory);
});

test('027/AC-010.3 first single-node run refuses a partial inventory', () => {
  const { runner } = legalRoot({
    CIRCLECI: 'true',
    CIRCLE_NODE_INDEX: '0',
    CIRCLE_WORKFLOW_ID: 'workflow-027',
    CIRCLE_WORKFLOW_WORKSPACE_ID: 'workflow-027',
  });
  expect(() => runner.assigned('e2e-legal', ['e2e/other.spec.ts']))
    .toThrow('Partial browser slice for e2e-legal.');
});

test('027/AC-010.3 single-node inventory matches discover', () => {
  const discover = new SmarterDiscover(process.cwd());
  [
    'e2e-site-cache',
    'e2e-guide-seed',
    'e2e-empty-catalog',
    'e2e-catalog-ac',
    'e2e-development',
    'e2e-legal',
  ].forEach((suite) => {
    const inventory = discover.list(suite);
    const { root } = browser();
    inventory.forEach((file) => {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), '');
    });
    const git = { cwd: root, env: fixtureGitEnv() };
    execFileSync('git', ['init', '-q'], git);
    execFileSync('git', ['add', 'e2e'], git);
    const runner = new SmarterBrowser(root, {
      CIRCLECI: 'true',
      CIRCLE_NODE_INDEX: '0',
      CIRCLE_WORKFLOW_ID: 'workflow-027',
      CIRCLE_WORKFLOW_WORKSPACE_ID: 'workflow-027',
    });
    expect(runner.assigned(suite, inventory)).toEqual(inventory);
  });
});

test('024/T-019 AC-003.1 the production seed runs once outside shared workers', () => {
  const discover = new SmarterDiscover(process.cwd());
  const isSeed = (file: string) => file.endsWith('/catalog-exclusive-domains.spec.ts');
  expect(discover.list('e2e-main').filter(isSeed)).toEqual([]);
  expect(discover.list('e2e-catalog-ac').filter(isSeed)).toEqual([
    'e2e/catalog-ac/catalog-exclusive-domains.spec.ts',
  ]);
});
