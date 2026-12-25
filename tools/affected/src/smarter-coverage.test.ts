import { execFileSync } from 'node:child_process';
import { expect, test } from 'bun:test';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import TestCommand from './cli.ts';
import cwdGitEnv from './git-env.ts';
import SmarterCoverage from './smarter-coverage.ts';

test('027/AC-002.1 refuses a missing JUnit path', () => {
  const coverage = new SmarterCoverage(process.cwd(), {});
  expect(() => coverage.execute('', ['apps/web/src/value.test.tsx']))
    .toThrow('Expected JUnit output path.');
});

test('027/AC-003.1 refuses a partial coverage shard identity', () => {
  const coverage = new SmarterCoverage(process.cwd(), { XNU_COVERAGE_NODE_INDEX: '0' });
  expect(() => coverage.execute('test-results/bun-coverage.xml', ['apps/web/src/value.test.tsx']))
    .toThrow('Incomplete coverage shard identity.');
});

test('027/AC-002.1 applies the 99% checker only to a complete inventory', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'xnu-smarter-coverage-'));
  const junit = path.join(dir, 'bun-coverage.xml');
  try {
    const coverage = new SmarterCoverage(process.cwd(), {});
    expect(coverage.execute(junit, [
      'tools/affected/src/smarter-discover.test.ts',
    ])).toBe(0);
    expect(existsSync(junit)).toBe(true);
    expect(readFileSync(junit, 'utf8')).toContain('<testsuite');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('027 review: verification writes the suite JUnit path', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'xnu-smarter-coverage-ci-'));
  const previous = {
    CIRCLE_NODE_INDEX: process.env.CIRCLE_NODE_INDEX,
    CIRCLE_NODE_TOTAL: process.env.CIRCLE_NODE_TOTAL,
    XNU_BUN_JUNIT: process.env.XNU_BUN_JUNIT,
  };
  try {
    mkdirSync(path.join(root, 'tools'), { recursive: true });
    writeFileSync(path.join(root, 'bunfig.toml'), '[test]\ncoverageReporter = ["lcov"]\ncoverageSkipTestFiles = true\n');
    writeFileSync(path.join(root, 'tools/value.ts'), 'export default 1;\n');
    writeFileSync(path.join(root, 'tools/fixture.test.ts'), `import { expect, test } from 'bun:test';
      import value from './value.ts';
      test('fixture', () => expect(value).toBe(1));
    `);
    const git = { cwd: root, env: cwdGitEnv() };
    execFileSync('git', ['init', '-q'], git);
    execFileSync('git', ['add', 'bunfig.toml', 'tools/value.ts', 'tools/fixture.test.ts'], git);
    execFileSync('git', [
      '-c', 'user.email=fixture@example.invalid',
      '-c', 'user.name=Fixture',
      'commit', '-qm', '027 fixture',
    ], git);
    const revision = execFileSync('git', ['rev-parse', 'HEAD'], {
      ...git, encoding: 'utf8',
    }).trim();
    const workflow = {
      CIRCLECI: 'true',
      CIRCLE_WORKFLOW_ID: 'workflow-027',
      CIRCLE_SHA1: revision,
    };
    expect(new TestCommand(root, {
      ...workflow,
      CIRCLE_JOB: 'coverage-order',
      CIRCLE_NODE_INDEX: '0',
      CIRCLE_NODE_TOTAL: '1',
    }, 'ignore').execute('order')).toBe(0);
    const env: NodeJS.ProcessEnv = {
      ...workflow,
      CIRCLE_JOB: 'verification',
      CIRCLE_NODE_INDEX: '0',
      CIRCLE_NODE_TOTAL: '3',
      XNU_COVERAGE_NODE_INDEX: '0',
      XNU_COVERAGE_NODE_TOTAL: '3',
      XNU_BUN_JUNIT: 'test-results/bun-coverage-0.xml',
    };
    const junit = path.join(root, 'test-results/bun-coverage.xml');
    expect(new SmarterCoverage(root, env).execute('test-results/bun-coverage.xml', [])).toBe(0);
    expect(env.XNU_BUN_JUNIT).toBe('test-results/bun-coverage.xml');
    expect(existsSync(junit)).toBe(true);
    expect(readFileSync(junit, 'utf8')).toContain('<testsuite');
  } finally {
    Object.entries(previous).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
    rmSync(root, { recursive: true, force: true });
  }
});
