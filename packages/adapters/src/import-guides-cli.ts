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

/** Curated insights keyed by slug (guide v4), merged into the change set before the import. */
export const peptideInsightsSeedFile = path.resolve(
  fileURLToPath(new URL('../../../seed/peptide-guide-insights.json', import.meta.url)),
);

/** Sold vial masses keyed by slug. Milligrams only, merged into each guide before the import. */
export const peptideVialSeedFile = path.resolve(
  fileURLToPath(new URL('../../../seed/offered-vial-mg.json', import.meta.url)),
);

/**
 * `bun run seed:guides` (XNU-135), a part of `bun run seed`. Loads seed/peptide-guide.json before
 * the API starts: the API never imports it (035/T-035). A missing deny-list or a guarded name
 * stops before any write.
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

  async run(
    env: ImportCliEnv,
    file: string | undefined,
    insightsFile: string | undefined = undefined,
    vialFile: string | undefined = undefined,
  ): Promise<{ code: number; out: string }> {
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
    const seed = ImportGuidesCli.#parse(readFileSync(file, 'utf8'));
    if (!seed) {
      return { code: 2, out: 'import:guides: the seed file is not a guide change set.\n' };
    }
    const insights = insightsFile && existsSync(insightsFile)
      ? ImportGuidesCli.#insights(readFileSync(insightsFile, 'utf8')) : {};
    if (!insights) {
      return { code: 2, out: 'import:guides: the insights file is not an object by slug.\n' };
    }
    const vials = vialFile && existsSync(vialFile)
      ? ImportGuidesCli.#vials(readFileSync(vialFile, 'utf8')) : {};
    if (!vials) {
      return { code: 2, out: 'import:guides: the vial file is not masses by slug.\n' };
    }
    const parsed: GuideChangeSet = {
      guides: seed.guides.map((guide) => {
        const extra = insights[guide.slug];
        const masses = vials[guide.slug];
        const withMasses = masses
          ? { ...guide, scalars: { ...guide.scalars, offeredVialMg: masses } }
          : guide;
        return extra ? { ...withMasses, insights: extra } : withMasses;
      }),
    };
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
      const counts = `${JSON.stringify({
        applied: result.applied, kept: result.kept, refused: result.refused,
      })}\n`;
      const refusals = result.refusals
        .map((refusal) => `refused ${refusal.slug}: ${refusal.reason}\n`)
        .join('');
      return { code: 0, out: `${counts}${refusals}` };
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
      // Expected: the command refuses this row and says so.
      return null;
    }
  }

  static #vials(raw: string): Record<string, string> | null {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return null;
      }
      const entries = Object.entries(value);
      const kept = entries.flatMap(([slug, item]) => (
        slug !== '' && typeof item === 'string' && /^[\d.]+(?:, [\d.]+)*$/u.test(item)
          ? [[slug, item] as const]
          : []
      ));
      if (kept.length !== entries.length) {
        return null;
      }
      return Object.fromEntries(kept);
    } catch {
      // Expected: the command refuses this row and says so.
      return null;
    }
  }

  static #insights(raw: string): Record<string, Record<string, unknown>> | null {
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        return null;
      }
      return value as Record<string, Record<string, unknown>>;
    } catch {
      // Expected: the command refuses this row and says so.
      return null;
    }
  }

  /** Script entry. A missing database stops before any connection. */
  static async start(argv: readonly string[], env: ImportCliEnv): Promise<number> {
    const { createSequelize } = await import('./migrate');
    const file = argv[2] ?? peptideGuideSeedFile;
    const result = await new ImportGuidesCli(createSequelize)
      .run(env, file, argv[3] ?? peptideInsightsSeedFile, argv[4] ?? peptideVialSeedFile);
    process.stderr.write(result.out);
    return result.code;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await ImportGuidesCli.start(process.argv, process.env);
}
