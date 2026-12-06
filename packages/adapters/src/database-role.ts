import type { Sequelize } from 'sequelize';

function elevated(value: unknown): boolean {
  return value === true || value === 't' || value === 'true' || value === 1 || value === '1';
}

export default class DatabaseRole {
  private readonly sequelize: Pick<Sequelize, 'query'>;

  constructor(sequelize: Pick<Sequelize, 'query'>) {
    this.sequelize = sequelize;
  }

  async assertCustomerRole(): Promise<void> {
    const [rows] = await this.sequelize.query(
      `SELECT current_user AS role_name, r.rolsuper AS rolsuper, r.rolbypassrls AS rolbypassrls
       FROM pg_roles AS r
       WHERE r.rolname = current_user`,
    );
    const list = Array.isArray(rows) ? rows : [];
    const row = list[0];
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new Error('Database role is missing');
    }
    const record = Object.fromEntries(Object.entries(row));
    if (record.role_name !== 'app_customer'
      || elevated(record.rolsuper)
      || elevated(record.rolbypassrls)) {
      throw new Error('API database role must be app_customer without bypass');
    }
  }
}
