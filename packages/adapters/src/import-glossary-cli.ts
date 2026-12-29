import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GlossaryImporter, type GlossarySeed } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { loadGuard, type ImportCliEnv } from './import-programs-cli';
import PostgresGlossaryImportStore from './postgres-glossary-import-store';
import SystemClock from './system-clock';
import UuidSource from './uuid-source';

/** The glossary seed at the repository root (`seed/glossary-import.json`). */
export const glossarySeedFile = path.resolve(
  fileURLToPath(new URL('../../../seed/glossary-import.json', import.meta.url)),
);

/**
 * `bun run import:glossary` (XNU-154): imports the in-house glossary as drafts with
 * origin 'import'. A missing deny-list, a blocked name, or an invalid file stops before any
 * write. Terms are matched by slug, so a second run creates no duplicate.
 */
export default class ImportGlossaryCli {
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
      return { code: 2, out: 'import:glossary: DATABASE_URL is required.\n' };
    }
    const guard = loadGuard(env, os.homedir());
    if (!guard) {
      return { code: 2, out: 'import:glossary: no blocked-name list (constitution IX).\n' };
    }
    if (!file || !existsSync(file)) {
      return { code: 2, out: 'import:glossary: the glossary seed file is missing.\n' };
    }
    const seed = ImportGlossaryCli.#parse(readFileSync(file, 'utf8'));
    if (!seed || seed.terms.length === 0) {
      return { code: 2, out: 'import:glossary: the seed file is not a glossary seed.\n' };
    }
    const sequelize = this.#open(databaseUrl);
    try {
      const result = await new GlossaryImporter({
        store: new PostgresGlossaryImportStore(sequelize),
        guard,
        ids: new UuidSource(),
        clock: new SystemClock(),
      }).execute(seed);
      if (result.status === 'denied') {
        return { code: 2, out: `import:glossary: blocked name at ${result.field}; nothing written.\n` };
      }
      return {
        code: 0,
        out: `${JSON.stringify({ applied: result.applied, kept: result.kept })}\n`,
      };
    } finally {
      await this.#close(sequelize);
    }
  }

  static #parse(raw: string): GlossarySeed | null {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || !('terms' in value) || !Array.isArray(value.terms)) {
        return null;
      }
      const terms = value.terms.every((term: unknown) => {
        if (typeof term !== 'object' || term === null) return false;
        const candidate = term as Record<string, unknown>;
        return typeof candidate.slug === 'string'
          && typeof candidate.termPt === 'string' && candidate.termPt.trim() !== ''
          && typeof candidate.definitionPt === 'string' && candidate.definitionPt.trim() !== '';
      });
      return terms ? (value as GlossarySeed) : null;
    } catch {
      // Expected: the command refuses this row and says so.
      return null;
    }
  }

  /** Script entry. A missing database stops before any connection. */
  static async start(argv: readonly string[], env: ImportCliEnv): Promise<number> {
    const { createSequelize } = await import('./migrate');
    const result = await new ImportGlossaryCli(createSequelize)
      .run(env, argv[2] ?? glossarySeedFile);
    process.stderr.write(result.out);
    return result.code;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await ImportGlossaryCli.start(process.argv, process.env);
}
