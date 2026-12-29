import { readFile } from 'node:fs/promises';
import type { Sequelize, Transaction } from 'sequelize';
import {
  BackendError,
  DietCatalogRules, RecipeReviewPolicy,
  type CatalogDish, type CatalogMenuRow, type DietLimits, type DishRefusal, type MenuRefusal,
  type RecipeContent, type RecipeFileReview, type RecipeReviewState,
} from '@x-nurse/domain';
import RecipeTables, { type CatalogFood, type StoredReview } from './recipe-tables';
import RecipeVersion from './recipe-version';

type DietPageFile = {
  slug: string;
  name: string;
  summary: string;
  body: string;
  sort: number;
  limits?: Omit<DietLimits, 'slug'>;
  /** One statement for each paragraph of the body (029/FR-046). */
  quiz?: { statement: string; holds: boolean }[];
};

type RecipeFile = {
  id: string;
  slug: string;
  name: string;
  occasion: string;
  yieldPortions: number;
  diets: string[];
  items: { namePt: string; grams: number }[];
  steps: { text: string; minutes: number | null }[];
  phase?: number | null;
  reviewedBy?: string | null;
  reviewedOn?: string | null;
  review?: Exclude<RecipeFileReview, null>;
  /** What a person should look at in the recipe (037/FR-006). It is not part of the version. */
  notes?: string[];
};

/**
 * Only what `DietCatalogRules` accepts is published, so a draft can never reach a member
 * (029/FR-033).
 */
type RecipesFile = { format: 2; recipes: RecipeFile[] };

type Refusal = Omit<DishRefusal, 'reason'> & { reason: DishRefusal['reason'] | 'food' };

export type DietCatalogReport = {
  diets: number;
  recipes: number;
  menus: number;
  skipped: number;
  /** Recipes that were listed before this run and are not any more. */
  retired: number;
  /** Each recipe that was not published, and why (029/FR-034). */
  refused: Refusal[];
  refusedMenus: MenuRefusal[];
  /** Each recipe whose state is not the one the file asks for (037/FR-019). */
  differences: { slug: string; state: RecipeReviewState; asked: RecipeReviewState }[];
};

type SluggedContent = { slug: string; content: RecipeContent };

/** Writes the committed diet catalog, all of it or nothing (020/FR-015, 029/T-022). */
export default class DietCatalogImport {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(
    files: { diets: string; recipes: string; menus: string },
  ): Promise<DietCatalogReport> {
    const diets = JSON.parse(await readFile(files.diets, 'utf8')) as DietPageFile[];
    const catalog = JSON.parse(await readFile(files.recipes, 'utf8')) as RecipesFile;
    if (catalog.format !== 2) {
      throw new BackendError('internal', 'diets.refused', 'Diet catalog refused, the recipe file is not format 2.');
    }
    const menus = JSON.parse(await readFile(files.menus, 'utf8')) as CatalogMenuRow[];
    return this.#sequelize.transaction((transaction) => (
      this.#write(diets, catalog, menus, transaction)
    ));
  }

  async #write(
    diets: DietPageFile[],
    { recipes }: RecipesFile,
    menus: CatalogMenuRow[],
    transaction: Transaction,
  ): Promise<DietCatalogReport> {
    const tables = new RecipeTables(this.#sequelize, transaction);
    await tables.lock();
    const foods = await tables.foods();
    const missing = DietCatalogImport.#missingFoods(recipes, foods);
    const known = DietCatalogImport.#without(recipes, missing);
    const refused: Refusal[] = [
      ...missing,
      ...DietCatalogImport.#rules(diets).refusedDishes(
        known.map((recipe) => DietCatalogImport.#dish(recipe, foods)),
      ),
    ];
    const reasons = new Map(refused.map(({ slug, reason }) => [slug, reason]));
    const stored = await tables.reviews();
    const arrivals = recipes.map((recipe) => DietCatalogImport.#arrive(
      recipe,
      reasons.get(recipe.slug),
      stored.get(recipe.id),
    ));
    const ids = new Set(recipes.map(({ id }) => id));
    const left = [...stored.values()].filter(({ id }) => !ids.has(id)).map((before) => ({
      before, standing: RecipeReviewPolicy.leave(before.standing, before.taken),
    }));

    const shown = new Map([
      ...arrivals.flatMap(({
        recipe, content, version, before, standing,
      }) => {
        const read = standing.shownVersionId === version.id ? content : before?.shown ?? null;
        return standing.shownVersionId === null || read === null
          ? [] : [[recipe.id, { slug: recipe.slug, content: read }] as const];
      }),
      ...left.flatMap(({ before, standing }) => (
        standing.shownVersionId === null || before.shown === null
          ? [] : [[before.id, { slug: before.slug, content: before.shown }] as const]
      )),
    ]);
    DietCatalogImport.#refuseEmptyDiet(diets, [...shown.values()], refused);

    await tables.insert('diet_pages', diets.map(({
      slug, name, summary, body, sort, quiz = [], limits,
    }) => ({
      slug,
      name,
      summary,
      body,
      sort,
      quiz: JSON.stringify(quiz),
      limits: limits === undefined ? null : JSON.stringify(limits),
    })), 'slug');
    await tables.addVersions(arrivals.map(({ recipe, content }) => ({
      recipeId: recipe.id, content, writtenBy: null,
    })));
    await tables.saveReviews([
      ...arrivals.map(({ recipe, before, standing }) => ({
        id: recipe.id,
        slug: recipe.slug,
        standing,
        fileReview: recipe.review ?? null,
        notes: recipe.notes ?? [],
        before,
      })),
      ...left.map(({ before, standing }) => ({ ...before, standing, before })),
    ]);
    await tables.publish(arrivals.flatMap(({
      recipe, content, version, standing,
    }) => (
      standing.shownVersionId !== version.id || missing.some(({ slug }) => slug === recipe.slug)
        ? []
        : [{
          id: recipe.id,
          slug: recipe.slug,
          content,
          reviewedBy: recipe.reviewedBy ?? null,
          reviewedOn: recipe.reviewedOn ?? null,
        }]
    )), foods);
    const retired = await tables.retireOthers([...shown.keys()]);
    const { rows, refusedMenus } = await DietCatalogImport.#menus(
      menus,
      tables,
      foods,
      shown,
      new Map(arrivals.filter(({ before }) => (before?.taken.length ?? 0) > 0)
        .map(({ recipe, content }) => [recipe.id, { slug: recipe.slug, content }])),
    );

    return {
      diets: diets.length,
      recipes: shown.size,
      menus: rows,
      skipped: refused.length,
      retired,
      refused,
      refusedMenus,
      differences: [
        ...arrivals.map(({ recipe, standing, asked }) => ({
          slug: recipe.slug, state: standing.state, asked,
        })),
        ...left.map(({ before, standing }) => ({
          slug: before.slug, state: standing.state, asked: 'retired' as const,
        })),
      ].filter(({ state, asked }) => state !== asked),
    };
  }

  /** The recipe of the file against its review, and the state that the file alone would give. */
  static #arrive(
    recipe: RecipeFile,
    refusal: Refusal['reason'] | undefined,
    before: StoredReview | undefined,
  ) {
    const content = RecipeVersion.stored({
      name: recipe.name,
      occasion: recipe.occasion,
      yieldPortions: recipe.yieldPortions,
      diets: recipe.diets,
      phase: recipe.phase ?? null,
      items: recipe.items.map(({ namePt, grams }) => ({ foodName: namePt, grams })),
      steps: recipe.steps,
    });
    const version = RecipeVersion.of(recipe.id, content);
    const arrival = {
      versionId: version.id,
      review: refusal === 'review' || (recipe.reviewedBy ?? null) === null
        ? null : recipe.review ?? 'one-by-one',
      keepsRules: refusal === undefined || refusal === 'review',
    };
    return {
      recipe,
      content,
      version,
      before,
      standing: RecipeReviewPolicy.arrive(before?.standing ?? null, before?.taken ?? [], arrival),
      asked: RecipeReviewPolicy.arrive(null, [], arrival).state,
    };
  }

  /**
   * Writes the menu days that can be offered. A dish that an operator refused keeps its place, or
   * the one chosen in its place does, so the day comes back when the dish does (037/FR-011).
   */
  static async #menus(
    menus: readonly CatalogMenuRow[],
    tables: RecipeTables,
    foods: ReadonlyMap<string, CatalogFood>,
    shown: ReadonlyMap<string, SluggedContent>,
    decided: ReadonlyMap<string, SluggedContent>,
  ): Promise<{ rows: number; refusedMenus: MenuRefusal[] }> {
    const listed = await tables.catalogIds();
    const kept = new Map([
      ...[...decided].filter(([id]) => listed.has(id)),
      ...shown,
    ]);
    const idOf = new Map([...kept].map(([id, { slug }]) => [slug, id]));
    const replacements = await tables.replacements();
    const rows = menus.map((menu) => {
      const recipeId = idOf.get(menu.recipeSlug);
      const instead = replacements.find((one) => (
        one.diet === menu.diet && one.dayKind === menu.dayKind && one.occasion === menu.occasion
        && one.originalId === recipeId && !shown.has(one.originalId) && kept.has(one.recipeId)
      ));
      return {
        ...menu,
        recipeSlug: instead === undefined ? menu.recipeSlug : kept.get(instead.recipeId)!.slug,
        recipeId: instead?.recipeId ?? recipeId,
        originalId: instead?.originalId ?? null,
      };
    });
    const refusedMenus = DietCatalogRules.refusedMenus(rows, [...kept.values()].map((
      { slug, content },
    ) => DietCatalogImport.#dishOf(slug, content, foods)));
    const written = rows.flatMap(({
      diet, dayKind, occasion, recipeId, originalId,
    }) => (
      recipeId === undefined || refusedMenus.some((day) => (
        day.diet === diet && day.dayKind === dayKind
      )) ? [] : [{
          diet, dayKind, occasion, recipeId, originalId,
        }]
    ));
    // The choice ends when the refused dish is back, or when the file has another dish there.
    await tables.replaceMenus(written, replacements.filter((one) => (
      !shown.has(one.originalId) && menus.some((menu) => {
        const recipeId = idOf.get(menu.recipeSlug);
        return one.diet === menu.diet && one.dayKind === menu.dayKind
          && one.occasion === menu.occasion
          && (recipeId === undefined || recipeId === one.originalId);
      })
    )));
    return { rows: written.length, refusedMenus };
  }

  static #rules(diets: DietPageFile[]): DietCatalogRules {
    return new DietCatalogRules(diets.flatMap(({ slug, limits }) => (
      limits === undefined ? [] : [{ slug, ...limits }]
    )));
  }

  static #missingFoods(recipes: RecipeFile[], foods: ReadonlyMap<string, CatalogFood>): Refusal[] {
    return recipes.flatMap((recipe) => {
      if (recipe.items.length === 0) {
        return [{ slug: recipe.slug, reason: 'food' as const, detail: 'no food' }];
      }
      const absent = recipe.items.find((item) => foods.get(item.namePt)?.retired !== false);
      return absent === undefined
        ? []
        : [{ slug: recipe.slug, reason: 'food' as const, detail: absent.namePt }];
    });
  }

  static #without(recipes: RecipeFile[], refused: Refusal[]): RecipeFile[] {
    const out = new Set(refused.map(({ slug }) => slug));
    return recipes.filter(({ slug }) => !out.has(slug));
  }

  static #dish(recipe: RecipeFile, foods: ReadonlyMap<string, CatalogFood>): CatalogDish {
    return {
      ...DietCatalogImport.#dishOf(recipe.slug, {
        name: recipe.name,
        occasion: recipe.occasion,
        yieldPortions: recipe.yieldPortions,
        diets: recipe.diets,
        phase: recipe.phase ?? null,
        items: recipe.items.map(({ namePt, grams }) => ({ foodName: namePt, grams })),
        steps: recipe.steps,
      }, foods),
      reviewedBy: recipe.reviewedBy ?? null,
      reviewedOn: recipe.reviewedOn ?? null,
    };
  }

  static #dishOf(
    slug: string,
    content: RecipeContent,
    foods: ReadonlyMap<string, CatalogFood>,
  ): CatalogDish {
    return {
      slug,
      ...content,
      items: content.items.map(({ foodName, grams }) => {
        const food = foods.get(foodName);
        return {
          foodName,
          grams,
          category: food?.category ?? null,
          calories: food?.per100.calories ?? null,
          carbohydrate: food?.per100.carbohydrate ?? null,
          sodium: food?.per100.sodium ?? null,
        };
      }),
      steps: content.steps.map(({ text }) => text),
      reviewedBy: null,
      reviewedOn: null,
    };
  }

  /** A diet without a recipe is a page without a dish, so such a file is not imported. */
  static #refuseEmptyDiet(
    diets: DietPageFile[],
    shown: SluggedContent[],
    refused: Refusal[],
  ): void {
    const empty = diets.filter(({ slug }) => (
      !shown.some(({ content }) => content.diets.includes(slug))
    ));
    if (empty.length > 0) {
      const why = refused.map(({ slug, reason, detail }) => `${slug}: ${reason} (${detail})`);
      throw new BackendError('internal', 'diets.refused', [
        `Diet catalog refused, no recipe left for ${empty.map(({ slug }) => slug).join(', ')}.`,
        ...why,
      ].join('\n'));
    }
  }
}
