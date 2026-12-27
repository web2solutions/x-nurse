import type { MenuSlot } from '@x-nurse/application';
import {
  recipeNutrients,
  type RecipeContent, type RecipeFileReview, type RecipeNutrient, type RecipeReviewStanding,
  type TakenDecision,
} from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import RecipeVersion from './recipe-version';

export type CatalogFood = {
  id: string;
  category: string | null;
  /** Whether it left the catalog. */
  retired: boolean;
  per100: Partial<Record<RecipeNutrient, number>>;
};

/** The dish that an operator put in the place of a refused one. */
export type MenuReplacement = MenuSlot & { originalId: string };

export type StoredReview = {
  id: string;
  slug: string;
  standing: RecipeReviewStanding;
  revision: number;
  notes: string[];
  fileReview: RecipeFileReview;
  content: RecipeContent;
  writtenBy: string | null;
  firstSeenAt: Date;
  shown: RecipeContent | null;
  /** The decisions that still count, the oldest first. */
  taken: TakenDecision[];
};

type Row = Record<string, unknown>;

const chunkSize = 40;

/** Columns whose bound value needs its type said. */
const casts: Record<string, string> = {
  steps: 'jsonb',
  quiz: 'jsonb',
  limits: 'jsonb',
  reviewed_on: 'date',
  content: 'jsonb',
  notes: 'jsonb',
  written_by: 'uuid',
  shown_version_id: 'uuid',
  file_version_id: 'uuid',
};

/** The recipe tables inside one transaction, for the import and for the review (037). */
export default class RecipeTables {
  readonly #sequelize: Sequelize;

  readonly #transaction: Transaction;

  constructor(sequelize: Sequelize, transaction: Transaction) {
    this.#sequelize = sequelize;
    this.#transaction = transaction;
  }

  /** Every writer waits here, so an import and an operator never read the same old state. */
  async lock(): Promise<void> {
    await this.query('LOCK TABLE recipe_reviews IN SHARE ROW EXCLUSIVE MODE');
  }

  async query<T>(sql: string, replacements: Row = {}): Promise<T[]> {
    const [rows] = await this.#sequelize.query(
      sql,
      { replacements, transaction: this.#transaction },
    );
    return rows as T[];
  }

  /**
   * The foods by name, with the values a portion is computed from. One that left the catalog is
   * here too, for the dishes and the menu days that members already see. The one that a member can
   * find wins when two have the same name.
   */
  async foods(): Promise<Map<string, CatalogFood>> {
    const rows = await this.query<{
      id: string; name_pt: string; category: string | null; retired: boolean; per100: string;
    }>(
      `SELECT f.id, f.name_pt, f.category, f.retired,
              COALESCE(json_object_agg(n.nutrient, n.working::float8)
                FILTER (WHERE n.working IS NOT NULL), '{}')::text AS per100
       FROM foods f
       LEFT JOIN food_nutrients n ON n.food_id = f.id AND n.nutrient IN (:nutrients)
       WHERE f.name_pt IS NOT NULL
       GROUP BY f.id, f.name_pt, f.category
       ORDER BY f.retired DESC, f.id`,
      { nutrients: [...recipeNutrients] },
    );
    return new Map(rows.map((row) => [row.name_pt, {
      id: row.id,
      category: row.category,
      retired: row.retired,
      per100: JSON.parse(row.per100) as CatalogFood['per100'],
    }]));
  }

  async reviews(): Promise<Map<string, StoredReview>> {
    const rows = await this.query<{
      recipe_id: string; slug: string; state: RecipeReviewStanding['state']; version_id: string;
      shown_version_id: string | null; file_version_id: string | null;
      file_review: RecipeFileReview; in_file: boolean; notes: string; revision: number;
      content: string; shown: string | null; email: string | null; first_seen_at: Date | string;
    }>(
      `SELECT r.recipe_id, r.slug, r.state, r.version_id, r.shown_version_id, r.file_version_id,
              r.file_review, r.in_file, r.notes::text AS notes, r.revision,
              v.content::text AS content, s.content::text AS shown, o.email, v.first_seen_at
       FROM recipe_reviews r
       JOIN recipe_versions v ON v.id = r.version_id
       LEFT JOIN recipe_versions s ON s.id = r.shown_version_id
       LEFT JOIN operators o ON o.id = v.written_by`,
    );
    const taken = await this.query<{
      recipe_id: string; version_id: string; decision: TakenDecision['decision'];
    }>(
      `SELECT d.recipe_id, d.version_id, d.decision FROM recipe_decisions d
       WHERE d.decision <> 'undo'
         AND NOT EXISTS (SELECT 1 FROM recipe_decisions u WHERE u.undoes = d.id)
       ORDER BY d.recipe_id, d.revision`,
    );
    return new Map(rows.map((row) => [row.recipe_id, {
      id: row.recipe_id,
      slug: row.slug,
      standing: {
        state: row.state,
        versionId: row.version_id,
        shownVersionId: row.shown_version_id,
        fileVersionId: row.file_version_id,
        inFile: row.in_file,
      },
      revision: row.revision,
      notes: JSON.parse(row.notes) as string[],
      fileReview: row.file_review,
      content: JSON.parse(row.content) as RecipeContent,
      writtenBy: row.email,
      firstSeenAt: new Date(row.first_seen_at),
      shown: row.shown === null ? null : JSON.parse(row.shown) as RecipeContent,
      taken: taken.filter((one) => one.recipe_id === row.recipe_id)
        .map((one) => ({ versionId: one.version_id, decision: one.decision })),
    }]));
  }

  /** A version is written once. The same content again keeps the first row. */
  async addVersions(versions: readonly {
    recipeId: string; content: RecipeContent; writtenBy: string | null;
  }[]): Promise<void> {
    await this.insert('recipe_versions', versions.map(({ recipeId, content, writtenBy }) => ({
      ...RecipeVersion.of(recipeId, content),
      recipe_id: recipeId,
      content: JSON.stringify(RecipeVersion.stored(content)),
      written_by: writtenBy,
    })), 'id', 'keep');
  }

  /** Writes what changed. The revision grows only with the state, so a second run is quiet. */
  async saveReviews(reviews: readonly (
    Pick<StoredReview, 'id' | 'slug' | 'standing' | 'fileReview' | 'notes'>
    & { before: StoredReview | undefined }
  )[]): Promise<void> {
    await this.insert('recipe_reviews', reviews.map(({
      id, slug, standing, fileReview, notes, before,
    }) => {
      const same = before !== undefined
        && (Object.keys(standing) as (keyof RecipeReviewStanding)[])
          .every((key) => standing[key] === before.standing[key]);
      return {
        recipe_id: id,
        slug,
        state: standing.state,
        version_id: standing.versionId,
        shown_version_id: standing.shownVersionId,
        file_version_id: standing.fileVersionId,
        file_review: fileReview,
        in_file: standing.inFile,
        notes: JSON.stringify(notes),
        revision: (before?.revision ?? 0) + (same ? 0 : 1),
      };
    }), 'recipe_id');
  }

  /** Copies versions into the tables that members read. */
  async publish(recipes: readonly {
    id: string; slug: string; content: RecipeContent;
    reviewedBy: string | null; reviewedOn: string | null;
  }[], foods: ReadonlyMap<string, CatalogFood>): Promise<void> {
    if (recipes.length === 0) {
      return;
    }
    await this.insert('catalog_recipes', recipes.map(({
      id, slug, content, reviewedBy, reviewedOn,
    }) => ({
      id,
      slug,
      name: content.name,
      occasion: content.occasion,
      yield_portions: content.yieldPortions,
      steps: JSON.stringify(content.steps),
      phase: content.phase,
      reviewed_by: reviewedBy,
      reviewed_on: reviewedOn,
      retired: false,
    })), 'id');
    const ids = recipes.map(({ id }) => id);
    await this.query('DELETE FROM catalog_recipe_items WHERE recipe_id IN (:ids)', { ids });
    await this.query('DELETE FROM catalog_recipe_diets WHERE recipe_id IN (:ids)', { ids });
    await this.insert('catalog_recipe_items', recipes.flatMap(({ id, content }) => (
      content.items.map(({ foodName, grams }, index) => ({
        recipe_id: id,
        position: index + 1,
        food_id: foods.get(foodName)!.id,
        food_name: foodName,
        grams,
      }))
    )));
    await this.insert('catalog_recipe_diets', recipes.flatMap(({ id, content }) => (
      content.diets.map((diet) => ({ recipe_id: id, diet_slug: diet }))
    )));
  }

  /** What is not listed any more stays readable by its id. Answers how many were listed. */
  async retireOthers(ids: readonly string[]): Promise<number> {
    const rows = await this.query(
      `UPDATE catalog_recipes SET retired = true
       WHERE retired = false AND id NOT IN (:ids) RETURNING id`,
      { ids },
    );
    return rows.length;
  }

  async catalogIds(): Promise<Set<string>> {
    const rows = await this.query<{ id: string }>('SELECT id FROM catalog_recipes');
    return new Set(rows.map(({ id }) => id));
  }

  replacements(): Promise<MenuReplacement[]> {
    return this.query(
      `SELECT diet_slug AS diet, day_kind AS "dayKind", occasion, recipe_id AS "recipeId",
              refused_recipe_id AS "originalId" FROM diet_menu_replacements`,
    );
  }

  menus(): Promise<MenuSlot[]> {
    return this.query(
      `SELECT m.diet_slug AS diet, m.day_kind AS "dayKind", m.occasion,
              m.recipe_id AS "recipeId", p.refused_recipe_id AS "originalId"
       FROM diet_menus m
       LEFT JOIN diet_menu_replacements p ON p.diet_slug = m.diet_slug
         AND p.day_kind = m.day_kind AND p.occasion = m.occasion AND p.recipe_id = m.recipe_id
       ORDER BY m.diet_slug, m.day_kind, m.occasion`,
    );
  }

  /**
   * The menus of the file, with the dishes that operators chose. A choice stays while its day
   * cannot be offered, so the day comes back with it (037/FR-011).
   */
  async replaceMenus(
    slots: readonly MenuSlot[],
    choices: readonly MenuReplacement[],
  ): Promise<void> {
    await this.query('DELETE FROM diet_menus');
    await this.query('DELETE FROM diet_menu_replacements');
    await this.#insertSlots(slots, choices);
  }

  async saveSlots(slots: readonly MenuSlot[]): Promise<void> {
    await slots.reduce(async (earlier, { diet, dayKind, occasion }) => {
      await earlier;
      const place = 'diet_slug = :diet AND day_kind = :dayKind AND occasion = :occasion';
      const at = { diet, dayKind, occasion };
      await this.query(`DELETE FROM diet_menu_replacements WHERE ${place}`, at);
      await this.query(`DELETE FROM diet_menus WHERE ${place}`, at);
    }, Promise.resolve());
    await this.#insertSlots(slots, slots.filter(RecipeTables.#replaces));
  }

  static #replaces(slot: MenuSlot): slot is MenuReplacement {
    return slot.originalId !== null;
  }

  async #insertSlots(
    slots: readonly MenuSlot[],
    choices: readonly MenuReplacement[],
  ): Promise<void> {
    const place = ({ diet, dayKind, occasion }: MenuSlot) => ({
      diet_slug: diet, day_kind: dayKind, occasion,
    });
    await this.insert('diet_menus', slots.map((slot) => ({
      ...place(slot), recipe_id: slot.recipeId,
    })));
    await this.insert('diet_menu_replacements', choices.map((slot) => ({
      ...place(slot), refused_recipe_id: slot.originalId, recipe_id: slot.recipeId,
    })));
  }

  /** Every row has the columns of the first one. `key` updates or keeps the row already there. */
  async insert(
    table: string,
    rows: readonly Row[],
    key?: string,
    twice: 'update' | 'keep' = 'update',
  ): Promise<void> {
    const columns = Object.keys(rows[0] ?? {});
    const update = columns.filter((column) => column !== key)
      .map((column) => `${column} = EXCLUDED.${column}`);
    const action = twice === 'keep' ? 'NOTHING' : `UPDATE SET ${update.join(', ')}`;
    const conflict = key === undefined ? '' : `ON CONFLICT (${key}) DO ${action}`;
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
      await this.query(
        `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${values.join(', ')} ${conflict}`,
        replacements,
      );
    }
  }
}
