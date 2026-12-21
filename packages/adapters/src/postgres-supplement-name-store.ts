import type { Sequelize } from 'sequelize';

export type SupplementNameWrite = {
  slug: string;
  scientificName: string;
  source: string;
};

/** Writes a sourced scientific name on a supplement. The public read never returns the source. */
export default class PostgresSupplementNameStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly SupplementNameWrite[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `UPDATE products AS p
         SET scientific_name = v.scientific_name,
             scientific_name_source = v.source
         FROM unnest(
           ARRAY[:slugs]::text[],
           ARRAY[:names]::text[],
           ARRAY[:sources]::text[]
         ) AS v(slug, scientific_name, source)
         WHERE p.slug = v.slug
           AND p.last_operator_edit_at IS NULL
           AND p.content_origin <> 'operator'
           AND p.lifecycle <> 'archived'`,
        {
          replacements: {
            slugs: rows.map((row) => row.slug),
            names: rows.map((row) => row.scientificName),
            sources: rows.map((row) => row.source),
          },
          transaction,
        },
      );
    });
  }
}
