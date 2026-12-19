import { readFile } from 'node:fs/promises';
import type { Sequelize } from 'sequelize';

type DietPageFile = {
  slug: string;
  name: string;
  summary: string;
  body: string;
  sort: number;
};

type RecipeFile = {
  id: string;
  slug: string;
  name: string;
  occasion: string;
  yieldPortions: number;
  diets: string[];
  items: { namePt: string; grams: number }[];
  steps: string[];
};

type MenuFile = {
  diet: string;
  dayKind: string;
  occasion: string;
  recipeSlug: string;
};

export type DietCatalogReport = {
  diets: number;
  recipes: number;
  menus: number;
  skipped: number;
};

/** Writes the committed diet catalog. A recipe whose food is missing is skipped (020/FR-015). */
export default class DietCatalogImport {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(
    files: { diets: string; recipes: string; menus: string },
  ): Promise<DietCatalogReport> {
    const diets = JSON.parse(await readFile(files.diets, 'utf8')) as DietPageFile[];
    const recipes = JSON.parse(await readFile(files.recipes, 'utf8')) as RecipeFile[];
    const menus = JSON.parse(await readFile(files.menus, 'utf8')) as MenuFile[];
    await diets.reduce(async (previous, diet) => {
      await previous;
      await this.#sequelize.query(
        `INSERT INTO diet_pages (slug, name, summary, body, sort)
         VALUES (:slug, :name, :summary, :body, :sort)
         ON CONFLICT (slug) DO UPDATE SET
           name = EXCLUDED.name, summary = EXCLUDED.summary,
           body = EXCLUDED.body, sort = EXCLUDED.sort`,
        { replacements: diet },
      );
    }, Promise.resolve());

    const [foodRows] = await this.#sequelize.query(
      'SELECT id, name_pt FROM foods WHERE name_pt IS NOT NULL AND retired = false',
    );
    const foods = new Map(
      (foodRows as { id: string; name_pt: string }[]).map((row) => [row.name_pt, row.id]),
    );
    let skipped = 0;
    const written = new Set<string>();
    await recipes.reduce(async (previous, recipe) => {
      await previous;
      const missing = recipe.items.some((item) => !foods.has(item.namePt));
      if (missing || recipe.items.length === 0) {
        skipped += 1;
        return;
      }
      await this.#sequelize.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
         VALUES (:id, :slug, :name, :occasion, :yieldPortions, CAST(:steps AS jsonb))
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug, name = EXCLUDED.name, occasion = EXCLUDED.occasion,
           yield_portions = EXCLUDED.yield_portions, steps = EXCLUDED.steps`,
        {
          replacements: {
            id: recipe.id,
            slug: recipe.slug,
            name: recipe.name,
            occasion: recipe.occasion,
            yieldPortions: recipe.yieldPortions,
            steps: JSON.stringify(recipe.steps),
          },
        },
      );
      await this.#sequelize.query(
        'DELETE FROM catalog_recipe_items WHERE recipe_id = :id',
        { replacements: { id: recipe.id } },
      );
      await this.#sequelize.query(
        'DELETE FROM catalog_recipe_diets WHERE recipe_id = :id',
        { replacements: { id: recipe.id } },
      );
      await recipe.items.reduce(async (prior, item, index) => {
        await prior;
        await this.#sequelize.query(
          `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, grams)
           VALUES (:recipeId, :position, :foodId, :grams)`,
          {
            replacements: {
              recipeId: recipe.id,
              position: index + 1,
              foodId: foods.get(item.namePt),
              grams: item.grams,
            },
          },
        );
      }, Promise.resolve());
      await recipe.diets.reduce(async (prior, diet) => {
        await prior;
        await this.#sequelize.query(
          `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug)
           VALUES (:recipeId, :diet)`,
          { replacements: { recipeId: recipe.id, diet } },
        );
      }, Promise.resolve());
      written.add(recipe.slug);
    }, Promise.resolve());

    await this.#sequelize.query('DELETE FROM diet_menus');
    let menuCount = 0;
    const bySlug = new Map(recipes.map((recipe) => [recipe.slug, recipe.id]));
    await menus.reduce(async (previous, menu) => {
      await previous;
      const recipeId = bySlug.get(menu.recipeSlug);
      if (recipeId === undefined || !written.has(menu.recipeSlug)) {
        return;
      }
      await this.#sequelize.query(
        `INSERT INTO diet_menus (diet_slug, day_kind, occasion, recipe_id)
         VALUES (:diet, :dayKind, :occasion, :recipeId)`,
        { replacements: { ...menu, recipeId } },
      );
      menuCount += 1;
    }, Promise.resolve());

    return {
      diets: diets.length,
      recipes: written.size,
      menus: menuCount,
      skipped,
    };
  }
}
