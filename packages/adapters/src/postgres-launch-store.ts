import type { LaunchRecord, LaunchStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

/** The single launch-switch row; everyone reads it, only the operator path writes it. */
export default class PostgresLaunchStore implements LaunchStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async read(): Promise<LaunchRecord | null> {
    const rows = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [found] = await this.#sequelize.query(
        'SELECT launched, changed_at FROM product_launch WHERE id = true',
        { transaction },
      );
      return found as { launched: boolean; changed_at: Date }[];
    });
    const row = rows[0];
    return row ? { launched: row.launched, changedAt: new Date(row.changed_at) } : null;
  }

  async write(record: LaunchRecord): Promise<void> {
    await this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      await this.#sequelize.query(
        `INSERT INTO product_launch (id, launched, changed_at)
         VALUES (true, :launched, :changedAt)
         ON CONFLICT (id) DO UPDATE SET launched = EXCLUDED.launched,
           changed_at = EXCLUDED.changed_at`,
        { replacements: { launched: record.launched, changedAt: record.changedAt }, transaction },
      );
    });
  }
}
