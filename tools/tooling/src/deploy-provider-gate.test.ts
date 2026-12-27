import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';
import { HOSTED, REQUIRED } from '../../ci-provider/src/required-gate.ts';

type Step = { id?: string; if?: string; run?: string };
type Job = {
  if: string;
  needs?: string;
  concurrency?: unknown;
  outputs?: Record<string, string>;
  steps: Step[];
};
type Workflow = {
  on: Record<string, unknown>;
  concurrency?: unknown;
  env: Record<string, string>;
  jobs: { verified: Job; deploy: Job };
};
const workflow = YAML.parse(readFileSync('.github/workflows/deploy-vercel.yml', 'utf8')) as Workflow;
const { on, jobs: { verified, deploy } } = workflow;
const sha = 'a'.repeat(40);
const current = "steps.tip.outputs.current == 'true'";

/** Runs one step of a job with a command that answers `answer`. */
function output(
  job: Job,
  id: string,
  command: string,
  answer: string,
  switches: Record<string, string> = { DEPLOY_SWITCH: 'on', REFRESH_SWITCH: 'on' },
): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'xnu-deploy-'));
  try {
    const file = path.join(directory, 'output');
    writeFileSync(file, '');
    writeFileSync(path.join(directory, command), `#!/bin/sh\n${answer}\n`, { mode: 0o700 });
    spawnSync('bash', ['-c', job.steps.find((step) => step.id === id)!.run!], {
      env: {
        PATH: `${directory}:${process.env.PATH}`,
        GITHUB_REPOSITORY: 'o/r',
        GITHUB_OUTPUT: file,
        SHA: sha,
        ...switches,
      },
    });
    return readFileSync(file, 'utf8').trim();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

it('026/FR-006 deploys only the tip of main, also after waiting for another deploy', () => {
  [verified, deploy].forEach((job) => {
    expect(output(job, 'tip', 'gh', `echo ${sha}`)).toBe('current=true');
    expect(output(job, 'tip', 'gh', `echo ${'b'.repeat(40)}`)).toBe('current=false');
    expect(output(job, 'tip', 'gh', 'exit 1')).toBe('');
  });
});

it('026/AC-006.1 and 019/AC-009.1 read the CircleCI gates and the refresh before any slower step', () => {
  const answer = (states: Record<string, string>) => output(verified, 'circleci', 'gh', `echo '${JSON.stringify({
    statuses: Object.entries(states).map(([name, state]) => ({ context: `ci/circleci: ${name}`, state })),
  })}'`);
  const green = Object.fromEntries(HOSTED.map((gate) => [gate, 'success']));
  expect(answer({ ...green, 'e2e-main': 'pending' })).toBe('verified=true');
  expect(answer({})).toBe('verified=false');
  // The three gates alone say nothing about the schema that the hosted code would meet.
  expect(answer(Object.fromEntries(REQUIRED.map((gate) => [gate, 'success'])))).toBe('verified=false');
  HOSTED.forEach((gate) => ['pending', 'failure', 'error'].forEach((state) => {
    expect(answer({ ...green, [gate]: state })).toBe('verified=false');
  }));
  expect(output(verified, 'circleci', 'gh', 'exit 1')).toBe('');
  expect(verified.steps.slice(0, 2).map((step) => step.id)).toEqual(['tip', 'circleci']);
});

it('026/AC-006.1 deploys only when one provider verified the commit', () => {
  // 019/AC-009.1: the command must be asked for the refresh as well.
  expect(output(verified, 'gate', 'bun', 'case "$*" in *--hosted=actions) echo actions ;; *) exit 1 ;; esac'))
    .toBe('deploy=true');
  expect(output(verified, 'gate', 'bun', 'echo circleci')).toBe('deploy=false');
  expect(output(verified, 'gate', 'bun', 'echo actions')).toBe('deploy=true');
  expect(output(verified, 'gate', 'bun', 'echo none')).toBe('deploy=false');
  expect(output(verified, 'gate', 'bun', 'exit 1')).toBe('');
  expect(verified.outputs!.deploy).toContain(
    "{ steps.circleci.outputs.verified == 'true' || steps.gate.outputs.deploy == 'true' }",
  );
});

it('026/FR-006 listens to both providers and puts every later step behind the gate', () => {
  expect(on).toMatchObject({ workflow_run: { workflows: ['CI'], branches: ['main'] } });
  expect(Object.keys(on)).toContain('status');
  // Jobs after the gates may fail; only a run that verified nothing is left out.
  expect(verified.if).toContain("github.event.workflow_run.conclusion != 'skipped'");
  expect(verified.if).not.toContain("workflow_run.conclusion == 'success'");
  // 026/AC-006.2: a fork can name its branch main and its workflow CI.
  expect(verified.if).toContain("github.event.workflow_run.event != 'pull_request'");
  expect(verified.if).toContain('github.event.workflow_run.head_repository.full_name == github.repository');
  HOSTED.forEach((gate) => expect(verified.if).toContain(`'ci/circleci: ${gate}'`));
  // Each event reads only its own provider (019/AC-011.1).
  expect(verified.steps[1]!.if).toBe(`${current} && github.event_name == 'status'`);
  verified.steps.slice(2).forEach((step) => expect(step.if).toBe(
    `${current} && github.event_name == 'workflow_run'`,
  ));
  expect(deploy).toMatchObject({ needs: 'verified', if: "needs.verified.outputs.deploy == 'true'" });
  expect(deploy.steps.length).toBeGreaterThan(3);
  deploy.steps.slice(1).forEach((step) => expect(step.if).toBe(current));
});

it('026/FR-006 lets no unrelated status cancel a deploy that waits', () => {
  expect(workflow.concurrency).toBeUndefined();
  expect(verified.concurrency).toBeUndefined();
  expect(deploy.concurrency).toEqual({ group: 'deploy-vercel', 'cancel-in-progress': false });
});

it('019/AC-012.1 publishes nothing unless the owner turned the deploy on', () => {
  // The switch comes first and holds for every event: the rest is one group after it.
  const condition = verified.if.replace(/\s+/gu, ' ').trim();
  const rest = /^\$\{\{ vars\.VERCEL_DEPLOY == 'on' && vars\.HOSTED_DATABASE_REFRESH == 'on' && (\(.*\)) \}\}$/u.exec(condition)?.[1] ?? '';
  let depth = 0;
  const closedAt = [...rest].findIndex((character) => {
    depth += { '(': 1, ')': -1 }[character] ?? 0;
    return depth === 0;
  });
  expect(rest).not.toBe('');
  expect(closedAt).toBe(rest.length - 1);
  // The only job that publishes needs the one behind the switch.
  expect(Object.keys(workflow.jobs)).toEqual(['verified', 'deploy']);
  expect(deploy.needs).toBe('verified');
});

it('019/AC-011.1 and 019/AC-012.1 take only the exact value on, for both switches', () => {
  expect(workflow.env.DEPLOY_SWITCH).toContain('{{ vars.VERCEL_DEPLOY }}');
  expect(workflow.env.REFRESH_SWITCH).toContain('{{ vars.HOSTED_DATABASE_REFRESH }}');
  const open = { DEPLOY_SWITCH: 'on', REFRESH_SWITCH: 'on' };
  // The deploy job asks again: a switch may be turned off while it waits.
  [verified, deploy].forEach((job) => {
    const answer = (switches: Record<string, string>) => (
      output(job, 'tip', 'gh', `echo ${sha}`, switches)
    );
    expect(job.steps[0]!.id).toBe('tip');
    expect(answer(open)).toBe('current=true');
    expect(answer({})).toBe('current=false');
    Object.keys(open).forEach((name) => {
      ['', 'off', 'true', 'ON', 'On', ' on', 'on ', 'on\n'].forEach((value) => {
        expect(answer({ ...open, [name]: value })).toBe('current=false');
      });
    });
  });
});

it('035/T-034 publishes nothing now that the API has no function to publish', () => {
  // A web host alone would meet an older API. The refusal comes before the first install.
  const refusal = deploy.steps[1]!;
  expect(refusal.if).toBe(current);
  expect(refusal.run).toContain('exit 1');
  expect(deploy.steps.map(({ run }) => run ?? '').join('\n')).not.toContain('x-coach-api');
});
