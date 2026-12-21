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
  phase?: number | null;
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

const chunkSize = 40;

async function writeChunks<T>(rows: T[], write: (chunk: T[]) => Promise<void>): Promise<void> {
  const groups = Array.from(
    { length: Math.ceil(rows.length / chunkSize) },
    (_, index) => rows.slice(index * chunkSize, index * chunkSize + chunkSize),
  );
  await groups.reduce(async (previous, group) => {
    await previous;
    await write(group);
  }, Promise.resolve());
}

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
    const ready = recipes.filter((recipe) => (
      recipe.items.length > 0 && recipe.items.every((item) => foods.has(item.namePt))
    ));
    const skipped = recipes.length - ready.length;
    const written = new Set(ready.map((recipe) => recipe.slug));

    await writeChunks(ready, async (chunk) => {
      const replacements: Record<string, unknown> = {};
      const values = chunk.map((recipe, index) => {
        replacements[`id${index}`] = recipe.id;
        replacements[`slug${index}`] = recipe.slug;
        replacements[`name${index}`] = recipe.name;
        replacements[`occasion${index}`] = recipe.occasion;
        replacements[`yield${index}`] = recipe.yieldPortions;
        replacements[`steps${index}`] = JSON.stringify(recipe.steps);
        replacements[`phase${index}`] = DietCatalogImport.#storedPhase(recipe);
        return `(:id${index}, :slug${index}, :name${index}, :occasion${index},
          :yield${index}, CAST(:steps${index} AS jsonb), :phase${index})`;
      });
      await this.#sequelize.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps, phase)
         VALUES ${values.join(', ')}
         ON CONFLICT (id) DO UPDATE SET
           slug = EXCLUDED.slug, name = EXCLUDED.name, occasion = EXCLUDED.occasion,
           yield_portions = EXCLUDED.yield_portions, steps = EXCLUDED.steps,
           phase = EXCLUDED.phase`,
        { replacements },
      );
    });

    const ids = ready.map((recipe) => recipe.id);
    if (ids.length > 0) {
      await this.#sequelize.query(
        'DELETE FROM catalog_recipe_items WHERE recipe_id IN (:ids)',
        { replacements: { ids } },
      );
      await this.#sequelize.query(
        'DELETE FROM catalog_recipe_diets WHERE recipe_id IN (:ids)',
        { replacements: { ids } },
      );
    }

    const items = ready.flatMap((recipe) => recipe.items.map((item, index) => ({
      recipeId: recipe.id,
      position: index + 1,
      foodId: foods.get(item.namePt),
      foodName: item.namePt,
      grams: item.grams,
    })));
    await writeChunks(items, async (chunk) => {
      const replacements: Record<string, unknown> = {};
      const values = chunk.map((item, index) => {
        replacements[`recipe${index}`] = item.recipeId;
        replacements[`position${index}`] = item.position;
        replacements[`food${index}`] = item.foodId;
        replacements[`name${index}`] = item.foodName;
        replacements[`grams${index}`] = item.grams;
        return `(:recipe${index}, :position${index}, :food${index}, :name${index}, :grams${index})`;
      });
      await this.#sequelize.query(
        `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
         VALUES ${values.join(', ')}`,
        { replacements },
      );
    });

    const tags = ready.flatMap((recipe) => recipe.diets.map((diet) => ({
      recipeId: recipe.id,
      diet,
    })));
    await writeChunks(tags, async (chunk) => {
      const replacements: Record<string, unknown> = {};
      const values = chunk.map((tag, index) => {
        replacements[`recipe${index}`] = tag.recipeId;
        replacements[`diet${index}`] = tag.diet;
        return `(:recipe${index}, :diet${index})`;
      });
      await this.#sequelize.query(
        `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug)
         VALUES ${values.join(', ')}`,
        { replacements },
      );
    });

    await this.#sequelize.query('DELETE FROM diet_menus');
    const bySlug = new Map(recipes.map((recipe) => [recipe.slug, recipe.id]));
    const menuRows = menus.flatMap((menu) => {
      const recipeId = bySlug.get(menu.recipeSlug);
      if (recipeId === undefined || !written.has(menu.recipeSlug)) {
        return [];
      }
      return [{ ...menu, recipeId }];
    });
    await writeChunks(menuRows, async (chunk) => {
      const replacements: Record<string, unknown> = {};
      const values = chunk.map((menu, index) => {
        replacements[`diet${index}`] = menu.diet;
        replacements[`day${index}`] = menu.dayKind;
        replacements[`occasion${index}`] = menu.occasion;
        replacements[`recipe${index}`] = menu.recipeId;
        return `(:diet${index}, :day${index}, :occasion${index}, :recipe${index})`;
      });
      await this.#sequelize.query(
        `INSERT INTO diet_menus (diet_slug, day_kind, occasion, recipe_id)
         VALUES ${values.join(', ')}`,
        { replacements },
      );
    });

    return {
      diets: diets.length,
      recipes: written.size,
      menus: menuRows.length,
      skipped,
    };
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
