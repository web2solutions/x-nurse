import { spawnSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';
import SeedTests from '../../affected/src/seed-tests.ts';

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
    CIRCLE_WORKFLOW_WORKSPACE_ID: 'original',
    CIRCLE_SHA1: 'abc',
    CIRCLE_BRANCH: 'main',
  })).toEqual([
    ...shared, 'XNU_CI_NODE_INDEX=1', 'XNU_CI_NODE_TOTAL=3', 'XNU_CI_SHA=abc', 'XNU_CI_WORKFLOW_ID=w',
    'XNU_CI_WORKSPACE_ID=original',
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
  expect(names({
    GITHUB_ACTIONS: 'true',
    GITHUB_JOB: 'e2e-main (2)',
    GITHUB_RUN_ID: '7',
    GITHUB_SHA: 'abc',
    GITHUB_REF_NAME: 'main',
    XNU_CI_NODE_INDEX: '2',
    XNU_CI_NODE_TOTAL: '4',
  })).toEqual([
    'XNU_CI=true', 'XNU_CI_BRANCH=main', 'XNU_CI_JOB=e2e-main',
    'XNU_CI_NODE_INDEX=2', 'XNU_CI_NODE_TOTAL=4', 'XNU_CI_SHA=abc', 'XNU_CI_WORKFLOW_ID=7',
  ]);
  expect(run(['-euc', '. .circleci/provider.sh; env | grep -c "^XNU_CI" || true']).stdout.trim()).toBe('0');
});

// Discovery is real; the stand-in records the test program instead of running it.
const suiteRun = (directory: string, suite: string, env: Record<string, string>) => {
  const calls = path.join(directory, 'calls');
  rmSync(calls, { force: true });
  writeFileSync(path.join(directory, 'bun'), `#!/bin/sh
case "$*" in *smarter-discover.ts*) exec '${process.execPath}' "$@" ;; esac
echo "$@" > '${calls}'
`, { mode: 0o700 });
  writeFileSync(path.join(directory, 'circleci'), `#!/bin/sh
echo "circleci $@" > '${calls}'
exit 7
`, { mode: 0o700 });
  const result = run(['.circleci/test-suite.sh', suite], { PATH: `${directory}:${process.env.PATH}`, ...env });
  return { ...result, call: existsSync(calls) ? readFileSync(calls, 'utf8').trim() : '' };
};

it('026/FR-001, 027/FR-004 runs every main browser file exactly once on GitHub Actions', () => temporary((directory) => {
  const files = [0, 1, 2, 3].flatMap((index) => {
    const result = suiteRun(directory, 'e2e-main', { XNU_CI_NODE_INDEX: String(index), XNU_CI_NODE_TOTAL: '4' });
    expect(result.status, result.stderr).toBe(0);
    const [program, share] = result.call.split(' e2e-main browser-junit ') as [string, string];
    expect(program).toEndWith('tools/e2e/src/smarter-browser.ts');
    const saved = `tools/e2e/.e2e-slices/e2e-main-${index}.txt`;
    expect(readFileSync(saved, 'utf8').trim().split('\n')).toEqual(share.split(' '));
    rmSync(saved);
    return share.split(' ');
  });
  const expected = readdirSync('e2e').filter((file) => (
    file.endsWith('.spec.ts') && file !== 'legal-acceptance.spec.ts' && file !== 'clinic-proof-capture.spec.ts'
    && !SeedTests.browser(`e2e/${file}`)
  ));
  expect(files.sort()).toEqual(expected.map((file) => `e2e/${file}`).sort());
  ['', '4', '-1', 'x'].forEach((index) => {
    const result = suiteRun(directory, 'e2e-main', { XNU_CI_NODE_INDEX: index, XNU_CI_NODE_TOTAL: '4' });
    expect(result.status).not.toBe(0);
    expect(result.call).toBe('');
  });
  expect(suiteRun(directory, 'unknown', { XNU_CI_NODE_INDEX: '0', XNU_CI_NODE_TOTAL: '1' }).status).not.toBe(0);
}));

it('027/FR-002 uses only the CircleCI runner on CircleCI and keeps its failure', () => temporary((directory) => {
  const result = suiteRun(directory, 'e2e-main', { CIRCLECI: 'true', XNU_CI_NODE_INDEX: '0', XNU_CI_NODE_TOTAL: '4' });
  expect(result.call).toBe('circleci testsuite run e2e-main');
  expect(result.status).toBe(7);
}));

type Suite = { name: string; discover: string; run: string; outputs: Record<string, string> };

it('026/FR-001 calls the programs that test-suites.yml names for every suite', () => temporary((directory) => {
  const suites = readFileSync('.circleci/test-suites.yml', 'utf8').split(/^---$/mu).slice(1)
    .map((text) => YAML.parse(text) as Suite);
  expect(suites).toHaveLength(8);
  suites.forEach(({
    name, discover, run: command, outputs,
  }) => {
    expect(discover).toEndWith(`tools/affected/src/smarter-discover.ts ${name}`);
    const result = suiteRun(directory, name, { XNU_CI_NODE_INDEX: '0', XNU_CI_NODE_TOTAL: '1' });
    expect(result.status, result.stderr).toBe(0);
    const expected = command.replace(/^bun /u, '').replace(' << test.atoms >>', '')
      .replace(/"<< outputs\.([\w-]+) >>"/u, (_, key: string) => outputs[key]!);
    expect(result.call).toStartWith(`${expected} `);
    rmSync(`tools/e2e/.e2e-slices/${name}-0.txt`, { force: true });
  });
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
    parameters: { product: true, panel: true },
  });
}));

it('026/AC-016.1 passes the chosen browser jobs to the pipeline, and everything in doubt', () => temporary((directory) => {
  const [decision, scope, sent] = ['decision', 'scope', 'sent']
    .map((name) => path.join(directory, name)) as [string, string, string];
  writeFileSync(path.join(directory, 'curl'), `#!/bin/sh\ncat > '${sent}'\n`, { mode: 0o700 });
  writeFileSync(decision, 'circleci\n');
  const parameters = (text: string) => {
    writeFileSync(scope, text);
    const result = run(['.circleci/continue.sh', decision, scope], {
      PATH: `${directory}:${process.env.PATH}`, CIRCLE_CONTINUATION_KEY: 'key',
    });
    expect(result.status, result.stderr).toBe(0);
    return (JSON.parse(readFileSync(sent, 'utf8')) as { parameters: unknown }).parameters;
  };
  expect(parameters('product=true\npanel=false\n')).toEqual({ product: true, panel: false });
  expect(parameters('product=false\npanel=true\n')).toEqual({ product: false, panel: true });
  expect(parameters('product=false\npanel=false\n')).toEqual({ product: false, panel: false });
  ['', 'product=no\npanel=0\n', 'xproduct=false\n'].forEach((text) => (
    expect(parameters(text)).toEqual({ product: true, panel: true })
  ));
}));

it('035/T-051 turns the package on by a variable of the project, and by nothing else', () => temporary((directory) => {
  const [decision, sent] = ['decision', 'sent'].map((name) => path.join(directory, name)) as [string, string];
  writeFileSync(path.join(directory, 'curl'), `#!/bin/sh\ncat > '${sent}'\n`, { mode: 0o700 });
  writeFileSync(decision, 'circleci\n');
  const parameters = (value: string) => {
    const result = run(['.circleci/continue.sh', decision], {
      PATH: `${directory}:${process.env.PATH}`, CIRCLE_CONTINUATION_KEY: 'key', XNU_RELEASE_PACKAGE: value,
    });
    expect(result.status, result.stderr).toBe(0);
    return (JSON.parse(readFileSync(sent, 'utf8')) as { parameters: unknown }).parameters;
  };
  expect(parameters('on')).toEqual({ product: true, panel: true, 'release-package': true });
  ['', 'off', 'ON', 'true'].forEach((value) => (
    expect(parameters(value)).toEqual({ product: true, panel: true })
  ));
}));

it('026/AC-016.2 chooses by the changed files and runs everything when that fails', () => temporary((directory) => {
  mkdirSync(path.join(directory, '.circleci'));
  copyFileSync('.circleci/choose-jobs.sh', path.join(directory, '.circleci/choose-jobs.sh'));
  writeFileSync(path.join(directory, '.circleci/bootstrap.sh'), ': > "$BASH_ENV"\n');
  writeFileSync(path.join(directory, 'git'), '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  const choose = (provider: string, bun: string) => {
    writeFileSync(path.join(directory, 'decision'), `${provider}\n`);
    writeFileSync(path.join(directory, 'bun'), `#!/bin/sh\n${bun}\n`, { mode: 0o700 });
    const result = spawnSync('bash', ['.circleci/choose-jobs.sh', 'decision', 'scope'], {
      cwd: directory,
      encoding: 'utf8',
      env: { PATH: `${directory}:${process.env.PATH}`, BASH_ENV: path.join(directory, 'environment') },
    });
    expect(result.status, result.stderr).toBe(0);
    return readFileSync(path.join(directory, 'scope'), 'utf8');
  };
  const panelOnly = 'printf "product=false\\npanel=true\\n"';
  const all = 'product=true\npanel=true\n';
  expect(choose('circleci', panelOnly)).toBe('product=false\npanel=true\n');
  expect(choose('circleci', 'echo product=false; exit 1')).toBe(all);
  expect(choose('actions', panelOnly)).toBe(all);
}));
