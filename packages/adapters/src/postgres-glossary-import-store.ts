import type { GlossaryImportStore, GlossarySeedTerm } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

/**
 * The glossary import on Postgres (XNU-154, 006/FR-019): drafts land in glossary_terms with
 * origin 'import', written as app_operator. The public never sees them — the RLS policy shows
 * only published entries, and publishing requires the English texts (003/FR-023).
 */
export default class PostgresGlossaryImportStore implements GlossaryImportStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async existing(slugs: string[]): Promise<string[]> {
    if (slugs.length === 0) return [];
    return this.#as(async (transaction) => {
      const [rows] = await this.#sequelize.query(
        'SELECT slug FROM glossary_terms WHERE slug IN (:slugs)',
        { replacements: { slugs }, transaction },
      );
      return (rows as { slug: string }[]).map((row) => row.slug);
    });
  }

  async insertDraft(id: string, term: GlossarySeedTerm, at: Date): Promise<void> {
    await this.#as(async (transaction) => {
      await this.#sequelize.query(
        `INSERT INTO glossary_terms (id, slug, origin, term_pt, definition_pt, created_at, updated_at)
         VALUES (:id, :slug, 'import', :termPt, :definitionPt, :at, :at)
         ON CONFLICT (slug) DO NOTHING`,
        {
          replacements: {
            id, slug: term.slug, termPt: term.termPt, definitionPt: term.definitionPt, at,
          },
          transaction,
        },
      );
    });
  }

  async #as<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(transaction);
    });
  }
}
