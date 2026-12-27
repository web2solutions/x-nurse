import { randomUUID } from 'node:crypto';
import type {
  LastDecision, RecipeBook, RecipeChange, RecipeHistoryEntry, RecipeReviewStore,
} from '@x-nurse/application';
import {
  sanitizeAuditEvent, type AuditRow, type DietLimits, type RecipeContent,
} from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import PostgresAuditStore from './postgres-audit-store';
import RecipeTables, { type StoredReview } from './recipe-tables';
import RecipeVersion from './recipe-version';

const idOfVersion = (recipeId: string, content: RecipeContent): string => (
  RecipeVersion.of(recipeId, content).id
);

/** The review of the catalog recipes, read and written as the operator role (037). */
export default class PostgresRecipeReviewStore implements RecipeReviewStore {
  readonly #sequelize: Sequelize;

  readonly #audit: PostgresAuditStore;

  readonly versionId = idOfVersion;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
    this.#audit = new PostgresAuditStore(sequelize);
  }

  audit(row: AuditRow): Promise<void> {
    return this.#audit.audit(row);
  }

  book(): Promise<RecipeBook> {
    return this.#asOperator(async (tables) => (
      PostgresRecipeReviewStore.#book(tables, await tables.reviews())
    ));
  }

  history(recipeId: string): Promise<RecipeHistoryEntry[]> {
    return this.#asOperator(async (tables) => {
      const rows = await tables.query<Omit<RecipeHistoryEntry, 'at'> & { at: Date | string }>(
        `SELECT * FROM (
           SELECT d.id, d.decision AS kind, d.decided_at AS at, o.email AS operator, d.note,
                  d.version_id AS "versionId", d.revision AS place,
                  EXISTS (SELECT 1 FROM recipe_decisions u WHERE u.undoes = d.id) AS undone
           FROM recipe_decisions d JOIN operators o ON o.id = d.operator_id
           WHERE d.recipe_id = :recipeId
           UNION ALL
           SELECT v.id, CASE WHEN v.written_by IS NULL THEN 'arrived' ELSE 'written' END,
                  v.first_seen_at, o.email, NULL, v.id, 0, false
           FROM recipe_versions v LEFT JOIN operators o ON o.id = v.written_by
           WHERE v.recipe_id = :recipeId
         ) h ORDER BY h.at DESC, h.place DESC`,
        { recipeId },
      );
      return rows.map(({
        id, kind, at, operator, note, versionId, undone,
      }) => ({
        id, kind, at: new Date(at), operator, note, versionId, undone,
      }));
    });
  }

  change<T>(
    recipeId: string,
    work: (book: RecipeBook, last: LastDecision | null) => { result: T; change?: RecipeChange },
  ): Promise<T> {
    return this.#asOperator(async (tables) => {
      await tables.lock();
      const reviews = await tables.reviews();
      const [last] = await tables.query<Omit<LastDecision, 'before' | 'at'> & {
        before: string; at: Date | string;
      }>(
        `SELECT id, decision, operator_id AS "operatorId", revision, before::text AS before,
                decided_at AS at
         FROM recipe_decisions WHERE recipe_id = :recipeId ORDER BY revision DESC LIMIT 1`,
        { recipeId },
      );
      const { result, change } = work(
        await PostgresRecipeReviewStore.#book(tables, reviews),
        last === undefined
          ? null : {
            ...last,
            at: new Date(last.at),
            before: JSON.parse(last.before) as LastDecision['before'],
          },
      );
      if (change !== undefined) {
        await PostgresRecipeReviewStore.#write(tables, reviews.get(recipeId)!, change);
      }
      return result;
    });
  }

  static async #book(
    tables: RecipeTables,
    reviews: ReadonlyMap<string, StoredReview>,
  ): Promise<RecipeBook> {
    const diets = await tables.query<{ slug: string; name: string; limits: string | null }>(
      'SELECT slug, name, limits::text AS limits FROM diet_pages ORDER BY sort',
    );
    return {
      recipes: [...reviews.values()],
      foods: await tables.foods(),
      diets: diets.map(({ slug, name, limits }) => ({
        slug,
        name,
        limits: limits === null
          ? null : { slug, ...JSON.parse(limits) as Omit<DietLimits, 'slug'> },
      })),
      menus: await tables.menus(),
    };
  }

  static async #write(
    tables: RecipeTables,
    stored: StoredReview,
    change: RecipeChange,
  ): Promise<void> {
    const {
      recipe, after, written, decision, operatorId, at,
    } = change;
    if (written !== null) {
      await tables.addVersions([{ recipeId: recipe.id, content: written, writtenBy: operatorId }]);
    }
    await tables.saveReviews([{ ...stored, standing: after.standing, before: stored }]);
    // A decision that keeps the state is a change too: the next one must have read it.
    await tables.query(
      'UPDATE recipe_reviews SET revision = :revision WHERE recipe_id = :id',
      { id: recipe.id, revision: recipe.revision + 1 },
    );
    const shown = after.standing.shownVersionId;
    if (shown === null) {
      await tables.query('UPDATE catalog_recipes SET retired = true WHERE id = :id', recipe);
    } else if (shown !== recipe.standing.shownVersionId) {
      const [version] = await tables.query<{ content: string }>(
        'SELECT content::text AS content FROM recipe_versions WHERE id = :shown',
        { shown },
      );
      await tables.publish([{
        id: recipe.id,
        slug: recipe.slug,
        content: JSON.parse(version!.content) as RecipeContent,
        reviewedBy: null,
        reviewedOn: null,
      }], await tables.foods(true));
    }
    await tables.saveSlots(after.menus);
    if (decision !== null) {
      await tables.query(
        `INSERT INTO recipe_decisions (id, recipe_id, version_id, decision, note, operator_id,
           decided_at, revision, undoes, before)
         VALUES (:id, :recipeId, :versionId, :kind, :note, :operatorId, :at, :revision,
           CAST(:undoes AS uuid), CAST(:before AS jsonb))`,
        {
          ...decision,
          recipeId: recipe.id,
          operatorId,
          at,
          revision: recipe.revision + 1,
          before: JSON.stringify(change.before),
        },
      );
    }
    await PostgresRecipeReviewStore.#writeAudit(tables, change);
  }

  static async #writeAudit(tables: RecipeTables, { audit }: RecipeChange): Promise<void> {
    const correlationId = randomUUID();
    await audit.reduce(async (earlier, row) => {
      await earlier;
      const event = sanitizeAuditEvent({ ...row, id: randomUUID(), correlationId });
      await tables.query(
        `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
           after_values, occurred_at, origin, result, correlation_id)
         VALUES (:id, :operatorId, :roles, :action, :target, :before, :after, :at, :from, :result,
           :correlationId)`,
        {
          ...event,
          roles: JSON.stringify(event.roles),
          before: JSON.stringify(event.before),
          after: JSON.stringify(event.after),
        },
      );
    }, Promise.resolve());
  }

  #asOperator<T>(work: (tables: RecipeTables) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(new RecipeTables(this.#sequelize, transaction));
    });
  }
}
