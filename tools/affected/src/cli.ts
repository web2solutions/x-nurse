import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { constants, homedir, tmpdir } from 'node:os';
import path from 'node:path';
import CoverageCli from '../../test-coverage/src/cli.ts';
import Selection from './selection.ts';
import Timings from './timings.ts';

const CACHE = path.join(homedir(), '.cache/xnu-bun-timings-v1/last.json');

export default class TestCommand {
  private readonly selection: Selection;

  constructor(
    private readonly root: string,
    private readonly env: NodeJS.ProcessEnv,
    private readonly stdio: 'inherit' | 'ignore' = 'inherit',
    private readonly cache = CACHE,
  ) {
    this.selection = new Selection(root);
  }

  private run(args: string[]): number {
    const child = spawnSync(process.execPath, ['test', '--isolate', '--parallel=4', ...args], {
      cwd: this.root, stdio: this.stdio,
    });
    if (child.error) throw child.error;
    return child.signal ? 128 + constants.signals[child.signal] : child.status ?? 1;
  }

  private coverage(args: string[]): number {
    const status = this.run(['--timeout=120000', '--coverage', '--coverage-reporter=lcov', ...args]);
    if (status === 0) this.log(CoverageCli.execute(this.root));
    return status;
  }

  private log(message: string): void {
    if (this.stdio === 'inherit') process.stdout.write(message);
  }

  private ci(): number {
    const revision = this.env.CIRCLE_BRANCH === 'dev' && this.env.CIRCLE_SHA1;
    let directory: string | undefined;
    let timings: Timings;
    let measured: string;
    try {
      timings = new Timings(this.selection.inventory());
      const history = revision ? undefined : Timings.restore(this.cache, this.root);
      const selected = history ? this.selection.files() : [];
      const hints = timings.priority(history, selected);
      directory = mkdtempSync(path.join(tmpdir(), 'xnu-coverage-'));
      measured = path.join(directory, 'run.json');
      if (hints) {
        writeFileSync(measured, JSON.stringify(hints), { flag: 'wx', mode: 0o600 });
        this.log(`Bun coverage prioritizing ${selected.length} files within worker chunks.\n`);
      } else {
        this.log('Bun coverage using normal full discovery and order.\n');
        if (!revision) measured = '';
      }
    } catch {
      if (directory) rmSync(directory, { force: true, recursive: true });
      this.log('Bun timings unavailable, using normal full discovery and order.\n');
      return this.coverage([]);
    }

    // Never catch or retry the suite. Only dev publishes measurements after a complete gate.
    try {
      const status = this.coverage([
        ...(measured ? [`--timings=${measured}`] : []),
        ...(revision ? ['--update-timings'] : []),
      ]);
      if (status === 0 && revision && !timings.publish(this.cache, this.root, measured, revision)) {
        this.log('Bun timings unavailable for the next run.\n');
      }
      return status;
    } finally {
      rmSync(directory, { force: true, recursive: true });
    }
  }

  execute(mode: string): number {
    if (mode === 'local') {
      const selected = this.selection.files();
      this.log(selected.length ? `Affected Bun files: ${selected.length}\n` : 'Full Bun discovery.\n');
      return this.run(['--timeout=120000', ...selected.map((file) => `./${file}`)]);
    }
    if (mode !== 'coverage') throw new Error('Expected local or coverage.');
    return this.env.CIRCLECI === 'true' ? this.ci() : this.coverage([]);
  }
}

if (import.meta.main) {
  process.exitCode = new TestCommand(process.cwd(), process.env).execute(process.argv[2] ?? '');
}
