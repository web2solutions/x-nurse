import type { Sequelize } from 'sequelize';

export type PharmacopoeiaName = {
  sourceId: string;
  slug: string;
  scientificName: string;
  source: string;
};

/** Writes a sourced scientific name. The public read never returns the source. */
export default class PostgresPharmacopoeiaStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async apply(rows: readonly PharmacopoeiaName[]): Promise<void> {
    await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await rows.reduce(async (previous, row) => {
        await previous;
        await this.#sequelize.query(
          `UPDATE foods SET scientific_name = :scientificName,
             scientific_name_source = :source
           WHERE id IN (
             SELECT food_id FROM food_source_ids WHERE source_id = :sourceId
           )`,
          { replacements: row, transaction },
        );
        await this.#sequelize.query(
          `UPDATE products SET scientific_name = :scientificName,
             scientific_name_source = :source
           WHERE slug = :slug`,
          { replacements: row, transaction },
        );
      }, Promise.resolve());
    });
  }
}
