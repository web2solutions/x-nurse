import { execFileSync } from 'node:child_process';
import cwdGitEnv from './git-env.ts';
import SeedTests from './seed-tests.ts';
import Selection from './selection.ts';

const LEGAL = 'e2e/legal-acceptance.spec.ts';
const PROOF_CAPTURE = 'e2e/clinic-proof-capture.spec.ts';
const MAIN = /^e2e\/[\w.-]+\.spec\.ts$/u;
const ISOLATED = {
  'e2e-site-cache': /^e2e\/site-cache\/[\w.-]+\.spec\.ts$/u,
  'e2e-guide-seed': /^e2e\/guide-seed\/[\w.-]+\.spec\.ts$/u,
  'e2e-empty-catalog': /^e2e\/empty-catalog\/[\w.-]+\.spec\.ts$/u,
  'e2e-catalog-ac': /^e2e\/catalog-ac\/[\w.-]+\.spec\.ts$/u,
  'e2e-development': /^e2e\/development\/[\w.-]+\.spec\.ts$/u,
} as const;

/** 027/FR-002–006. Discover prints one test atom per line and never runs tests. */
export default class SmarterDiscover {
  constructor(private readonly root: string) {}

  list(suite: string): string[] {
    if (suite === 'bun-coverage') return new Selection(this.root).verified().sort();
    const files = this.gitFiles();
    if (suite === 'e2e-main') {
      return files
        .filter((file) => MAIN.test(file) && file !== LEGAL && file !== PROOF_CAPTURE)
        .sort();
    }
    if (suite === 'e2e-legal') return files.filter((file) => file === LEGAL);
    const pattern = ISOLATED[suite as keyof typeof ISOLATED];
    if (!pattern) throw new Error(`Unknown Smarter Testing suite: ${suite}`);
    return files.filter((file) => pattern.test(file)).sort();
  }

  private gitFiles(): string[] {
    return execFileSync('git', ['ls-files', '-z', '--', 'e2e'], {
      cwd: this.root,
      encoding: 'utf8',
      env: cwdGitEnv(),
    }).split('\0').filter((file) => file && !SeedTests.browser(file));
  }
}

if (import.meta.main) {
  const suite = process.argv[2] ?? '';
  const files = new SmarterDiscover(process.cwd()).list(suite);
  if (!files.length) {
    process.stderr.write(`No test atoms for suite ${suite}.\n`);
    process.exit(1);
  }
  process.stdout.write(`${files.join('\n')}\n`);
}
