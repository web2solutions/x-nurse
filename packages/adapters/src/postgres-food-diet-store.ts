import type { Sequelize } from 'sequelize';

export type FoodDietWrite = {
  sourceId: string;
  diets: readonly string[];
};

/** Writes the reviewed diets of each food. A food left out of the review has none (023/FR-004). */
export default class PostgresFoodDietStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly FoodDietWrite[]): Promise<void> {
    if (rows.length === 0) return;
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `WITH reviewed AS (
           SELECT s.food_id,
                  ARRAY(SELECT jsonb_array_elements_text(v.diets)) AS diets
           FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS v("sourceId" text, diets jsonb)
           JOIN food_source_ids s ON s.source_id = v."sourceId"
         ), next AS (
           SELECT f.id, r.diets FROM foods f LEFT JOIN reviewed r ON r.food_id = f.id
         )
         UPDATE foods AS f SET diets = next.diets
         FROM next
         WHERE next.id = f.id AND f.diets IS DISTINCT FROM next.diets`,
        { replacements: { rows: JSON.stringify(rows) }, transaction },
      );
    });
  }
}
