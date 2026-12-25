import { execFileSync } from 'node:child_process';
import {
  lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import LcovReport from '../../test-coverage/src/lcov-report.ts';
import cwdGitEnv from './git-env.ts';
import Timings, { type Report } from './timings.ts';

const workers = [0, 1];
const digest = (data: string) => Bun.SHA256.hash(data, 'hex');

/** 024/T-014. A successful shard proves actual discovery, never a planned subset. */
export default class CoverageParts {
  private readonly workflow: string;

  private readonly revision: string;

  private readonly directory: string;

  private readonly worker: number | undefined;

  private readonly rerun: boolean;

  constructor(private readonly root: string, env: NodeJS.ProcessEnv) {
    const {
      CIRCLE_WORKFLOW_ID: workflowId, CIRCLE_WORKFLOW_WORKSPACE_ID: workspaceId,
      CIRCLE_SHA1: revision, CIRCLE_JOB: job,
      CIRCLE_NODE_INDEX: index, CIRCLE_NODE_TOTAL: total,
    } = env;
    const workflow = workspaceId || workflowId;
    if (!workflow || !/^[\w-]+$/u.test(workflow)
      || (workflowId !== undefined && workflowId !== '' && !/^[\w-]+$/u.test(workflowId))
      || (workspaceId !== undefined && workspaceId !== '' && !/^[\w-]+$/u.test(workspaceId))
      || !revision || !/^[a-f0-9]{40}$/u.test(revision)
      || execFileSync('git', ['rev-parse', 'HEAD'], {
        cwd: root, encoding: 'utf8', env: cwdGitEnv(),
      }).trim() !== revision) {
      throw new Error('Expected current coverage workflow and checked-out revision.');
    }
    if (job === 'verification' && total === '3' && (index === '0' || index === '1')) {
      this.worker = Number(index);
    } else if ((job !== 'checks' && job !== 'coverage-order') || !(
      (total === '1' && index === '0') || (total === undefined && index === undefined)
    )) {
      throw new Error('Unexpected coverage partition.');
    }
    this.workflow = workflow;
    this.revision = revision;
    this.directory = path.join(root, 'coverage-parts');
    this.rerun = Boolean(workflowId && workspaceId && workflowId !== workspaceId);
  }

  saveOrder(hints: Report | undefined): void {
    const order = { revision: this.revision, workflow: this.workflow, hints: hints ?? null };
    writeFileSync(path.join(this.root, 'coverage-order.json'), JSON.stringify(order), {
      flag: 'wx', mode: 0o600,
    });
  }

  private order(inventory: Set<string>): Report | undefined {
    const file = path.join(this.root, 'coverage-order.json');
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 1024 * 1024) throw new Error('Invalid coverage order file.');
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (!data || typeof data !== 'object'
      || !('revision' in data) || data.revision !== this.revision
      || !('workflow' in data) || data.workflow !== this.workflow
      || !('hints' in data)) throw new Error('Invalid coverage order identity.');
    if (data.hints === null) return undefined;
    if (!Timings.measured(data.hints)
      || Object.keys(data.hints.files).some((name) => !inventory.has(name))) {
      throw new Error('Invalid coverage order hints.');
    }
    return data.hints;
  }

  run(inventory: string[], execute: (args: string[]) => number): number {
    if (this.worker === undefined) throw new Error('Only verification runs a test shard.');
    const hints = this.order(new Set(inventory));
    const index = this.worker;
    const target = path.join(this.directory, String(index));
    mkdirSync(this.directory, { recursive: true });
    // A CircleCI rerun keeps the workspace and may restore a successful shard from
    // the failed attempt. Spec 027 reruns that shard in full.
    if (this.rerun) rmSync(target, { recursive: true, force: true });
    mkdirSync(target);
    const directory = mkdtempSync(path.join(tmpdir(), 'xnu-coverage-'));
    try {
      const measured = path.join(directory, 'run.json');
      const input = JSON.stringify(hints ?? null);
      if (hints) writeFileSync(measured, input, { flag: 'wx', mode: 0o600 });
      // Bun replaces the timings file with only the tests it ran under --shard.
      const status = execute([
        `--shard=${index + 1}/${workers.length}`, `--coverage-dir=${directory}`,
        `--timings=${measured}`, '--update-timings',
      ]);
      if (status !== 0) return status;
      const report: unknown = JSON.parse(readFileSync(measured, 'utf8'));
      if (!Timings.measured(report)) throw new Error('Missing shard timing measurements.');
      const data = readFileSync(path.join(directory, 'lcov.info'), 'utf8');
      const receipt = {
        workflow: this.workflow,
        revision: this.revision,
        index,
        report,
        plan: digest(input),
        lcov: digest(data),
      };
      writeFileSync(path.join(target, 'lcov.info'), data, { flag: 'wx' });
      writeFileSync(path.join(target, 'receipt.json'), JSON.stringify(receipt), { flag: 'wx' });
      return status;
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }

  private static requireFolder(folder: string, expected: string[]): void {
    if (!lstatSync(folder).isDirectory()
      || readdirSync(folder).sort().join('\0') !== expected.join('\0')) {
      throw new Error('Missing or conflicting coverage evidence.');
    }
  }

  private read(index: number) {
    const folder = path.join(this.directory, String(index));
    CoverageParts.requireFolder(folder, ['lcov.info', 'receipt.json']);
    const receipt = path.join(folder, 'receipt.json');
    const lcov = path.join(folder, 'lcov.info');
    if (!lstatSync(receipt).isFile() || !lstatSync(lcov).isFile()) {
      throw new Error('Expected regular coverage evidence files.');
    }
    const item: unknown = JSON.parse(readFileSync(receipt, 'utf8'));
    const data = readFileSync(lcov, 'utf8');
    if (!item || typeof item !== 'object'
      || !('workflow' in item) || item.workflow !== this.workflow
      || !('revision' in item) || item.revision !== this.revision
      || !('index' in item) || item.index !== index
      || !('plan' in item) || typeof item.plan !== 'string' || !/^[a-f0-9]{64}$/u.test(item.plan)
      || !('lcov' in item) || item.lcov !== digest(data)
      || !('report' in item) || !Timings.measured(item.report)) {
      throw new Error(`Invalid coverage evidence for worker ${index}.`);
    }
    // Check each report boundary before combining duplicate source records across workers.
    new LcovReport(this.root).read(lcov);
    return { data, plan: item.plan, report: item.report };
  }

  combine(inventory: string[]): Report {
    if (this.worker !== undefined) throw new Error('Only checks reconciles coverage.');
    CoverageParts.requireFolder(this.directory, workers.map(String));
    const parts = workers.map((index) => this.read(index));
    const expected = digest(JSON.stringify(this.order(new Set(inventory)) ?? null));
    if (parts.some((part) => part.plan !== expected)) {
      throw new Error('Workers used different scheduling data.');
    }
    const remaining = new Set(inventory);
    const files = parts.flatMap(({ report }) => Object.entries(report.files));
    files.forEach(([file]) => {
      if (!remaining.delete(file)) throw new Error('Duplicate or unexpected test in coverage.');
    });
    if (remaining.size) throw new Error(`Coverage is missing ${remaining.size} test files.`);
    const folder = path.join(this.root, 'coverage');
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, 'lcov.info'), parts.map(({ data }) => data).join('\n'));
    return { version: 1, files: Object.fromEntries(files) };
  }
}
