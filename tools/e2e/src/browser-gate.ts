import {
  mkdirSync, readdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import SeedTests from '../../affected/src/seed-tests.ts';

export type BrowserIdentity = { id: string; file: string };
export type BrowserCase = BrowserIdentity & { duration: number; attempts: string[] };
type Summary = { cases: number; retries: number; skipped: number };

const isolated = ['site-cache', 'guide-seed', 'empty-catalog', 'catalog-ac', 'development'];
const main = ['main-0', 'main-1', 'main-2', 'main-3'];
const legal = 'e2e/legal-acceptance.spec.ts';
// It only takes pictures for a review, by hand, and playwright.config.ts leaves it out of every
// lane. It is the one spec file without a lane: any other one still fails the comparison below.
const proofCapture = 'e2e/clinic-proof-capture.spec.ts';
// XNU-135 is the only local proof without a shared database on CircleCI.
const localOnly = 'ef6db21e76dabf1be598-04386cbe16c2b43ffab0';
const filePattern = /^e2e\/(?:[\w-]+\/)?[\w.-]+\.spec\.ts$/u;
const scopePattern = /^[\w-]+$/u;
const idPattern = /^[a-f0-9]{20}-[a-f0-9]{20}$/u;

/** 024/AC-012.1. Compare independent, unfiltered discovery with each job's final results. */
export default class BrowserGate {
  private readonly folder: string;

  private readonly revision: string;

  private readonly workflow: string;

  private readonly workspace: string | undefined;

  constructor(private readonly root: string, env: Record<string, string | undefined>) {
    const { XNU_CI_WORKFLOW_ID: workflow, XNU_CI_SHA: revision } = env;
    const workspace = env.XNU_CI_WORKSPACE_ID || undefined;
    if (!workflow || !scopePattern.test(workflow) || (workspace && !scopePattern.test(workspace))
      || !revision || !/^[a-f0-9]{40}$/u.test(revision)) {
      throw new Error('Browser evidence needs the CI workflow and revision.');
    }
    // 027/AC-010.1. CircleCI reruns keep their workspace but get a fresh workflow id.
    this.workspace = workspace;
    this.workflow = workflow;
    this.revision = revision;
    this.folder = path.join(root, 'tools/e2e/.e2e-receipts', workspace ?? workflow);
  }

  inventory(suite: string, cases: BrowserIdentity[]): void {
    this.persist(`inventory-${suite}`, cases.map(({ file, id }) => ({ file, id })));
  }

  record(lane: string, cases: BrowserCase[]): void {
    BrowserGate.results(cases, lane);
    BrowserGate.writeJunit(this.root, lane, cases, process.env.XNU_BROWSER_JUNIT_DIR);
    this.persist(lane, cases);
  }

  /** 027/FR-007. JUnit for Smarter Testing, including failed cases. Receipts stay on record(). */
  static writeJunit(root: string, lane: string, cases: BrowserCase[], directory?: string): void {
    if (!/^[\w-]+$/u.test(lane) || !cases.length) throw new Error('Invalid or empty browser JUnit.');
    const folder = directory
      ? path.resolve(root, directory)
      : path.join(root, 'browser-junit');
    mkdirSync(folder, { recursive: true });
    const rows = cases.map(({
      file, id, duration, attempts,
    }) => {
      BrowserGate.identity({ file, id });
      if (!Number.isFinite(duration) || duration < 0) throw new Error('Invalid browser duration.');
      const skip = attempts.at(-1) === 'skipped' ? '<skipped/>' : '';
      const failure = ['failed', 'timedOut', 'interrupted'].includes(attempts.at(-1) ?? '')
        ? '<failure/>' : '';
      return `<testcase file="${file}" classname="${file}" name="${id}" time="${duration / 1000}">${skip}${failure}</testcase>`;
    });
    const skipped = cases.filter((item) => item.attempts.at(-1) === 'skipped').length;
    const xml = `<testsuite name="${lane}" tests="${rows.length}" skipped="${skipped}">\n${rows.join('\n')}\n</testsuite>\n`;
    writeFileSync(path.join(folder, `${lane}.xml`), xml);
  }

  private persist(group: string, cases: BrowserIdentity[]): void {
    if (!/^[\w-]+$/u.test(group) || !cases.length) throw new Error('Invalid or empty browser evidence.');
    mkdirSync(this.folder, { recursive: true });
    writeFileSync(path.join(this.folder, `${group}.json`), JSON.stringify({
      revision: this.revision, workflow: this.workflow, workspace: this.workspace, group, cases,
    }), { flag: 'wx' });
  }

  private read(group: string): unknown[] {
    const record: unknown = JSON.parse(readFileSync(path.join(this.folder, `${group}.json`), 'utf8'));
    if (!record || typeof record !== 'object'
      || !('workflow' in record) || typeof record.workflow !== 'string' || !scopePattern.test(record.workflow)
      || (this.workspace
        ? !('workspace' in record) || record.workspace !== this.workspace
        : 'workspace' in record || record.workflow !== this.workflow)
      || !('revision' in record) || record.revision !== this.revision
      || !('group' in record) || record.group !== group
      || !('cases' in record) || !Array.isArray(record.cases) || !record.cases.length) {
      throw new Error(`Invalid or stale browser evidence for ${group}.`);
    }
    return record.cases;
  }

  static identity(item: unknown): BrowserIdentity {
    if (!item || typeof item !== 'object'
      || !('id' in item) || typeof item.id !== 'string' || !idPattern.test(item.id)
      || !('file' in item) || typeof item.file !== 'string' || !filePattern.test(item.file)) {
      throw new Error('Malformed browser case identity.');
    }
    return { id: item.id, file: item.file };
  }

  private static result(item: unknown, lane: string): BrowserCase {
    const { id, file } = BrowserGate.identity(item);
    const specialized = lane === 'legal' ? file === legal : file.startsWith(`e2e/${lane}/`);
    const own = main.includes(lane) ? file !== legal && file.split('/').length === 2 : specialized;
    if (!own || !item || typeof item !== 'object'
      || !('duration' in item) || typeof item.duration !== 'number' || !Number.isFinite(item.duration)
      || item.duration < 0 || !('attempts' in item) || !Array.isArray(item.attempts)) {
      throw new Error(`Invalid browser result in ${lane}.`);
    }
    const { attempts } = item;
    const final = attempts.at(-1);
    const localSkip = id === localOnly && final === 'skipped' && attempts.length === 1;
    if ((!localSkip && final !== 'passed') || attempts.length > (lane === 'development' ? 1 : 2)
      || attempts.slice(0, -1).some((attempt) => (
        !['failed', 'timedOut', 'passed', 'skipped'].includes(attempt)
      ))) {
      throw new Error(`Incomplete browser case ${file} (${id}).`);
    }
    return {
      id, file, duration: item.duration, attempts,
    };
  }

  private static results(records: unknown[], lane: string): BrowserCase[] {
    const cases = records.map((record) => BrowserGate.result(record, lane));
    // A serial replay has the shape [past successes] failure [deferred cases].
    // Each member must finish successfully. No case can borrow another file's retry.
    let awaitingFailure: string | undefined;
    let recovering: string | undefined;
    cases.forEach(({ attempts, file }) => {
      const first = attempts.length === 2 ? attempts[0] : undefined;
      if (awaitingFailure && (awaitingFailure !== file || !first || first === 'skipped')) {
        throw new Error('Unmatched replay before a serial failure.');
      }
      if (first === 'skipped' && recovering !== file) {
        throw new Error('Unmatched deferred browser case.');
      }
      awaitingFailure = first === 'passed' ? file : undefined;
      recovering = first && first !== 'passed' ? file : undefined;
    });
    if (awaitingFailure) throw new Error('Unmatched browser replay.');
    return cases;
  }

  private expected(): Map<string, string> {
    const expected = new Map<string, string>();
    ['main', ...isolated].forEach((name) => {
      this.read(`inventory-${name}`).forEach((record) => {
        const { id, file } = BrowserGate.identity(record);
        if (expected.has(id)) throw new Error(`Repeated discovery of ${file} (${id}).`);
        expected.set(id, file);
      });
    });
    // 024/AC-001.1: Playwright IDs include project, path and complete title. Pin the
    // original proof set while allowing additional cases to join discovery immediately.
    const baseline = readFileSync(path.join(this.root, 'tools/e2e/browser-baseline.txt'), 'utf8');
    baseline.trim().split(/\r?\n/u).forEach((row) => {
      const [file, id] = row.split(' ');
      // 026/FR-014: the seed tests run with their own command.
      if (file && SeedTests.browser(file)) return;
      if (!id || expected.get(id) !== file) throw new Error(`Missing browser baseline case: ${row}.`);
    });
    const found = new Set(expected.values());
    const all = readdirSync(path.join(this.root, 'e2e'), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.spec.ts')).map((file) => `e2e/${file}`)
      .filter((file) => file !== proofCapture && !SeedTests.browser(file));
    if (all.length !== found.size || all.some((file) => !found.has(file))) {
      throw new Error('Browser discovery and on-disk spec files differ.');
    }
    return expected;
  }

  verify(phase: string): Summary {
    const lanes = [...main, ...isolated];
    const expected = this.expected();
    if (phase === 'complete') lanes.push('legal');
    else if (phase === 'before-legal') {
      expected.forEach((file, id) => { if (file === legal) expected.delete(id); });
    } else throw new Error('Unknown browser verification phase.');
    const reports = readdirSync(this.folder).filter((file) => !file.startsWith('inventory-'));
    if (reports.length !== lanes.length) throw new Error('Unexpected number of browser receipts.');
    const summary = { cases: 0, retries: 0, skipped: 0 };
    const owners = new Map<string, string>();
    lanes.forEach((lane) => {
      BrowserGate.results(this.read(lane), lane).forEach(({ file, id, attempts }) => {
        if (expected.get(id) !== file || (owners.has(file) && owners.get(file) !== lane)) {
          throw new Error(`Unexpected, repeated or split browser case: ${file} (${id}).`);
        }
        owners.set(file, lane);
        expected.delete(id);
        summary.cases += 1;
        summary.retries += attempts.length - 1;
        if (attempts.at(-1) === 'skipped') summary.skipped += 1;
      });
    });
    if (expected.size) throw new Error(`Missing browser cases: ${[...expected.values()].join(', ')}.`);
    return summary;
  }
}

if (import.meta.main) {
  const gate = new BrowserGate(process.cwd(), process.env);
  process.stdout.write(`${JSON.stringify(gate.verify(process.argv[2] ?? ''))}\n`);
}
