import type { Sequelize } from 'sequelize';

export type ScientificNameWrite = {
  sourceId: string;
  scientificName: string;
  source: string;
};

/** Writes a sourced scientific name on a food. The public read never returns the source. */
export default class PostgresScientificNameStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly ScientificNameWrite[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `UPDATE foods AS f
         SET scientific_name = v.scientific_name,
             scientific_name_source = v.source
         FROM unnest(
           ARRAY[:sourceIds]::text[],
           ARRAY[:names]::text[],
           ARRAY[:sources]::text[]
         ) AS v(source_id, scientific_name, source)
         JOIN food_source_ids AS s ON s.source_id = v.source_id
         WHERE f.id = s.food_id`,
        {
          replacements: {
            sourceIds: rows.map((row) => row.sourceId),
            names: rows.map((row) => row.scientificName),
            sources: rows.map((row) => row.source),
          },
          transaction,
        },
      );
    });
  }
}
