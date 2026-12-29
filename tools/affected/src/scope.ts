import { execFileSync } from 'node:child_process';
import cwdGitEnv from './git-env.ts';

export type Scope = { product: boolean; panel: boolean };

const everything: Scope = { product: true, panel: true };
// The branches whose result decides the way to production always run everything.
const COMPLETE = ['dev', 'main'];
/** Files that no screen of the product or of the panel reads. The unit tests still read them. */
const DOCUMENTS = /^(?:specs|docs|\.cursor|\.claude)\/|^[^/]+\.md$/u;
/** Files of the owner's server, which only the panel laboratory proves in a browser. */
const SERVER = /^infra\/server\/|^packages\/ui\/src\/components\/kit\/|^tools\/tooling\/src\/server-/u;
/** Files that both the product and the laboratory use. */
const SHARED = /^(?:package\.json|bun\.lock|\.bun-version|packages\/domain\/src\/totp\.ts)$|^(?:\.circleci|\.github|tools\/(?:toolchain|affected))\//u;

/** 026/FR-012: which browser jobs a branch needs. Any doubt answers everything. */
export default class ChangeScope {
  constructor(
    private readonly root: string,
    private readonly branch: string | undefined,
    private readonly base = 'origin/dev',
  ) {}

  static of(files: string[]): Scope {
    const read = files.filter((file) => !DOCUMENTS.test(file));
    return {
      product: read.some((file) => !SERVER.test(file)),
      panel: read.some((file) => SERVER.test(file) || SHARED.test(file)),
    };
  }

  private git(...args: string[]): string {
    return execFileSync('git', args, {
      cwd: this.root, encoding: 'utf8', env: cwdGitEnv(), stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  read(): Scope {
    if (!this.branch || COMPLETE.includes(this.branch)) return everything;
    try {
      const merge = this.git('merge-base', this.base, 'HEAD').trim();
      const files = this.git('diff', '--name-only', '--no-renames', '-z', merge, 'HEAD')
        .split('\0').filter(Boolean);
      // A branch without a change says nothing about what it needs.
      return files.length ? ChangeScope.of(files) : everything;
    } catch {
      return everything;
    }
  }
}

if (import.meta.main) {
  const { product, panel } = new ChangeScope(process.cwd(), process.env.XNU_CI_BRANCH).read();
  process.stdout.write(`product=${product}\npanel=${panel}\n`);
}
