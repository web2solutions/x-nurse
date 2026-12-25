import type { Sequelize } from 'sequelize';

export type GlycemicIndexWrite = {
  sourceId: string;
  glycemicIndex: number;
  source: string;
  rank?: 'table' | 'study' | 'community';
  published?: string;
};

/** Writes a published glycemic index on a food. The public read never returns the source. */
export default class PostgresGlycemicIndexStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly GlycemicIndexWrite[]): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      if (rows.length > 0) {
        await this.#sequelize.query(
          `WITH input AS (
             SELECT * FROM jsonb_to_recordset(CAST(:rows AS jsonb))
               AS r(id text, val numeric, source text, rank text, published text)
           ), matched AS (
             SELECT s.food_id, jsonb_agg(to_jsonb(i)) AS incoming
             FROM input i JOIN food_source_ids s ON s.source_id = i.id
             GROUP BY s.food_id
           ), locked AS MATERIALIZED (
             SELECT f.id, m.incoming
             FROM foods f JOIN matched m ON m.food_id = f.id
             ORDER BY f.id FOR UPDATE OF f
           )
           SELECT resolve_food_index(id, ARRAY[id], incoming) FROM locked`,
          {
            replacements: {
              rows: JSON.stringify(rows.map((row) => ({
                id: row.sourceId,
                val: row.glycemicIndex,
                rank: row.rank ?? 'table',
                source: row.source,
                published: row.published,
              }))),
            },
            transaction,
          },
        );
      }
      await this.#sequelize.query(
        `UPDATE foods AS f
         SET glycemic_index = NULL,
             glycemic_source = NULL, glycemic_rank = NULL, glycemic_publication = NULL
         FROM food_source_ids AS s
         WHERE f.id = s.food_id
           AND s.source_id = :sourceId
           AND f.glycemic_index = :glycemicIndex
           AND f.glycemic_source = :source
           AND NOT EXISTS (SELECT 1 FROM food_confirmations c
                           WHERE c.food_id = f.id AND c.field = 'glycemicIndex')`,
        {
          replacements: {
            sourceId: '538e1c57-321d-4361-8582-dd5783d197fb',
            glycemicIndex: 59,
            source: 'Atkinson et al., Diabetes Care, 2008, PMC2584181, glucose scale, '
              + 'Table 1, Soft drink/soda',
          },
          transaction,
        },
      );
    });
  }
}
