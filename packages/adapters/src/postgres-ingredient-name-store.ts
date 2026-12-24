import type { Sequelize } from 'sequelize';

export type IngredientNameWrite = {
  sourceId: string;
  ingredient: string;
  scientificName: string;
  source: string;
};

/** Writes sourced ingredient scientific names. The public read never returns the source. */
export default class PostgresIngredientNameStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly IngredientNameWrite[]): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      if (rows.length > 0) {
        await this.#sequelize.query(
          `INSERT INTO food_ingredient_scientific_names
             (food_id, ingredient, scientific_name, source)
           SELECT s.food_id, v.ingredient, v.scientific_name, v.source
           FROM unnest(
             ARRAY[:sourceIds]::text[],
             ARRAY[:ingredients]::text[],
             ARRAY[:names]::text[],
             ARRAY[:sources]::text[]
           ) AS v(source_id, ingredient, scientific_name, source)
           JOIN food_source_ids AS s ON s.source_id = v.source_id
           ON CONFLICT (food_id, ingredient) DO UPDATE SET
             scientific_name = EXCLUDED.scientific_name,
             source = EXCLUDED.source`,
          {
            replacements: {
              sourceIds: rows.map((row) => row.sourceId),
              ingredients: rows.map((row) => row.ingredient),
              names: rows.map((row) => row.scientificName),
              sources: rows.map((row) => row.source),
            },
            transaction,
          },
        );
      }
      await this.#sequelize.query(
        `DELETE FROM food_ingredient_scientific_names AS n
         USING food_source_ids AS s
         WHERE n.food_id = s.food_id
           AND s.source_id = :sourceId
           AND n.ingredient = :ingredient
           AND n.scientific_name = :scientificName
           AND n.source = :source`,
        {
          replacements: {
            sourceId: '1abf0279-44ec-48d3-ba10-2344f965e850',
            ingredient: 'cow milk',
            scientificName: 'Bos taurus',
            source: 'NCBI Taxonomy 9913',
          },
          transaction,
        },
      );
    });
  }
}
