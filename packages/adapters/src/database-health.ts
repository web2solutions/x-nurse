import type { Sequelize } from 'sequelize';

export type DatabaseStatus =
  | { database: 'ok'; migration: string | null }
  | { database: 'unavailable' };

/** Reports whether the API reaches Postgres and which migration it last applied. */
export default class DatabaseHealth {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async check(): Promise<DatabaseStatus> {
    try {
      const [tables] = await this.#sequelize.query(
        'SELECT to_regclass(\'public."SequelizeMeta"\') IS NOT NULL AS migrated',
      );
      if (!(tables as { migrated: boolean }[])[0]?.migrated) {
        return { database: 'ok', migration: null };
      }
      const [rows] = await this.#sequelize.query(
        'SELECT name FROM "SequelizeMeta" ORDER BY name DESC LIMIT 1',
      );
      const latest = (rows as { name: string }[])[0];
      return { database: 'ok', migration: latest ? latest.name : null };
    } catch {
      return { database: 'unavailable' };
    }
  }
}
