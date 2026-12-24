import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';

type Step = { id?: string; if?: string; run?: string };
type Workflow = { on: Record<string, unknown>; jobs: { deploy: { if: string; steps: Step[] } } };
const { on, jobs: { deploy } } = YAML.parse(
  readFileSync('.github/workflows/deploy-vercel.yml', 'utf8'),
) as Workflow;
const sha = 'a'.repeat(40);

/** Runs one step of the workflow with a command that answers `answer`. */
function output(id: string, command: string, answer: string): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'xnu-deploy-'));
  try {
    const file = path.join(directory, 'output');
    writeFileSync(file, '');
    writeFileSync(path.join(directory, command), `#!/bin/sh\n${answer}\n`, { mode: 0o700 });
    spawnSync('bash', ['-c', deploy.steps.find((step) => step.id === id)!.run!], {
      env: {
        PATH: `${directory}:${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r', GITHUB_OUTPUT: file, SHA: sha,
      },
    });
    return readFileSync(file, 'utf8').trim();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

it('026/FR-006 deploys only the tip of main', () => {
  expect(output('tip', 'gh', `echo ${sha}`)).toBe('current=true');
  expect(output('tip', 'gh', `echo ${'b'.repeat(40)}`)).toBe('current=false');
  expect(output('tip', 'gh', 'exit 1')).toBe('');
});

it('026/AC-006.1 deploys only when one provider verified the commit', () => {
  expect(output('gate', 'bun', 'echo circleci')).toBe('deploy=true');
  expect(output('gate', 'bun', 'echo actions')).toBe('deploy=true');
  expect(output('gate', 'bun', 'echo none')).toBe('deploy=false');
  expect(output('gate', 'bun', 'exit 1')).toBe('');
});

it('026/FR-006 listens to both providers and puts every later step behind the gate', () => {
  expect(on).toMatchObject({ workflow_run: { workflows: ['CI'], branches: ['main'] } });
  expect(Object.keys(on)).toContain('status');
  // Jobs after the gates may fail; only a run that verified nothing is left out.
  expect(deploy.if).toContain("github.event.workflow_run.conclusion != 'skipped'");
  expect(deploy.if).not.toContain("workflow_run.conclusion == 'success'");
  ['checks', 'e2e', 'zap-baseline'].forEach((gate) => expect(deploy.if).toContain(`'ci/circleci: ${gate}'`));
  const position = deploy.steps.findIndex((step) => step.id === 'gate');
  expect(position).toBeGreaterThan(0);
  deploy.steps.slice(1, position + 1)
    .forEach((step) => expect(step.if).toBe("steps.tip.outputs.current == 'true'"));
  const later = deploy.steps.slice(position + 1);
  expect(later.length).toBeGreaterThan(0);
  later.forEach((step) => expect(step.if).toBe("steps.gate.outputs.deploy == 'true'"));
});
