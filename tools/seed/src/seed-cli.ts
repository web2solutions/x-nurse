import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ImportFoodsFromFile, type SnapshotFilePort } from '@x-nurse/application';
import { PostgresCatalogSnapshotStore, PostgresFoodImportStore } from '@x-nurse/adapters';
import CompoundSnapshot from './compound-snapshot.ts';
import PeptideCards from './peptide-cards.ts';
import UsageDemo from './usage-demo.ts';

export type SeedCliEnv = Record<string, string | undefined>;

type Database = ConstructorParameters<typeof PostgresCatalogSnapshotStore>[0];

const disk: SnapshotFilePort = { read: (path) => readFile(path, 'utf8') };

const compoundsDefault = new URL('../data/compounds.json', import.meta.url);
const foodsDefault = new URL('../data/foods.json', import.meta.url);

/**
 * `pnpm seed` (006/FR-021, FR-022). Both files are read before any write. The running
 * command never opens a network connection: the compound snapshot and the food snapshot
 * are files. A missing or unreadable file stops the run. The food stage still makes no
 * call to an outside source.
 */
export default class SeedCli {
  readonly #open: (url: string) => Database;

  readonly #close: (database: Database) => Promise<void>;

  constructor(
    open: (url: string) => Database,
    close: (database: Database) => Promise<void> = (database) => database.close(),
  ) {
    this.#open = open;
    this.#close = close;
  }

  async run(
    env: SeedCliEnv,
    compoundsFile: string | URL = compoundsDefault,
    foodsFile: string | URL = foodsDefault,
  ): Promise<{ code: number; out: string }> {
    const databaseUrl = env.DATABASE_URL;
    if (!databaseUrl) {
      return { code: 2, out: 'seed: DATABASE_URL is required.\n' };
    }
    const compoundsPath = SeedCli.#path(compoundsFile);
    const foodsPath = SeedCli.#path(foodsFile);
    let compoundText: string;
    let foodText: string;
    try {
      [compoundText, foodText] = await Promise.all([
        readFile(compoundsPath, 'utf8'),
        readFile(foodsPath, 'utf8'),
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unreadable';
      return { code: 2, out: `seed: ${message}; nothing written.\n` };
    }
    let compoundPayload: unknown;
    let foodPayload: unknown;
    try {
      compoundPayload = JSON.parse(compoundText);
      foodPayload = JSON.parse(foodText);
    } catch {
      return { code: 2, out: 'seed: a snapshot file is not valid JSON; nothing written.\n' };
    }
    if (!Array.isArray(compoundPayload) || !Array.isArray(foodPayload)) {
      return { code: 2, out: 'seed: a snapshot file is not a list; nothing written.\n' };
    }
    const loaded = CompoundSnapshot.load(compoundPayload);
    const sequelize = this.#open(databaseUrl);
    const ownerUrl = env.MIGRATION_DATABASE_URL;
    const owner = ownerUrl ? this.#open(ownerUrl) : null;
    // Reference peptides belong to the committed catalog. A partial file (the e2e
    // fixture) must not publish bpc-157, tb-500, and ipamorelin into a shared database.
    const referencePeptides = compoundsPath === fileURLToPath(compoundsDefault)
      ? PeptideCards.drafts()
      : [];
    try {
      const catalog = await new PostgresCatalogSnapshotStore(sequelize)
        .apply([...referencePeptides, ...loaded.ready], new Date());
      const foods = new ImportFoodsFromFile(disk, new PostgresFoodImportStore(sequelize));
      const food = await foods.run(foodsPath);
      const demo = await new UsageDemo().apply(sequelize, owner, env);
      const summary = {
        compounds: {
          created: catalog.created.length,
          updated: catalog.updated.length,
          unchanged: catalog.unchanged.length,
          skipped: catalog.skipped.length,
          rejected: loaded.rejected.length,
        },
        foods: {
          upserts: food.upserts,
          negativeGaps: food.report.negativeGaps.length,
          calorieMismatches: food.report.calorieMismatches.length,
          unknownCategories: food.report.unknownCategories.length,
          collapsedTwins: food.report.collapsedTwins.length,
          nameConflicts: food.report.nameConflicts.length,
        },
        demo,
      };
      return { code: 0, out: `${JSON.stringify(summary)}\n` };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown failure';
      return {
        code: 2,
        out: `seed: ${message}. If the compound stage committed, run the seed again; it is idempotent.\n`,
      };
    } finally {
      if (owner && owner !== sequelize) {
        await this.#close(owner);
      }
      await this.#close(sequelize);
    }
  }

  static #path(file: string | URL): string {
    return file instanceof URL ? fileURLToPath(file) : file;
  }
}

export async function runSeedCommand(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  write: (text: string) => void = (text) => {
    process.stderr.write(text);
  },
): Promise<number> {
  const { createSequelize } = await import('@x-nurse/adapters');
  const compounds = argv[2];
  const foods = argv[3];
  const result = await new SeedCli(createSequelize).run(
    env,
    compounds
      ? pathToFileURL(compounds.startsWith('/') ? compounds : `${process.cwd()}/${compounds}`)
      : undefined,
    foods
      ? pathToFileURL(foods.startsWith('/') ? foods : `${process.cwd()}/${foods}`)
      : undefined,
  );
  write(result.out);
  return result.code;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await runSeedCommand(process.argv, process.env);
}
