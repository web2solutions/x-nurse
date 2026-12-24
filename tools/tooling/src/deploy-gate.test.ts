import { spawnSync } from 'node:child_process';
import {
  chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { describe, expect, it } from 'bun:test';

type Workflow = {
  jobs: { deploy: { if: string; steps: { id?: string; if?: string; run?: string }[] } };
};
const { deploy } = (YAML.parse(
  readFileSync('.github/workflows/deploy-vercel.yml', 'utf8'),
) as Workflow).jobs;
const [gate, ...rest] = deploy.steps;
const sha = 'a'.repeat(40);

/** Runs the gate script of the workflow with a `gh` that applies its filter to these statuses. */
function deploys(states: Record<string, string>): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'deploy-gate-'));
  try {
    writeFileSync(path.join(directory, 'main.json'), JSON.stringify({ sha }));
    writeFileSync(path.join(directory, 'status.json'), JSON.stringify({
      statuses: Object.entries(states).map(([name, state]) => ({ context: `ci/circleci: ${name}`, state })),
    }));
    writeFileSync(path.join(directory, 'gh'), `#!/bin/sh
case "$2" in */status) file=status.json ;; *) file=main.json ;; esac
exec jq -r "$4" "${directory}/$file"
`);
    chmodSync(path.join(directory, 'gh'), 0o755);
    const output = path.join(directory, 'output');
    const result = spawnSync('bash', ['-c', gate!.run!], {
      encoding: 'utf8',
      env: {
        PATH: `${directory}:${process.env.PATH}`, GITHUB_REPOSITORY: 'o/r', GITHUB_OUTPUT: output, SHA: sha,
      },
    });
    expect(result.stderr).toBe('');
    return readFileSync(output, 'utf8').trim();
  } finally {
    rmSync(directory, { recursive: true });
  }
}

describe('hosted deploy gate (019/FR-009, AC-009.1)', () => {
  const checks = { checks: 'success', e2e: 'success', 'zap-baseline': 'success' };

  it('waits for the hosted migration of the same commit', () => {
    expect(deploys(checks)).toBe('deploy=false');
    expect(deploys({ ...checks, 'hosted-catalog-seed': 'pending' })).toBe('deploy=false');
    expect(deploys({ ...checks, 'hosted-catalog-seed': 'failure' })).toBe('deploy=false');
    expect(deploys({ ...checks, 'hosted-catalog-seed': 'success' })).toBe('deploy=true');
    expect(deploys({ ...checks, e2e: 'failure', 'hosted-catalog-seed': 'success' })).toBe('deploy=false');
  });

  it('starts from that job, and every later step obeys the gate', () => {
    expect(gate!.id).toBe('gate');
    expect(deploy.if).toContain("'ci/circleci: hosted-catalog-seed'");
    expect(rest.every((step) => step.if === "steps.gate.outputs.deploy == 'true'")).toBe(true);
  });
});
