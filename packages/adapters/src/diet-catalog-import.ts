import { readFile } from 'node:fs/promises';
import type { Sequelize, Transaction } from 'sequelize';
import {
  DietCatalogRules,
  type CatalogDish, type CatalogDishItem, type CatalogMenuRow, type DietLimits, type DishRefusal,
  type MenuRefusal,
} from '@x-nurse/domain';

type DietPageFile = {
  slug: string;
  name: string;
  summary: string;
  body: string;
  sort: number;
  limits?: Omit<DietLimits, 'slug'>;
};

type StepFile = string | { text: string; minutes: number | null };

type RecipeFile = {
  id: string;
  slug: string;
  name: string;
  occasion: string;
  yieldPortions: number;
  diets: string[];
  items: { namePt: string; grams: number }[];
  steps: StepFile[];
  phase?: number | null;
  reviewedBy?: string | null;
  reviewedOn?: string | null;
};

/**
 * The first catalog is a plain list, written before the review existed. Format 2 publishes
 * only what `DietCatalogRules` accepts, so a draft can never reach a member (029/FR-033).
 */
type RecipesFile = RecipeFile[] | { format: 2; recipes: RecipeFile[] };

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
};

type Food = Omit<CatalogDishItem, 'foodName' | 'grams'> & { id: string };

type Row = Record<string, unknown>;

const chunkSize = 40;

/** Columns whose bound value needs its type said. */
const casts: Record<string, string> = { steps: 'jsonb', reviewed_on: 'date' };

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
    const menus = JSON.parse(await readFile(files.menus, 'utf8')) as CatalogMenuRow[];
    return this.#sequelize.transaction((transaction) => (
      this.#write(diets, catalog, menus, transaction)
    ));
  }

  async #write(
    diets: DietPageFile[],
    catalog: RecipesFile,
    menus: CatalogMenuRow[],
    transaction: Transaction,
  ): Promise<DietCatalogReport> {
    const foods = await this.#foods(transaction);
    const recipes = Array.isArray(catalog) ? catalog : catalog.recipes;
    const missing = DietCatalogImport.#missingFoods(recipes, foods);
    const known = DietCatalogImport.#without(recipes, missing);
    const rules = Array.isArray(catalog) ? null : DietCatalogImport.#rules(diets);
    const dishes = known.map((recipe) => DietCatalogImport.#dish(recipe, foods));
    const refused: Refusal[] = [...missing, ...rules?.refusedDishes(dishes) ?? []];
    const ready = DietCatalogImport.#without(known, refused);
    DietCatalogImport.#refuseEmptyDiet(diets, ready, refused);

    const published = new Map(ready.map((recipe) => [recipe.slug, recipe.id]));
    const refusedMenus = rules === null ? [] : DietCatalogRules.refusedMenus(
      menus,
      dishes.filter((dish) => published.has(dish.slug)),
    );
    const menuRows = menus.filter((menu) => (
      published.has(menu.recipeSlug) && !refusedMenus.some((day) => (
        day.diet === menu.diet && day.dayKind === menu.dayKind
      ))
    ));

    await this.#insert('diet_pages', diets.map(({
      slug, name, summary, body, sort,
    }) => ({
      slug, name, summary, body, sort,
    })), transaction, 'slug');
    await this.#insert('catalog_recipes', ready.map((recipe) => ({
      id: recipe.id,
      slug: recipe.slug,
      name: recipe.name,
      occasion: recipe.occasion,
      yield_portions: recipe.yieldPortions,
      steps: JSON.stringify(recipe.steps),
      phase: DietCatalogImport.#storedPhase(recipe),
      reviewed_by: recipe.reviewedBy ?? null,
      reviewed_on: recipe.reviewedOn ?? null,
      retired: false,
    })), transaction, 'id');
    const ids = ready.map((recipe) => recipe.id);
    const retired = await this.#retireOthers(ids, transaction);
    await this.#sequelize.query(
      'DELETE FROM catalog_recipe_items WHERE recipe_id IN (:ids)',
      { replacements: { ids }, transaction },
    );
    await this.#sequelize.query(
      'DELETE FROM catalog_recipe_diets WHERE recipe_id IN (:ids)',
      { replacements: { ids }, transaction },
    );
    await this.#insert('catalog_recipe_items', ready.flatMap((recipe) => (
      recipe.items.map((item, index) => ({
        recipe_id: recipe.id,
        position: index + 1,
        food_id: foods.get(item.namePt)!.id,
        food_name: item.namePt,
        grams: item.grams,
      }))
    )), transaction);
    await this.#insert('catalog_recipe_diets', ready.flatMap((recipe) => (
      recipe.diets.map((diet) => ({ recipe_id: recipe.id, diet_slug: diet }))
    )), transaction);
    await this.#sequelize.query('DELETE FROM diet_menus', { transaction });
    await this.#insert('diet_menus', menuRows.map((menu) => ({
      diet_slug: menu.diet,
      day_kind: menu.dayKind,
      occasion: menu.occasion,
      recipe_id: published.get(menu.recipeSlug),
    })), transaction);

    return {
      diets: diets.length,
      recipes: ready.length,
      menus: menuRows.length,
      skipped: refused.length,
      retired,
      refused,
      refusedMenus,
    };
  }

  /** The foods a member can find, with the values the portion is computed from. */
  async #foods(transaction: Transaction): Promise<Map<string, Food>> {
    const [rows] = await this.#sequelize.query(
      `SELECT f.id, f.name_pt, f.category,
              max(n.working) FILTER (WHERE n.nutrient = 'calories') AS calories,
              max(n.working) FILTER (WHERE n.nutrient = 'carbohydrate') AS carbohydrate,
              max(n.working) FILTER (WHERE n.nutrient = 'sodium') AS sodium
       FROM foods f
       LEFT JOIN food_nutrients n ON n.food_id = f.id
       WHERE f.name_pt IS NOT NULL AND f.retired = false
       GROUP BY f.id, f.name_pt, f.category`,
      { transaction },
    );
    const amount = (value: string | null): number | null => (value === null ? null : Number(value));
    return new Map((rows as {
      id: string; name_pt: string; category: string | null;
      calories: string | null; carbohydrate: string | null; sodium: string | null;
    }[]).map((row) => [row.name_pt, {
      id: row.id,
      category: row.category,
      calories: amount(row.calories),
      carbohydrate: amount(row.carbohydrate),
      sodium: amount(row.sodium),
    }]));
  }

  /** Marks what left the file. It stays readable by its id, and importing it lists it again. */
  async #retireOthers(ids: string[], transaction: Transaction): Promise<number> {
    const [rows] = await this.#sequelize.query(
      `UPDATE catalog_recipes SET retired = true
       WHERE retired = false AND id NOT IN (:ids)
       RETURNING id`,
      { replacements: { ids }, transaction },
    );
    return rows.length;
  }

  /** Every row has the columns of the first one. `key` updates the row that is already there. */
  async #insert(
    table: string,
    rows: Row[],
    transaction: Transaction,
    key?: string,
  ): Promise<void> {
    const columns = Object.keys(rows[0] ?? {});
    const update = columns.filter((column) => column !== key)
      .map((column) => `${column} = EXCLUDED.${column}`);
    const conflict = key === undefined
      ? ''
      : `ON CONFLICT (${key}) DO UPDATE SET ${update.join(', ')}`;
    for (let start = 0; start < rows.length; start += chunkSize) {
      const replacements: Row = {};
      const values = rows.slice(start, start + chunkSize).map((row, index) => (
        `(${columns.map((column) => {
          replacements[`${column}_${index}`] = row[column];
          const cast = casts[column];
          return cast === undefined
            ? `:${column}_${index}`
            : `CAST(:${column}_${index} AS ${cast})`;
        }).join(', ')})`
      ));
      // eslint-disable-next-line no-await-in-loop -- one transaction runs one query at a time
      await this.#sequelize.query(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${values.join(', ')} ${conflict}`,
        { replacements, transaction },
      );
    }
  }

  static #rules(diets: DietPageFile[]): DietCatalogRules {
    return new DietCatalogRules(diets.flatMap(({ slug, limits }) => (
      limits === undefined ? [] : [{ slug, ...limits }]
    )));
  }

  static #missingFoods(recipes: RecipeFile[], foods: Map<string, Food>): Refusal[] {
    return recipes.flatMap((recipe) => {
      if (recipe.items.length === 0) {
        return [{ slug: recipe.slug, reason: 'food' as const, detail: 'no food' }];
      }
      const absent = recipe.items.find((item) => !foods.has(item.namePt));
      return absent === undefined
        ? []
        : [{ slug: recipe.slug, reason: 'food' as const, detail: absent.namePt }];
    });
  }

  static #without(recipes: RecipeFile[], refused: Refusal[]): RecipeFile[] {
    const out = new Set(refused.map(({ slug }) => slug));
    return recipes.filter(({ slug }) => !out.has(slug));
  }

  static #dish(recipe: RecipeFile, foods: Map<string, Food>): CatalogDish {
    return {
      slug: recipe.slug,
      occasion: recipe.occasion,
      yieldPortions: recipe.yieldPortions,
      diets: recipe.diets,
      phase: recipe.phase ?? null,
      items: recipe.items.map(({ namePt, grams }) => ({
        ...foods.get(namePt)!, foodName: namePt, grams,
      })),
      steps: recipe.steps.map((step) => (typeof step === 'string' ? step : step.text)),
      reviewedBy: recipe.reviewedBy ?? null,
      reviewedOn: recipe.reviewedOn ?? null,
    };
  }

  /** A diet without a recipe is a page without a dish, so such a file is not imported. */
  static #refuseEmptyDiet(
    diets: DietPageFile[],
    ready: RecipeFile[],
    refused: Refusal[],
  ): void {
    const empty = diets.filter(({ slug }) => !ready.some((recipe) => recipe.diets.includes(slug)));
    if (empty.length > 0) {
      const why = refused.map(({ slug, reason, detail }) => `${slug}: ${reason} (${detail})`);
      throw new Error([
        `Diet catalog refused, no recipe left for ${empty.map(({ slug }) => slug).join(', ')}.`,
        ...why,
      ].join('\n'));
    }
  }

  /** The catalog file names the Atkins phase. The importer does not infer one (XNU-253). */
  static #storedPhase(recipe: RecipeFile): number | null {
    if (!recipe.diets.includes('atkins')) {
      return null;
    }
    const { phase } = recipe;
    if (phase === 1 || phase === 2 || phase === 3 || phase === 4) {
      return phase;
    }
    throw new Error(`Atkins recipe ${recipe.slug} has no stored phase`);
  }
}
