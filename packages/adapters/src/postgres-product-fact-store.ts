import type { Sequelize } from 'sequelize';

/** One fact of a product, with the public source that says it. */
export type ProductFact = {
  field: string;
  value: string;
  sourceTitle: string;
  sourceUrl: string;
};

/** The sourced facts of the products (023/FR-018, decision 0050). */
export default class PostgresProductFactStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** The facts of one published product; none for any other. */
  published(slug: string): Promise<ProductFact[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [rows] = await this.#sequelize.query(
        `SELECT f.field, f.value, f.source_title AS "sourceTitle", f.source_url AS "sourceUrl"
           FROM product_facts f
          WHERE f.product_slug = :slug
            AND EXISTS (SELECT 1 FROM products p WHERE p.slug = f.product_slug)
          ORDER BY f.field`,
        { replacements: { slug }, transaction },
      );
      return rows as ProductFact[];
    });
  }

  /** Makes the stored rows equal to the committed ones, in one transaction. */
  async apply(facts: readonly (ProductFact & { productSlug: string })[]): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query('DELETE FROM product_facts', { transaction });
      await this.#sequelize.query(
        `INSERT INTO product_facts (product_slug, field, value, source_title, source_url)
         SELECT v."productSlug", v.field, v.value, v."sourceTitle", v."sourceUrl"
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v(
             "productSlug" text, field text, value text, "sourceTitle" text, "sourceUrl" text)`,
        { replacements: { rows: JSON.stringify(facts) }, transaction },
      );
    });
  }
}
