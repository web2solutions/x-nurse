import path from 'node:path';
import type { ReporterDescription } from '@playwright/test';
import type {
  FullConfig, FullResult, Reporter,
} from '@playwright/test/reporter';
import BrowserGate from './browser-gate.ts';

type Environment = Record<string, string | undefined>;
type CaseResult = {
  id: string;
  location: { file: string };
  results: { status: string; duration: number }[];
};

/** Emit only case identifiers and timing data. Never forward traces or response bodies. */
export default class BrowserReporter implements Reporter {
  private tests: CaseResult[] = [];

  private root = process.cwd();

  static reporters(outputFolder: string): ReporterDescription[] | 'list' {
    if (!process.env.CI) return 'list';
    const reporters: ReporterDescription[] = [['github'], ['html', { open: 'never', outputFolder }]];
    if (process.env.XNU_BROWSER_EVIDENCE === '1') reporters.push(['./tools/e2e/src/browser-reporter.ts']);
    return reporters;
  }

  static lane(env: Environment): string {
    if (env.CIRCLE_JOB === 'e2e') return 'legal';
    if (env.CIRCLE_JOB === 'e2e-isolated' && env.E2E_SUITE) return env.E2E_SUITE;
    if (env.CIRCLE_JOB === 'e2e-main' && env.CIRCLE_NODE_TOTAL === '4'
      && /^[0-3]$/u.test(env.CIRCLE_NODE_INDEX ?? '')) return `main-${env.CIRCLE_NODE_INDEX}`;
    throw new Error('Expected four Chromium workers or a known browser job.');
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
    if (result.status !== 'passed') return { status: result.status };
    try {
      BrowserReporter.publish(this.root, process.env, this.tests);
      return { status: 'passed' };
    } catch (error) {
      // Playwright swallows thrown reporter errors. Return a failing run status explicitly.
      process.stderr.write(`Browser evidence rejected: ${String(error)}\n`);
      return { status: 'failed' };
    }
  }
}
