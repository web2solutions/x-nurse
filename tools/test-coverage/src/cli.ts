import path from 'node:path';
import CoveragePolicy from './coverage-policy.ts';

/** Bun-only entry for the exhaustive 010/AC-004.1 line gate. */
export default class CoverageCli {
  static execute(root: string, report = path.join(root, 'coverage/lcov.info')): string {
    const result = new CoveragePolicy(root).check(report);
    return `Global line coverage: ${result.covered}/${result.total} (${(result.ratio * 100).toFixed(2)}%); `
      + `${result.executable.length} executable files, ${result.typeOnly.length} type-only files.\n`;
  }
}

if (import.meta.main) {
  try {
    process.stdout.write(CoverageCli.execute(process.cwd(), process.argv[2]));
  } catch (error) {
    process.stderr.write(`coverage: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
