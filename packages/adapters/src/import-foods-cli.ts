import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ImportFoodsFromFile, type SnapshotFilePort } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import PostgresFoodImportStore from './postgres-food-import-store';

export type ImportFoodsCliEnv = Record<string, string | undefined>;

/** The file port of 008/FR-018: the only input is a snapshot file on disk. */
const diskFile: SnapshotFilePort = { read: (path) => readFile(path, 'utf8') };

/**
 * Owner tool `bun run import:foods <file>` (008/T-107, FR-018): applies the food snapshot
 * as the app_operator database role. The module graph has no HTTP client aimed at the
 * outside source and no model SDK; a missing file stops before any write (008/AC-018.1).
 */
export default class ImportFoodsCli {
  readonly #open: (url: string) => Sequelize;

  readonly #close: (sequelize: Sequelize) => Promise<void>;

  constructor(
    open: (url: string) => Sequelize,
    close: (sequelize: Sequelize) => Promise<void> = (sequelize) => sequelize.close(),
  ) {
    this.#open = open;
    this.#close = close;
  }

  /** Returns the process exit code: 0 applied, 2 refused before any write. */
  async run(
    env: ImportFoodsCliEnv,
    file: string | undefined,
  ): Promise<{ code: number; out: string }> {
    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) {
      return { code: 2, out: 'import:foods: DATABASE_URL is required.\n' };
    }
    if (!file) {
      return { code: 2, out: 'import:foods: give the snapshot file path.\n' };
    }
    const sequelize = this.#open(databaseUrl);
    try {
      const importer = new ImportFoodsFromFile(diskFile, new PostgresFoodImportStore(sequelize));
      const outcome = await importer.run(file);
      const summary = {
        upserts: outcome.upserts,
        negativeGaps: outcome.report.negativeGaps.length,
        calorieMismatches: outcome.report.calorieMismatches.length,
        unknownCategories: outcome.report.unknownCategories.length,
        collapsedTwins: outcome.report.collapsedTwins.length,
        nameConflicts: outcome.report.nameConflicts.length,
      };
      return { code: 0, out: `${JSON.stringify(summary)}\n` };
    } catch (error) {
      // Expected: the command says it and ends with a code.
      const message = error instanceof Error ? error.message : 'unknown failure';
      return { code: 2, out: `import:foods: ${message}; nothing written.\n` };
    } finally {
      await this.#close(sequelize);
    }
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  const { createSequelize } = await import('./migrate');
  const result = await new ImportFoodsCli(createSequelize).run(process.env, process.argv[2]);
  process.stderr.write(result.out);
  process.exitCode = result.code;
}
