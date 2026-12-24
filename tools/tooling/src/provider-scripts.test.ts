import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';

const run = (args: string[], env: Record<string, string> = {}) => spawnSync('bash', args, {
  encoding: 'utf8', env: { PATH: process.env.PATH, ...env },
});
const temporary = (use: (directory: string) => void) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'xnu provider '));
  try { use(directory); } finally { rmSync(directory, { recursive: true, force: true }); }
};

it('026/FR-001 gives both providers the same neutral names', () => {
  const names = (env: Record<string, string>) => run(
    ['-euc', '. .circleci/provider.sh; env | grep "^XNU_CI" | sort'],
    env,
  ).stdout.trim().split('\n');
  const shared = ['XNU_CI=true', 'XNU_CI_BRANCH=main', 'XNU_CI_JOB=e2e'];
  expect(names({
    CIRCLECI: 'true',
    CIRCLE_JOB: 'e2e',
    CIRCLE_NODE_INDEX: '1',
    CIRCLE_NODE_TOTAL: '3',
    CIRCLE_WORKFLOW_ID: 'w',
    CIRCLE_SHA1: 'abc',
    CIRCLE_BRANCH: 'main',
  })).toEqual([
    ...shared, 'XNU_CI_NODE_INDEX=1', 'XNU_CI_NODE_TOTAL=3', 'XNU_CI_SHA=abc', 'XNU_CI_WORKFLOW_ID=w',
  ]);
  expect(names({
    GITHUB_ACTIONS: 'true',
    GITHUB_JOB: 'e2e',
    GITHUB_RUN_ID: '7',
    GITHUB_SHA: 'abc',
    GITHUB_REF_NAME: 'main',
    XNU_CI_NODE_INDEX: '1',
    XNU_CI_NODE_TOTAL: '3',
  })).toEqual([
    ...shared, 'XNU_CI_NODE_INDEX=1', 'XNU_CI_NODE_TOTAL=3', 'XNU_CI_SHA=abc', 'XNU_CI_WORKFLOW_ID=7',
  ]);
  expect(run(['-euc', '. .circleci/provider.sh; env | grep -c "^XNU_CI" || true']).stdout.trim()).toBe('0');
});

it('026/FR-001 runs every main browser file exactly once on GitHub Actions', () => temporary((directory) => {
  const slices = [0, 1, 2, 3].map((index) => {
    const output = path.join(directory, String(index));
    const result = run(['.circleci/browser-slice.sh', output], {
      XNU_CI_NODE_INDEX: String(index), XNU_CI_NODE_TOTAL: '4',
    });
    expect(result.status, result.stderr).toBe(0);
    return readFileSync(output, 'utf8').trim().split('\n');
  });
  const expected = readdirSync('e2e').filter((file) => file.endsWith('.spec.ts') && file !== 'legal-acceptance.spec.ts');
  expect(slices.flat().sort()).toEqual(expected.sort());
  ['', '4', '-1', 'x'].forEach((index) => expect(run(
    ['.circleci/browser-slice.sh', path.join(directory, 'bad')],
    { XNU_CI_NODE_INDEX: index, XNU_CI_NODE_TOTAL: '4' },
  ).status).not.toBe(0));
}));

it('026/AC-007.1 decides for CircleCI without any request while the switch is off', () => temporary((directory) => {
  const output = path.join(directory, 'decision');
  const result = run(['.circleci/decide-provider.sh', output], { PATH: '/usr/bin:/bin' });
  expect(result.status, result.stderr).toBe(0);
  expect(readFileSync(output, 'utf8')).toBe('circleci\n');
  type Setup = { setup: boolean; parameters: Record<string, { default: boolean }> };
  const setup = YAML.parse(readFileSync('.circleci/config.yml', 'utf8')) as Setup;
  expect(setup.setup).toBe(true);
  expect(setup.parameters['provider-switch']!.default).toBe(false);
}));

it('026/NFR-001 gives the provider credential to main only', () => {
  type Entry = string | Record<string, { context?: string }>;
  type Setup = { workflows: Record<string, { when?: unknown; unless?: unknown; jobs: Entry[] }> };
  const { workflows } = YAML.parse(readFileSync('.circleci/config.yml', 'utf8')) as Setup;
  const switched = {
    and: ['<< pipeline.parameters.provider-switch >>', { equal: ['main', '<< pipeline.git.branch >>'] }],
  };
  expect(workflows).toEqual({
    provider: { unless: switched, jobs: ['provider'] },
    'provider-switch': { when: switched, jobs: [{ provider: { context: 'x-nurse-ci-provider' } }] },
  });
  expect(readFileSync('.circleci/pipeline.yml', 'utf8')).not.toContain('x-nurse-ci-provider');
});

it('026/AC-002.2 continues only for CircleCI and keeps the key out of the command line', () => temporary((directory) => {
  const decision = path.join(directory, 'decision');
  const [sent, called] = ['sent', 'called'].map((name) => path.join(directory, name)) as [string, string];
  writeFileSync(path.join(directory, 'curl'), `#!/bin/sh\necho "$@" > '${called}'\ncat > '${sent}'\n`, { mode: 0o700 });
  const next = (value: string, env = {}) => {
    writeFileSync(decision, `${value}\n`);
    return run(['.circleci/continue.sh', decision], { PATH: `${directory}:${process.env.PATH}`, ...env });
  };
  const key = { CIRCLE_CONTINUATION_KEY: 'sentinel-key' };
  expect(next('actions', key).status).toBe(0);
  expect(next('', key).status).toBe(1);
  expect(next('none', key).status).toBe(1);
  expect(next('circleci').status).not.toBe(0);
  expect(existsSync(called)).toBe(false);
  const result = next('circleci', key);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout + result.stderr + readFileSync(called, 'utf8')).not.toContain('sentinel-key');
  expect(JSON.parse(readFileSync(sent, 'utf8'))).toEqual({
    'continuation-key': 'sentinel-key',
    configuration: readFileSync('.circleci/pipeline.yml', 'utf8'),
    parameters: {},
  });
}));
