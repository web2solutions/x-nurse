import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ImportFoodsFromFile, type SnapshotFilePort } from '@x-nurse/application';
import {
  DietCatalogImport, PostgresCatalogSnapshotStore, PostgresCollateralStore,
  PostgresProductFactStore,
  PostgresFoodDietStore, PostgresFoodImportStore,
  PostgresGlycemicIndexStore, PostgresIngredientNameStore, PostgresPharmacopoeiaStore,
  PostgresHarmControlStore, PostgresScientificNameStore, PostgresStackStore,
  PostgresSupplementNameStore,
} from '@x-nurse/adapters';
import CollateralSeed from './collateral-seed.ts';
import ProductFactSeed from './product-fact-seed.ts';
import CompoundSnapshot from './compound-snapshot.ts';
import ModulesDemo from './modules-demo.ts';
import PeptideCards from './peptide-cards.ts';
import FoodDietSeed from './food-diet-seed.ts';
import GlycemicIndexSeed from './glycemic-index-seed.ts';
import HarmControlSeed from './harm-control-seed.ts';
import IngredientNameSeed from './ingredient-name-seed.ts';
import PharmacopoeiaSeed from './pharmacopoeia-seed.ts';
import ScientificNameSeed from './scientific-name-seed.ts';
import StackFile from './stack-file.ts';
import SupplementNameSeed from './supplement-name-seed.ts';
import UsageDemo from './usage-demo.ts';

export type SeedCliEnv = Record<string, string | undefined>;

type Database = ConstructorParameters<typeof PostgresCatalogSnapshotStore>[0];

const disk: SnapshotFilePort = { read: (path) => readFile(path, 'utf8') };

const compoundsDefault = new URL('../data/compounds.json', import.meta.url);
const foodsDefault = new URL('../data/foods.json', import.meta.url);
const ketoFoodsDefault = new URL('../data/keto-foods.json', import.meta.url);
const pharmacopoeiaDefault = new URL('../data/pharmacopoeia-items.json', import.meta.url);
const scientificNamesDefault = new URL('../data/scientific-names.json', import.meta.url);
const glycemicIndicesDefault = new URL('../data/glycemic-indices.json', import.meta.url);
const ingredientNamesDefault = new URL('../data/ingredient-names.json', import.meta.url);
const foodDietsDefault = new URL('../data/food-diets.json', import.meta.url);
const supplementNamesDefault = new URL('../data/supplement-names.json', import.meta.url);
const dietsDefault = new URL('../data/diets.json', import.meta.url);
const dietRecipesDefault = new URL('../data/diet-recipes.json', import.meta.url);
const dietMenusDefault = new URL('../data/diet-menus.json', import.meta.url);
const sarmsDefault = new URL('../../../seed/sarms-supplies.json', import.meta.url);
const harmControlDefault = new URL('../../../seed/harm-control.json', import.meta.url);
const collateralsDefault = new URL('../../../seed/collaterals.json', import.meta.url);
const bodyPlacesDefault = new URL('../../../seed/body-places.json', import.meta.url);
const productClassesDefault = new URL('../../../seed/product-classes.json', import.meta.url);
const productFactsDefault = new URL('../../../seed/product-facts.json', import.meta.url);
const stacksDefault = new URL('../../../seed/stacks.json', import.meta.url);

/**
 * `bun run seed` (006/FR-021, FR-022). Both files are read before any write. The running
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
    extrasFile?: string | URL,
    stacksFile?: string | URL,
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
    const committed = compoundsPath === fileURLToPath(compoundsDefault);
    const extrasPath = SeedCli.#extra(extrasFile, committed ? sarmsDefault : null);
    const stacksPath = SeedCli.#extra(stacksFile, committed ? stacksDefault : null);
    let extrasPayload: unknown = [];
    let stacksPayload: unknown = [];
    let pharmacopoeiaPayload: unknown = [];
    let scientificPayload: unknown = [];
    let glycemicPayload: unknown = [];
    let ingredientPayload: unknown = [];
    let foodDietPayload: unknown = null;
    let supplementPayload: unknown = [];
    let harmControlPayload: unknown = [];
    let collateralPayload: unknown = null;
    let factPayload: unknown = [];
    const committedFoods = foodsPath === fileURLToPath(foodsDefault);
    try {
      if (extrasPath) {
        extrasPayload = JSON.parse(await readFile(extrasPath, 'utf8'));
      }
      if (stacksPath) {
        stacksPayload = JSON.parse(await readFile(stacksPath, 'utf8'));
      }
      if (committedFoods) {
        pharmacopoeiaPayload = JSON.parse(
          await readFile(fileURLToPath(pharmacopoeiaDefault), 'utf8'),
        );
        scientificPayload = JSON.parse(
          await readFile(fileURLToPath(scientificNamesDefault), 'utf8'),
        );
        glycemicPayload = JSON.parse(
          await readFile(fileURLToPath(glycemicIndicesDefault), 'utf8'),
        );
        ingredientPayload = JSON.parse(
          await readFile(fileURLToPath(ingredientNamesDefault), 'utf8'),
        );
        foodDietPayload = JSON.parse(await readFile(fileURLToPath(foodDietsDefault), 'utf8'));
      }
      if (committed) {
        supplementPayload = JSON.parse(
          await readFile(fileURLToPath(supplementNamesDefault), 'utf8'),
        );
        harmControlPayload = JSON.parse(
          await readFile(fileURLToPath(harmControlDefault), 'utf8'),
        );
        collateralPayload = {
          ...JSON.parse(await readFile(fileURLToPath(collateralsDefault), 'utf8')),
          places: JSON.parse(await readFile(fileURLToPath(bodyPlacesDefault), 'utf8')),
          classes: JSON.parse(await readFile(fileURLToPath(productClassesDefault), 'utf8')),
        };
        factPayload = JSON.parse(
          await readFile(fileURLToPath(productFactsDefault), 'utf8'),
        );
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unreadable';
      return { code: 2, out: `seed: ${message}; nothing written.\n` };
    }
    if (!Array.isArray(extrasPayload) || !Array.isArray(stacksPayload)) {
      return { code: 2, out: 'seed: a snapshot file is not a list; nothing written.\n' };
    }
    const loaded = CompoundSnapshot.load(compoundPayload);
    const extras = CompoundSnapshot.loadExtras(extrasPayload);
    let pharmacopoeia: ReturnType<typeof PharmacopoeiaSeed.load> = [];
    let scientificNames: ReturnType<typeof ScientificNameSeed.load> = [];
    let glycemicIndices: ReturnType<typeof GlycemicIndexSeed.load> = [];
    let ingredientNames: ReturnType<typeof IngredientNameSeed.load> = [];
    let foodDiets: ReturnType<typeof FoodDietSeed.load> = [];
    let supplementNames: ReturnType<typeof SupplementNameSeed.load> = [];
    let harmControl: ReturnType<typeof HarmControlSeed.load> = [];
    let collaterals: ReturnType<typeof CollateralSeed.load> | null = null;
    let facts: ReturnType<typeof ProductFactSeed.load> = [];
    try {
      pharmacopoeia = committedFoods ? PharmacopoeiaSeed.load(pharmacopoeiaPayload) : [];
      scientificNames = committedFoods ? ScientificNameSeed.load(scientificPayload) : [];
      glycemicIndices = committedFoods ? GlycemicIndexSeed.load(glycemicPayload) : [];
      ingredientNames = committedFoods ? IngredientNameSeed.load(ingredientPayload) : [];
      foodDiets = committedFoods ? FoodDietSeed.load(foodDietPayload) : [];
      supplementNames = committed ? SupplementNameSeed.load(supplementPayload) : [];
      harmControl = committed ? HarmControlSeed.load(harmControlPayload) : [];
      collaterals = committed ? CollateralSeed.load(collateralPayload) : null;
      facts = committed ? ProductFactSeed.load(factPayload) : [];
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unreadable';
      return { code: 2, out: `seed: ${message}; nothing written.\n` };
    }
    const stackRows = StackFile.load(stacksPayload);
    const sequelize = this.#open(databaseUrl);
    const ownerUrl = env.MIGRATION_DATABASE_URL;
    const owner = ownerUrl ? this.#open(ownerUrl) : null;
    // Reference peptides belong to the committed catalog. A partial file (the e2e
    // fixture) must not publish bpc-157, tb-500, and ipamorelin into a shared database.
    const referencePeptides = compoundsPath === fileURLToPath(compoundsDefault)
      ? PeptideCards.drafts()
      : [];
    try {
      const catalogStore = new PostgresCatalogSnapshotStore(sequelize);
      const importedAt = new Date();
      const catalog = await catalogStore.apply(
        [...referencePeptides, ...loaded.ready],
        importedAt,
      );
      const sarms = await catalogStore.apply(extras.ready, importedAt);
      await catalogStore.recordIdentityPairs([...loaded.pairs, ...extras.pairs], importedAt);
      if (committed) {
        await new PostgresSupplementNameStore(sequelize).apply(supplementNames);
        await new PostgresHarmControlStore(sequelize).seed(harmControl);
      }
      if (collaterals) await new PostgresCollateralStore(sequelize).apply(collaterals);
      if (committed) await new PostgresProductFactStore(sequelize).apply(facts);
      const stacks = await new PostgresStackStore(sequelize).apply(stackRows.ready, new Date());
      const foods = new ImportFoodsFromFile(disk, new PostgresFoodImportStore(sequelize));
      const food = await foods.run(foodsPath);
      // The committed catalog is the 233 plus the 017 batch. A fixture file stays alone.
      const keto = committedFoods
        ? await foods.run(fileURLToPath(ketoFoodsDefault))
        : null;
      if (committedFoods) {
        await catalogStore.apply(PharmacopoeiaSeed.drafts(pharmacopoeia), new Date());
        await new PostgresPharmacopoeiaStore(sequelize).apply(pharmacopoeia);
        await new PostgresScientificNameStore(sequelize).apply(scientificNames);
        await new PostgresGlycemicIndexStore(sequelize).apply(glycemicIndices);
        await new PostgresIngredientNameStore(sequelize).apply(ingredientNames);
        await new PostgresFoodDietStore(sequelize).apply(foodDiets);
      }
      const dietCatalog = foodsPath === fileURLToPath(foodsDefault)
        ? await new DietCatalogImport(owner ?? sequelize).apply({
          diets: fileURLToPath(dietsDefault),
          recipes: fileURLToPath(dietRecipesDefault),
          menus: fileURLToPath(dietMenusDefault),
        })
        : null;
      // Demo accounts belong to the full committed seed. A fixture or a one-file
      // proof must not confirm those accounts on a database other tests share.
      const fullCatalog = committed && committedFoods;
      const demo = fullCatalog
        ? await new UsageDemo().apply(sequelize, owner, env)
        : {
          skipped: 'partial' as const,
          accounts: 0,
          operator: false,
          items: 0,
          routines: 0,
          meals: 0,
        };
      const modules = fullCatalog
        ? await new ModulesDemo().apply(sequelize, owner, env)
        : {
          protocols: 0,
          doses: 0,
          weights: 0,
          photos: 0,
          labs: 0,
          orders: 0,
          links: 0,
          skipped: 'partial',
        };
      const summary = {
        compounds: {
          created: catalog.created.length,
          updated: catalog.updated.length,
          unchanged: catalog.unchanged.length,
          skipped: catalog.skipped.length,
          rejected: loaded.rejected.length,
          missingComponents: catalog.missingComponents.length,
        },
        sarms: {
          created: sarms.created.length,
          updated: sarms.updated.length,
          unchanged: sarms.unchanged.length,
          skipped: sarms.skipped.length,
          rejected: extras.rejected.length,
          missingComponents: sarms.missingComponents.length,
        },
        stacks: {
          created: stacks.created.length,
          updated: stacks.updated.length,
          unchanged: stacks.unchanged.length,
          rejected: stackRows.rejected.length,
        },
        foods: {
          upserts: food.upserts + (keto?.upserts ?? 0),
          negativeGaps: food.report.negativeGaps.length + (keto?.report.negativeGaps.length ?? 0),
          calorieMismatches: food.report.calorieMismatches.length
            + (keto?.report.calorieMismatches.length ?? 0),
          unknownCategories: food.report.unknownCategories.length
            + (keto?.report.unknownCategories.length ?? 0),
          collapsedTwins: food.report.collapsedTwins.length
            + (keto?.report.collapsedTwins.length ?? 0),
          nameConflicts: food.report.nameConflicts.length
            + (keto?.report.nameConflicts.length ?? 0),
        },
        demo,
        modules,
        diets: dietCatalog,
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

  static #extra(explicit: string | URL | undefined, fallback: URL | null): string | null {
    if (explicit) {
      return SeedCli.#path(explicit);
    }
    return fallback ? fileURLToPath(fallback) : null;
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
  const extras = argv[4];
  const stacks = argv[5];
  const file = (value: string | undefined): URL | undefined => (
    value
      ? pathToFileURL(value.startsWith('/') ? value : `${process.cwd()}/${value}`)
      : undefined
  );
  const result = await new SeedCli(createSequelize).run(
    env,
    file(compounds),
    file(foods),
    file(extras),
    file(stacks),
  );
  write(result.out);
  return result.code;
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = await runSeedCommand(process.argv, process.env);
}
