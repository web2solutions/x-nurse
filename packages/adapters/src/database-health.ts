import type { Sequelize } from 'sequelize';

/** `unmigrated`: Postgres answers but no migration has been applied yet. */
export type DatabaseStatus = { database: 'ok' | 'unmigrated' | 'unavailable' };

/** Reports whether the API reaches a migrated Postgres. */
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
        return { database: 'unmigrated' };
      }
      const [rows] = await this.#sequelize.query('SELECT 1 FROM "SequelizeMeta" LIMIT 1');
      return { database: rows.length > 0 ? 'ok' : 'unmigrated' };
    } catch {
      // Expected: the check says it, its answer is a 503, and its trace has the step that failed.
      return { database: 'unavailable' };
    }
  }
}
