import { spawnSync } from 'node:child_process';
import { constants, homedir } from 'node:os';
import path from 'node:path';
import CoverageCli from '../../test-coverage/src/cli.ts';
import CoverageParts from './coverage-parts.ts';
import SeedTests from './seed-tests.ts';
import Selection from './selection.ts';
import Timings from './timings.ts';

const coverageArgs = ['--timeout=120000', '--coverage', '--coverage-reporter=lcov'];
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
    const junit = this.env.XNU_BUN_JUNIT;
    const report = junit ? ['--reporter=junit', `--reporter-outfile=${junit}`] : [];
    const child = spawnSync(process.execPath, ['test', '--isolate', '--parallel=4', ...report, ...args], {
      cwd: this.root, stdio: this.stdio,
    });
    if (child.error) throw child.error;
    return child.signal ? 128 + constants.signals[child.signal] : child.status ?? 1;
  }

  private coverage(): number {
    const status = this.run([...coverageArgs, ...SeedTests.bunArguments()]);
    if (status === 0) this.log(CoverageCli.execute(this.root));
    return status;
  }

  private log(message: string): void {
    if (this.stdio === 'inherit') process.stdout.write(message);
  }

  private prepare(): number {
    if (this.env.XNU_CI !== 'true' || this.env.XNU_CI_JOB !== 'coverage-order') {
      throw new Error('Only coverage-order prepares timings.');
    }
    const parts = new CoverageParts(this.root, this.env);
    const timings = new Timings(this.selection.verified());
    const history = Timings.restore(this.cache, this.root);
    const selected = (history ? this.selection.files('ci') : [])
      .filter((file) => !SeedTests.unit(file));
    const hints = timings.priority(history?.report, selected, history?.inventory);
    parts.saveOrder(hints);
    this.log(hints
      ? `Bun coverage prioritizing ${selected.length} files within worker chunks.\n`
      : 'Bun coverage using normal full discovery and order.\n');
    return 0;
  }

  private ci(): number {
    const parts = new CoverageParts(this.root, this.env);
    const inventory = this.selection.verified();
    const timings = new Timings(inventory);
    if (this.env.XNU_CI_JOB === 'checks') {
      const report = parts.combine(inventory);
      this.log(CoverageCli.execute(this.root));
      const revision = this.env.XNU_CI_SHA;
      if (this.env.XNU_CI_BRANCH === 'dev' && revision
        && !timings.publish(this.cache, this.root, report, revision)) {
        this.log('Bun timings unavailable for the next run.\n');
      }
      return 0;
    }

    // 026/FR-011: a shard ends at its first failure.
    return parts.run(inventory, (args) => this.run([
      ...coverageArgs, '--bail=1', ...args, ...inventory.map((file) => `./${file}`),
    ]));
  }

  execute(mode: string): number {
    if (mode === 'order') return this.prepare();
    if (mode === 'local') {
      const selected = this.selection.files();
      this.log(selected.length ? `Affected Bun files: ${selected.length}\n` : 'Full Bun discovery.\n');
      return this.run(['--timeout=120000', ...selected.map((file) => `./${file}`)]);
    }
    if (mode !== 'coverage') throw new Error('Expected local, order or coverage.');
    return this.env.XNU_CI === 'true' && this.env.XNU_CI_JOB ? this.ci() : this.coverage();
  }
}

if (import.meta.main) {
  process.exitCode = new TestCommand(process.cwd(), process.env).execute(process.argv[2] ?? '');
}
