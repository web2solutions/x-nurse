import { expect, test } from 'bun:test';
import {
  existsSync, mkdtempSync, readFileSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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
  const env: NodeJS.ProcessEnv = {
    CIRCLECI: 'true',
    CIRCLE_JOB: 'verification',
    CIRCLE_NODE_INDEX: '0',
    CIRCLE_NODE_TOTAL: '3',
    XNU_COVERAGE_NODE_INDEX: '0',
    XNU_COVERAGE_NODE_TOTAL: '2',
    XNU_BUN_JUNIT: 'test-results/bun-coverage-0.xml',
  };
  const coverage = new SmarterCoverage(process.cwd(), env);
  expect(() => coverage.execute('test-results/bun-coverage.xml', [])).toThrow();
  expect(env.XNU_BUN_JUNIT).toBe('test-results/bun-coverage.xml');
});
