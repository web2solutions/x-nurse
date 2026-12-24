import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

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

/** 026/FR-004–006. Run the assigned browser atoms through the existing wrappers. */
export default class SmarterBrowser {
  constructor(private readonly root: string) {}

  execute(suite: string, junitDirectory: string, atoms: string[]): number {
    const command = COMMANDS[suite];
    const testDir = TEST_DIR[suite];
    if (!command || !testDir) throw new Error(`Unknown browser suite: ${suite}`);
    if (!junitDirectory || junitDirectory.includes('<<')) {
      throw new Error('Expected JUnit directory.');
    }
    if (!atoms.length) throw new Error(`Empty browser slice for ${suite}.`);
    const list = atoms.map((atom) => SmarterBrowser.relative(testDir, atom));
    // Playwright clears its default output folder `test-results` at start, so the slice
    // list cannot live there.
    const file = path.join(tmpdir(), `xnu-${suite}-slice.txt`);
    writeFileSync(file, `${list.join('\n')}\n`);
    const child = spawnSync('bun', ['run', ...command, '--retries=1', `--test-list=${file}`], {
      cwd: this.root,
      stdio: 'inherit',
      env: {
        ...process.env,
        XNU_BROWSER_JUNIT: '1',
        XNU_BROWSER_LANE: suite,
        XNU_BROWSER_JUNIT_DIR: junitDirectory,
      },
    });
    if (child.error) throw child.error;
    return child.status ?? 1;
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
  process.exitCode = new SmarterBrowser(process.cwd())
    .execute(suite, junitDirectory, process.argv.slice(4));
}
