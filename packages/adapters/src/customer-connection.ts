import { Sequelize, type Transaction } from 'sequelize';

export default class CustomerConnection {
  private readonly sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.sequelize = sequelize;
  }

  async work<T>(
    groupId: string | null,
    run: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.sequelize.transaction(async (transaction) => {
      if (groupId !== null) {
        await this.sequelize.query(
          'SELECT set_config(\'app.group_id\', :groupId, true)',
          { replacements: { groupId }, transaction },
        );
      }
      await this.sequelize.query('SET LOCAL ROLE app_customer', { transaction });
      return run(transaction);
    });
  }

  async query(
    sql: string,
    replacements: Record<string, unknown>,
    transaction: Transaction,
  ): Promise<Record<string, unknown>[]> {
    const [rows] = await this.sequelize.query(sql, { replacements, transaction });
    if (!Array.isArray(rows)) {
      return [];
    }
    return rows.filter((row): row is Record<string, unknown> => (
      typeof row === 'object' && row !== null && !Array.isArray(row)
    ));
  }
}
