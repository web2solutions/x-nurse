import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { SourceInventory } from './source-inventory.ts';
import LcovReport from './lcov-report.ts';

export type CoverageResult = {
  covered: number;
  total: number;
  ratio: number;
  executable: string[];
  typeOnly: string[];
};

/** Fail-closed global 99% line gate with an independent source inventory. */
export default class CoveragePolicy {
  private readonly inventory: SourceInventory;

  private readonly reader: LcovReport;

  constructor(root: string) {
    this.inventory = new SourceInventory(path.resolve(root));
    this.reader = new LcovReport(path.resolve(root));
  }

  check(reportFile: string): CoverageResult {
    const manifest = this.inventory.collect();
    if (!existsSync(reportFile)) throw new Error(`Coverage report missing: ${reportFile}`);
    if (statSync(reportFile).mtimeMs < manifest.newest) {
      throw new Error('Coverage report is stale relative to production source.');
    }
    const records = this.reader.read(reportFile);
    const missing = manifest.executable.filter((file) => !records.has(file));
    if (missing.length) throw new Error(`Coverage report omits executable source: ${missing.join(', ')}`);
    let covered = 0;
    let total = 0;
    manifest.executable.forEach((file) => {
      const hits = records.get(file);
      if (!hits || hits.size === 0) throw new Error(`Coverage report has no lines for ${file}`);
      total += hits.size;
      covered += [...hits.values()].filter((count) => count > 0).length;
    });
    if (total === 0 || covered * 100 < total * 99) {
      throw new Error(`Global line coverage below 99%: ${covered}/${total}.`);
    }
    return {
      covered,
      total,
      ratio: covered / total,
      executable: manifest.executable,
      typeOnly: manifest.typeOnly,
    };
  }
}
