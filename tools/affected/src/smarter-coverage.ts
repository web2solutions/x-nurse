import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import CoverageCli from '../../test-coverage/src/cli.ts';
import TestCommand from './cli.ts';
import Selection from './selection.ts';

const coverageArgs = ['--timeout=120000', '--coverage', '--coverage-reporter=lcov'];

/** 027/FR-002–003. Restore the mixed-job shard identity, then run coverage with JUnit. */
export default class SmarterCoverage {
  constructor(
    private readonly root: string,
    private readonly env: NodeJS.ProcessEnv,
  ) {}

  execute(junit: string, atoms: string[]): number {
    if (!junit || junit.includes('<<')) throw new Error('Expected JUnit output path.');
    mkdirSync(path.dirname(path.resolve(this.root, junit)), { recursive: true });
    this.restoreShardIdentity();
    this.env.XNU_BUN_JUNIT = junit;
    process.env.XNU_BUN_JUNIT = junit;
    if (this.env.CIRCLECI === 'true' && this.env.CIRCLE_JOB === 'verification') {
      return new TestCommand(this.root, this.env).execute('coverage');
    }
    if (!atoms.length) throw new Error('No unit test atoms.');
    const child = spawnSync(process.execPath, [
      'test', '--isolate', '--parallel=4', ...coverageArgs,
      '--reporter=junit', `--reporter-outfile=${junit}`,
      ...atoms.map((file) => (file.startsWith('./') ? file : `./${file}`)),
    ], { cwd: this.root, stdio: 'inherit' });
    if (child.error) throw child.error;
    const status = child.status ?? 1;
    // Doctor samples a subset of atoms. The 99% gate belongs to a complete inventory only.
    if (status === 0 && this.complete(atoms)) process.stdout.write(CoverageCli.execute(this.root));
    return status;
  }

  private complete(atoms: string[]): boolean {
    const inventory = new Selection(this.root).inventory().sort();
    const selected = atoms.map((file) => file.replace(/^\.\//u, '')).sort();
    return inventory.length === selected.length
      && inventory.every((file, index) => file === selected[index]);
  }

  private restoreShardIdentity(): void {
    const index = this.env.XNU_COVERAGE_NODE_INDEX;
    const total = this.env.XNU_COVERAGE_NODE_TOTAL;
    if (!index && !total) return;
    if (!index || !total) throw new Error('Incomplete coverage shard identity.');
    this.env.CIRCLE_NODE_INDEX = index;
    this.env.CIRCLE_NODE_TOTAL = total;
    process.env.CIRCLE_NODE_INDEX = index;
    process.env.CIRCLE_NODE_TOTAL = total;
  }
}

if (import.meta.main) {
  const junit = process.argv[2] ?? '';
  const atoms = process.argv.slice(3);
  process.exitCode = new SmarterCoverage(process.cwd(), process.env).execute(junit, atoms);
}
