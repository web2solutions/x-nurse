import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import cwdGitEnv from '../../affected/src/git-env.ts';
import SeedTests from '../../affected/src/seed-tests.ts';

const LEGAL = 'e2e/legal-acceptance.spec.ts';
const PROOF_CAPTURE = 'e2e/clinic-proof-capture.spec.ts';
const MAIN = /^e2e\/[\w.-]+\.spec\.ts$/u;
const ISOLATED: Record<string, RegExp> = {
  'e2e-site-cache': /^e2e\/site-cache\/[\w.-]+\.spec\.ts$/u,
  'e2e-guide-seed': /^e2e\/guide-seed\/[\w.-]+\.spec\.ts$/u,
  'e2e-empty-catalog': /^e2e\/empty-catalog\/[\w.-]+\.spec\.ts$/u,
  'e2e-catalog-ac': /^e2e\/catalog-ac\/[\w.-]+\.spec\.ts$/u,
  'e2e-development': /^e2e\/development\/[\w.-]+\.spec\.ts$/u,
};

const COMMANDS: Record<string, string[]> = {
  'e2e-main': ['e2e', '--project=chromium'],
  'e2e-site-cache': ['e2e:site-cache', '--'],
  'e2e-guide-seed': ['e2e:guide-seed', '--'],
  'e2e-empty-catalog': ['e2e:empty-catalog', '--'],
  'e2e-catalog-ac': ['e2e:catalog-ac', '--'],
  'e2e-development': ['e2e', '--config', 'playwright.development.config.ts'],
  'e2e-legal': ['e2e', '--project=legal', '--no-deps'],
};

const TEST_DIR: Record<string, string> = {
  'e2e-main': 'e2e',
  'e2e-site-cache': 'e2e/site-cache',
  'e2e-guide-seed': 'e2e/guide-seed',
  'e2e-empty-catalog': 'e2e/empty-catalog',
  'e2e-catalog-ac': 'e2e/catalog-ac',
  'e2e-development': 'e2e/development',
  'e2e-legal': 'e2e',
};

/** 027/FR-004–006. Run the assigned browser atoms through the existing wrappers. */
export default class SmarterBrowser {
  constructor(
    private readonly root: string,
    private readonly env: NodeJS.ProcessEnv = process.env,
  ) {}

  execute(suite: string, junitDirectory: string, atoms: string[]): number {
    const command = COMMANDS[suite];
    const testDir = TEST_DIR[suite];
    if (!command || !testDir) throw new Error(`Unknown browser suite: ${suite}`);
    if (!junitDirectory || junitDirectory.includes('<<')) {
      throw new Error('Expected JUnit directory.');
    }
    const assigned = this.assigned(suite, atoms);
    const list = assigned.map((atom) => SmarterBrowser.relative(testDir, atom));
    // Playwright clears its default output folder `test-results` at start, so the slice
    // list cannot live there.
    const file = path.join(tmpdir(), `xnu-${suite}-slice.txt`);
    writeFileSync(file, `${list.join('\n')}\n`);
    const child = spawnSync('bun', ['run', ...SmarterBrowser.playwrightArgs(suite), `--test-list=${file}`, '--max-failures=1'], {
      cwd: this.root,
      stdio: 'inherit',
      env: {
        ...this.env,
        XNU_BROWSER_JUNIT: '1',
        XNU_BROWSER_LANE: suite,
        XNU_BROWSER_JUNIT_DIR: junitDirectory,
      },
    });
    if (child.error) throw child.error;
    return child.status ?? 1;
  }

  /**
   * Playwright configs keep their retry counts. The runner does not pass `--retries`, and a test
   * counts as a failure for `--max-failures` only after its last retry (026/FR-011).
   */
  static playwrightArgs(suite: string): string[] {
    const command = COMMANDS[suite];
    if (!command) throw new Error(`Unknown browser suite: ${suite}`);
    return [...command];
  }

  /**
   * 027 review: a failed-only rerun would write an incomplete lane receipt.
   * Restore the first assigned slice and run it in full.
   */
  assigned(suite: string, atoms: string[]): string[] {
    if (this.env.CIRCLECI !== 'true') {
      if (!atoms.length) throw new Error(`Empty browser slice for ${suite}.`);
      return atoms;
    }
    const file = this.sliceFile(suite);
    const saved = existsSync(file)
      ? readFileSync(file, 'utf8').trim().split(/\n/u).filter(Boolean)
      : [];
    if (existsSync(file) && !saved.length) {
      throw new Error(`Empty saved browser slice for ${suite}.`);
    }
    // A restored slice is the first assignment. A rerun may resplit failed files
    // onto another node; keep the saved slice so the lane receipt stays complete.
    if (saved.length) return saved;
    // 027/AC-010.3: a restore that missed this suite file must not write a partial list.
    if (this.env.XNU_E2E_SLICES_RESTORED === '1') {
      throw new Error(`Missing saved browser slice for ${suite}.`);
    }
    // A CircleCI rerun keeps the workspace id and changes the workflow id.
    if (this.rerun()) {
      throw new Error(`Missing saved browser slice for ${suite}.`);
    }
    if (!atoms.length) throw new Error(`Empty browser slice for ${suite}.`);
    this.requireFresh(suite, atoms);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${atoms.join('\n')}\n`);
    return atoms;
  }

  private rerun(): boolean {
    const {
      CIRCLE_WORKFLOW_ID: workflow,
      CIRCLE_WORKFLOW_WORKSPACE_ID: workspace,
    } = this.env;
    return Boolean(workflow && workspace && workflow !== workspace);
  }

  private requireFresh(suite: string, atoms: string[]): void {
    if (!this.env.CIRCLE_WORKFLOW_ID) return;
    const total = this.env.CIRCLE_NODE_TOTAL ?? '1';
    // e2e-main parallelism 4 already assigns a subset on the first run.
    if (total !== '1') return;
    const normalize = (file: string) => file.replace(/^\.\//u, '');
    const inventory = this.inventory(suite).map(normalize).sort();
    const incoming = [...new Set(atoms.map(normalize))].sort();
    if (inventory.length !== incoming.length
      || inventory.some((file, index) => file !== incoming[index])) {
      throw new Error(`Partial browser slice for ${suite}.`);
    }
  }

  private inventory(suite: string): string[] {
    const files = execFileSync('git', ['ls-files', '-z', '--', 'e2e'], {
      cwd: this.root,
      encoding: 'utf8',
      env: cwdGitEnv(),
      // 026/FR-014: the discovery leaves the seed tests out, so a complete slice has none.
    }).split('\0').filter((file) => file && !SeedTests.browser(file));
    if (suite === 'e2e-main') {
      return files
        .filter((file) => MAIN.test(file) && file !== LEGAL && file !== PROOF_CAPTURE)
        .sort();
    }
    if (suite === 'e2e-legal') return files.filter((file) => file === LEGAL);
    const pattern = ISOLATED[suite];
    if (!pattern) throw new Error(`Unknown browser suite: ${suite}`);
    return files.filter((file) => pattern.test(file)).sort();
  }

  private sliceFile(suite: string): string {
    const node = this.env.CIRCLE_NODE_INDEX ?? '0';
    if (!/^[\w-]+$/u.test(suite) || !/^\d+$/u.test(node)) {
      throw new Error(`Invalid browser slice identity for ${suite}.`);
    }
    return path.join(this.root, 'tools/e2e/.e2e-slices', `${suite}-${node}.txt`);
  }

  private static relative(testDir: string, atom: string): string {
    const normalized = atom.replace(/^\.\//u, '');
    if (!normalized.startsWith(`${testDir}/`) || normalized.includes('..')) {
      throw new Error(`Browser atom is outside ${testDir}: ${atom}`);
    }
    return normalized.slice(testDir.length + 1);
  }
}

if (import.meta.main) {
  const suite = process.argv[2] ?? '';
  const junitDirectory = process.argv[3] ?? '';
  process.exitCode = new SmarterBrowser(process.cwd(), process.env)
    .execute(suite, junitDirectory, process.argv.slice(4));
}
