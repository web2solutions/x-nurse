import {
  mkdirSync, mkdtempSync, readFileSync, rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { YAML } from 'bun';
import { expect, it } from 'bun:test';

type Workflow = {
  jobs: Record<string, {
    if?: string;
    needs?: string[];
    'timeout-minutes'?: number;
    steps: Array<{ run?: string; if?: string; env?: Record<string, string> }>;
  }>;
};

type CircleWorkflow = {
  jobs: Record<string, { steps: Array<{ run?: {
    name: string;
    command: string;
    no_output_timeout?: string;
  } }> }>;
};

it('040/T-028,T-025 requires the real panel laboratory before the e2e gate', () => {
  const workflow = YAML.parse(readFileSync('.github/workflows/ci.yml', 'utf8')) as Workflow;
  const panel = workflow.jobs['panel-e2e'];
  expect(panel).toBeDefined();
  expect(panel?.if).toBe("(vars.CI_PROVIDER == 'actions' || github.event_name == 'workflow_dispatch') && needs.scope.outputs.panel == 'true'");
  expect(workflow.jobs.e2e?.needs).toContain('panel-e2e');
  const drill = panel?.steps.find(({ run }) => run?.includes('bash infra/server/test/ci-panel.sh'));
  expect(drill).toBeDefined();
  expect(drill?.if).toBeUndefined();
  expect(drill?.run).toContain('test -s panel-reports/result.json');
  expect(JSON.stringify(panel)).not.toContain('secrets.');
});

it('040/T-025 creates success evidence only after all drills and labels external proof honestly', () => {
  const runner = readFileSync('infra/server/test/ci-panel.sh', 'utf8');
  expect(runner).toContain('set -euo pipefail');
  expect(runner).toContain('unset DRILL_KEEP');
  expect(runner).toContain('rm -f panel-reports/result.json');
  const sourceState = runner.indexOf('bun test ./infra/server/panel/client/components/UI/source-state.test.tsx');
  const paths = runner.indexOf('bash infra/server/test/request-path-drill.sh');
  const privacy = runner.indexOf('bash infra/server/test/delegation-path-drill.sh');
  const limits = runner.indexOf('bash infra/server/test/panel-limits-drill.sh');
  const panel = runner.indexOf('bash infra/server/test/panel-drill.sh');
  const receipt = runner.indexOf('await Bun.write');
  expect(sourceState).toBeGreaterThan(0);
  expect(paths).toBeGreaterThan(sourceState);
  expect(privacy).toBeGreaterThan(paths);
  expect(limits).toBeGreaterThan(privacy);
  expect(panel).toBeGreaterThan(limits);
  expect(receipt).toBeGreaterThan(panel);
  expect(runner).toContain('externalProviderProof:false');
  expect(runner).toContain('productRuntimeProof:false');
  expect(runner).toContain('passed:["source-state","request-path"');
});

it('040/T-025 bounds the quiet redacted laboratory without the CircleCI ten-minute default', () => {
  const circle = YAML.parse(readFileSync('.circleci/pipeline.yml', 'utf8')) as CircleWorkflow;
  const actions = YAML.parse(readFileSync('.github/workflows/ci.yml', 'utf8')) as Workflow;
  const name = 'Run required panel and request-path laboratories';
  const run = circle.jobs['panel-e2e']?.steps.find((step) => step.run?.name === name)?.run;
  const command = actions.jobs['panel-e2e']?.steps.find((step) => step.run?.includes('bash infra/server/test/ci-panel.sh'))?.run;
  expect(run).toBeDefined();
  expect(run?.no_output_timeout).toBe('35m');
  expect(run?.command).toContain('set -euo pipefail');
  expect(run?.command).toContain('timeout --signal=TERM --kill-after=10s 35m bash infra/server/test/ci-panel.sh');
  expect(command?.trim()).toBe(run?.command.trim());
  expect(actions.jobs['panel-e2e']?.['timeout-minutes']).toBe(35);
});

it('040/AC-020.1 T-025 keeps mapped laboratory requests in Chromium transport', () => {
  const drill = readFileSync('infra/server/test/panel-drill.ts', 'utf8');
  // APIRequestContext does not use Chromium's host-resolver-rules. A request through
  // it can reach the public deployment instead of the certificate-pinned laboratory.
  const bypasses = [...drill.matchAll(/\.request\.(?:get|post|fetch|head|delete|put|patch)\s*\(/gu)]
    .map(([call]) => call);
  expect(bypasses).toEqual([]);
});

it('040/AC-015.1 redacts secrets before keeping or printing drill output', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'panel-report-'));
  mkdirSync(path.join(directory, 'panel-reports'));
  const script = path.resolve('infra/server/test/redact-drill.ts');
  try {
    const run = Bun.spawn([process.execPath, script, 'panel-reports/check.log'], {
      cwd: directory,
      stdin: new Blob([`${'ok: retained stage\n'.repeat(400)}password=drill-only-password token=drill-only-token ana@example.test\nfinal laboratory result\n`]),
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const output = await new Response(run.stdout).text();
    expect(await run.exited).toBe(0);
    const kept = readFileSync(path.join(directory, 'panel-reports/check.log'), 'utf8');
    expect(output).toBe(kept);
    expect(kept).toContain('final laboratory result');
    expect(kept.split('ok: retained stage')).toHaveLength(401);
    ['drill-only-password', 'drill-only-token', 'ana@example.test'].forEach((secret) => {
      expect(kept).not.toContain(secret);
    });
  } finally {
    rmSync(directory, { recursive: true });
  }
});

it('026/AC-013.1 measures load and performance on dev and main, and proves that it did', () => {
  const runner = readFileSync('infra/server/test/ci-panel.sh', 'utf8');
  const lines = runner.split('\n');
  const from = lines.findIndex((line) => line.startsWith('case "$') && line.includes('XNU_CI_BRANCH:-dev'));
  const choice = lines.slice(from, lines.indexOf('esac', from) + 1).join('\n');
  const mode = (branch?: string) => Bun.spawnSync(['bash', '-euc', `${choice}\nprintf %s "$PANEL_MODE"`], {
    env: { PATH: process.env.PATH ?? '', ...(branch === undefined ? {} : { XNU_CI_BRANCH: branch }) },
  }).stdout.toString();
  expect(['dev', 'main', undefined, 'topic', 'dev-old'].map(mode))
    .toEqual(['complete', 'complete', 'complete', 'functional', 'functional']);
  // Each proof that the complete mode asks for is a line that only that mode writes.
  const asked = [...runner.matchAll(/'([^']+)'(?= '|; do)/gu)].map(([, text]) => text!);
  expect(asked).toHaveLength(4);
  const drill = ['panel-drill', 'panel-budget-proof', 'request-investigation-proof']
    .map((name) => readFileSync(`infra/server/test/${name}.ts`, 'utf8')).join('\n');
  asked.slice(0, 3).forEach((text) => expect(drill).toContain(text));
  expect(drill).toContain('if (complete) await PanelBudgetProof.run(');
  expect(drill).toContain('if (complete) await quiet.waitForTimeout(');
  expect(runner).toContain('mode:process.env.PANEL_MODE');
});
