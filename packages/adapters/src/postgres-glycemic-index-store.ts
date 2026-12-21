import type { Sequelize } from 'sequelize';

export type GlycemicIndexWrite = {
  sourceId: string;
  glycemicIndex: number;
  source: string;
};

/** Writes a published glycemic index on a food. The public read never returns the source. */
export default class PostgresGlycemicIndexStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly GlycemicIndexWrite[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `UPDATE foods AS f
         SET glycemic_index = v.glycemic_index,
             glycemic_source = v.source
         FROM unnest(
           ARRAY[:sourceIds]::text[],
           ARRAY[:values]::numeric[],
           ARRAY[:sources]::text[]
         ) AS v(source_id, glycemic_index, source)
         JOIN food_source_ids AS s ON s.source_id = v.source_id
         WHERE f.id = s.food_id`,
        {
          replacements: {
            sourceIds: rows.map((row) => row.sourceId),
            values: rows.map((row) => row.glycemicIndex),
            sources: rows.map((row) => row.source),
          },
          transaction,
        },
      );
    });
  }
}
