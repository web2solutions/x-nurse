import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { types } from 'node:util';
import type { ReporterDescription } from '@playwright/test';
import type {
  FullConfig, FullResult, Reporter,
} from '@playwright/test/reporter';
import BrowserGate from './browser-gate.ts';

type Environment = Record<string, string | undefined>;
type Stage = { category: string; title: string; duration?: number; error?: unknown };
const mealStages = ['frozen-time', 'write', 'storage', 'sign-in', 'screen', 'read'] as const;
const failureLimits = { entries: 64, message: 16_384, prefix: 256 } as const;
const failureCall = /^(locator\.(click|fill)|(?:page|frame)\.goto|browserContext\.newPage): /u;
type FailureKind = 'selector-ambiguity' | 'timeout' | 'target-closed' | 'other';

type CaseResult = {
  id: string;
  location: { file: string; line?: number };
  results: {
    status: string; duration: number; steps?: readonly Stage[]; errors?: readonly unknown[];
  }[];
};

/** Emit identifiers, timings and validated source positions; never traces or response bodies. */
export default class BrowserReporter implements Reporter {
  private tests: CaseResult[] = [];

  private root = process.cwd();

  constructor(private readonly options: { suite?: string } = {}) {}

  static reporters(outputFolder: string): ReporterDescription[] | 'list' {
    if (!process.env.CI && process.env.XNU_BROWSER_JUNIT !== '1') return 'list';
    const suite = outputFolder.replace(/^playwright-report-?/u, '') || 'main';
    return [['./tools/e2e/src/browser-reporter.ts', { suite }]];
  }

  private identify(test: Pick<CaseResult, 'id' | 'location'>) {
    const { id, location } = test;
    const file = path.relative(this.root, location.file).split(path.sep).join('/');
    const line = location.line ?? 0;
    if (!Number.isSafeInteger(line) || line < 0) throw new Error('Invalid test line.');
    return { ...BrowserGate.identity({ file, id }), line };
  }

  private static attempt({ status, duration }: CaseResult['results'][number]) {
    if (!['passed', 'failed', 'timedOut', 'skipped', 'interrupted'].includes(status)
      || !Number.isFinite(duration) || duration < 0) {
      throw new Error('Invalid browser attempt.');
    }
    return { status, duration };
  }

  static catalogTimes(steps: readonly Stage[]): string[] {
    const stages = [
      'database', 'mobile-navigation', 'mobile-ready', 'mobile-capture',
      'desktop-navigation', 'desktop-ready', 'desktop-capture',
    ];
    return steps.flatMap(({ category, title, duration }) => {
      if (category !== 'test.step' || duration === undefined
        || !Number.isSafeInteger(duration) || duration < 0) return [];
      const stage = stages.find((name) => title === `007/${name}`);
      return stage ? [`${stage}=${duration}ms`] : [];
    });
  }

  static failureStage(steps: readonly Stage[]) {
    return mealStages.find((code) => steps.some((step) => (
      step.category === 'test.step' && step.error && step.title === `AC-015.4/${code}`
    )));
  }

  private static ownData(value: unknown, key: PropertyKey): unknown {
    try {
      if (!value || typeof value !== 'object' || types.isProxy(value)) return undefined;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor && Object.hasOwn(descriptor, 'value') ? descriptor.value : undefined;
    } catch {
      return undefined;
    }
  }

  private static failureErrors(errors: unknown): unknown[] {
    if (types.isProxy(errors) || !Array.isArray(errors)) return [];
    const length = BrowserReporter.ownData(errors, 'length');
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) return [];
    return Array.from({ length: Math.min(length, failureLimits.entries) }, (_, index) => (
      BrowserReporter.ownData(errors, String(index))
    ));
  }

  static failureKind(error: unknown): FailureKind {
    const message = BrowserReporter.ownData(error, 'message');
    if (typeof message !== 'string' || message.length > failureLimits.message) return 'other';
    const prefix = message.slice(0, failureLimits.prefix);
    const name = /^(?:Error|TimeoutError): /u.exec(prefix);
    const tail = name ? prefix.slice(name[0].length) : prefix;
    // The pinned Bun stack also exposes these proved Playwright calls without their namespace.
    const call = name ? failureCall.exec(tail) ?? /^(click|fill|goto|newPage): /u.exec(tail) : null;
    const body = call ? tail.slice(call[0].length) : tail;
    const locatorCall = call?.[2] !== undefined
      || call?.[0] === 'click: ' || call?.[0] === 'fill: ';
    if (locatorCall && body.startsWith('Error: strict mode violation: ')) {
      return 'selector-ambiguity';
    }
    if (call && /^Target page, context or browser has been closed(?:\r?\n|$)/u.test(body)) {
      return 'target-closed';
    }
    if ((call && /^Timeout [0-9]{1,9}ms exceeded\.(?:\r?\n|$)/u.test(body))
      || /^Test timeout of [0-9]{1,9}ms exceeded\.(?:\r?\n|$)/u.test(body)) {
      return 'timeout';
    }
    return 'other';
  }

  private failureLocations(file: string, errors: readonly unknown[] = []) {
    const expected = path.resolve(file);
    const seen = new Set<string>();
    return errors.flatMap((error) => {
      if (seen.size >= 3) return [];
      try {
        if (!error || typeof error !== 'object' || types.isProxy(error)
          || !('location' in error)) return [];
        const value = error.location;
        if (!value || typeof value !== 'object'
          || !('file' in value) || !('line' in value) || !('column' in value)) return [];
        const { file: candidate, line, column } = value;
        if (typeof candidate !== 'string' || candidate.split(/[\\/]/u).includes('..')
          || path.resolve(this.root, candidate) !== expected
          || typeof line !== 'number' || typeof column !== 'number'
          || !Number.isSafeInteger(line) || line <= 0 || line > 999_999_999
          || !Number.isSafeInteger(column) || column <= 0 || column > 999_999_999) {
          return [];
        }
        const key = `${line}:${column}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ line, column }];
      } catch {
        return [];
      }
    });
  }

  // Emit progress without Playwright's raw errors, application output or attachments.
  onTestEnd(test: CaseResult, result: CaseResult['results'][number]): void {
    const { file, line, id } = this.identify(test);
    const { status, duration } = BrowserReporter.attempt(result);
    if (status === 'failed' || status === 'timedOut') {
      const errors = BrowserReporter.failureErrors(result.errors);
      this.failureLocations(test.location.file, errors).forEach((position) => {
        process.stdout.write(
          `Browser failure location: ${file} ${id} line=${position.line} column=${position.column}\n`,
        );
      });
      process.stdout.write(`Browser failure kind: ${file} ${id} ${BrowserReporter.failureKind(errors[0])}\n`);
    }
    if (file === 'e2e/training-catalogs.spec.ts') {
      const times = BrowserReporter.catalogTimes(result.steps ?? []);
      if (times.length) process.stdout.write(`007/NFR-004 ${times.join(' ')}\n`);
    }
    if (status !== 'passed' && file === 'e2e/nutrition-privacy.spec.ts') {
      const stage = BrowserReporter.failureStage(result.steps ?? []);
      if (stage) process.stdout.write(`AC-015.4 failed stage ${stage}\n`);
    }
    process.stdout.write(`${file}:${line} ${id} ${status} ${duration}ms\n`);
  }

  private diagnostics({ status, duration }: FullResult): void {
    const suite = this.options.suite ?? 'main';
    if (!/^(?:main|site-cache|guide-seed|empty-catalog|catalog-ac|development)$/u.test(suite)
      || !['passed', 'failed', 'timedout', 'interrupted'].includes(status)
      || !Number.isFinite(duration) || duration < 0) {
      throw new Error('Invalid browser run.');
    }
    const cases = this.tests.map((test) => ({
      ...this.identify(test),
      attempts: test.results.map(BrowserReporter.attempt),
    }));
    const folder = path.join(this.root, 'playwright-report/diagnostics');
    mkdirSync(folder, { recursive: true });
    const report = JSON.stringify({ status, duration, cases });
    writeFileSync(path.join(folder, `${suite}.json`), report, { mode: 0o600 });
    process.stdout.write(`Browser suite ${suite} ${status}: ${cases.length} cases in ${duration}ms.\n`);
  }

  static lane(env: Environment): string {
    const job = (env.XNU_CI_JOB ?? '').replace(/ \(\d+\)$/u, '');
    if (job === 'e2e') return 'legal';
    if (job === 'e2e-isolated' && env.E2E_SUITE) return env.E2E_SUITE;
    if (job === 'e2e-main' && env.XNU_CI_NODE_TOTAL === '4'
      && /^[0-3]$/u.test(env.XNU_CI_NODE_INDEX ?? '')) return `main-${env.XNU_CI_NODE_INDEX}`;
    throw new Error('Expected four Chromium workers or a known browser job.');
  }

  static writeResults(
    root: string,
    env: Environment,
    tests: CaseResult[],
    suite = 'main',
  ): void {
    const lane = env.CIRCLECI === 'true' || env.CI === 'true'
      ? BrowserReporter.lane(env)
      : (env.XNU_BROWSER_LANE || suite);
    const cases = tests.map(({ id, location, results }) => ({
      id,
      file: path.relative(root, location.file).split(path.sep).join('/'),
      attempts: results.map((result) => result.status),
      duration: results.reduce((total, result) => total + result.duration, 0),
    }));
    BrowserGate.writeJunit(root, lane, cases, env.XNU_BROWSER_JUNIT_DIR);
  }

  static publish(root: string, env: Environment, tests: CaseResult[]): void {
    const gate = new BrowserGate(root, env);
    const cases = tests.map(({ id, location, results }) => ({
      id,
      file: path.relative(root, location.file).split(path.sep).join('/'),
      attempts: results.map((result) => result.status),
      duration: results.reduce((total, result) => total + result.duration, 0),
    }));
    if (env.XNU_BROWSER_DISCOVERY === '1') gate.inventory(env.E2E_SUITE || 'main', cases);
    else gate.record(BrowserReporter.lane(env), cases);
  }

  onBegin(config: Pick<FullConfig, 'configFile'>, suite: { allTests(): CaseResult[] }): void {
    if (config.configFile) this.root = path.dirname(config.configFile);
    this.tests = suite.allTests();
  }

  async onEnd(result: FullResult): Promise<{ status: FullResult['status'] }> {
    try {
      const discovery = process.env.XNU_BROWSER_DISCOVERY === '1';
      if (!discovery) this.diagnostics(result);
      if (!discovery && !this.tests.length) {
        process.stderr.write(
          'No browser tests ran for this slice; check the test-list, shard assignment, and XNU_CI_JOB.\n',
        );
        return { status: 'failed' };
      }
      const publish = result.status === 'passed'
        && (discovery || process.env.XNU_BROWSER_EVIDENCE === '1');
      if (!publish && (process.env.XNU_BROWSER_EVIDENCE === '1' || process.env.XNU_BROWSER_JUNIT === '1')) {
        BrowserReporter.writeResults(this.root, process.env, this.tests, this.options.suite);
      }
      if (publish) {
        BrowserReporter.publish(this.root, process.env, this.tests);
      }
      return { status: result.status };
    } catch {
      // Playwright swallows thrown reporter errors. Never forward arbitrary errors to CI.
      process.stderr.write('Browser diagnostics or evidence rejected. Check the run metadata and receipt files.\n');
      return { status: 'failed' };
    }
  }
}
