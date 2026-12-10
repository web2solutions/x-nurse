import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GuideCategoryVocabulary, GuideImporter, type GuideChangeSet } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { loadGuard, type ImportCliEnv } from './import-programs-cli';
import PostgresGuideStore from './postgres-guide-store';
import SystemClock from './system-clock';
import UuidSource from './uuid-source';

/** The guide change set at the repository root (`seed/peptide-guide.json`). */
export const peptideGuideSeedFile = path.resolve(
  fileURLToPath(new URL('../../../seed/peptide-guide.json', import.meta.url)),
);

/**
 * `pnpm seed` (XNU-135). Loads seed/peptide-guide.json before the public catalog is served.
 * A missing deny-list or a guarded name stops before any write. GUIDE_SEED=off skips this
 * for the isolated e2e databases.
 */
export default class ImportGuidesCli {
  readonly #open: (url: string) => Sequelize;

  readonly #close: (sequelize: Sequelize) => Promise<void>;

  constructor(
    open: (url: string) => Sequelize,
    close: (sequelize: Sequelize) => Promise<void> = (sequelize) => sequelize.close(),
  ) {
    this.#open = open;
    this.#close = close;
  }

  async run(env: ImportCliEnv, file: string | undefined): Promise<{ code: number; out: string }> {
    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) {
      return { code: 2, out: 'import:guides: DATABASE_URL is required.\n' };
    }
    const guard = loadGuard(env, os.homedir());
    if (!guard) {
      return { code: 2, out: 'import:guides: no blocked-name list (constitution IX).\n' };
    }
    if (!file || !existsSync(file)) {
      return { code: 2, out: 'import:guides: the guide seed file is missing.\n' };
    }
    const parsed = ImportGuidesCli.#parse(readFileSync(file, 'utf8'));
    if (!parsed) {
      return { code: 2, out: 'import:guides: the seed file is not a guide change set.\n' };
    }
    const sequelize = this.#open(databaseUrl);
    try {
      const result = await new GuideImporter(
        new PostgresGuideStore(sequelize),
        guard,
        new SystemClock(),
        new UuidSource(),
        new GuideCategoryVocabulary(),
      ).execute(parsed);
      if (result.status === 'denied') {
        return { code: 2, out: `import:guides: blocked name at ${result.field}; nothing written.\n` };
      }
      return {
        code: 0,
        out: `${JSON.stringify({
          applied: result.applied, kept: result.kept, refused: result.refused,
        })}\n`,
      };
    } finally {
      await this.#close(sequelize);
    }
  }

  static #parse(raw: string): GuideChangeSet | null {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || !('guides' in value) || !Array.isArray(value.guides)) {
        return null;
      }
      return value as GuideChangeSet;
    } catch {
      return null;
    }
  }

  /** Script entry. A missing database stops before any connection. */
  static async start(argv: readonly string[], env: ImportCliEnv): Promise<number> {
    const { createSequelize } = await import('./migrate');
    const file = argv[2] ?? peptideGuideSeedFile;
    const result = await new ImportGuidesCli(createSequelize).run(env, file);
    process.stderr.write(result.out);
    return result.code;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await ImportGuidesCli.start(process.argv, process.env);
}
