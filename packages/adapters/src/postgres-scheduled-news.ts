import type { ScheduledNews } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';

/**
 * News that became visible because its time came, without a write (039/AC-002.3). It looks back to
 * the last run of the job that ended, so a minute in which the job did not run is not lost. A run
 * that an operator starts is written before it works, and must not count itself.
 */
export default class PostgresScheduledNews implements ScheduledNews {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async appeared(now: Date): Promise<boolean> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      const [rows] = await this.#sequelize.query(
        `SELECT 1 FROM publications
          WHERE kind = 'news' AND visible_from <= :now AND visible_from > published_at
            AND visible_from > COALESCE(
              (SELECT max(started_at) FROM scheduled_runs
                WHERE job = 'site-refresh' AND status IN ('succeeded', 'partial')),
              :now::timestamptz - interval '1 day')
          LIMIT 1`,
        { replacements: { now }, transaction },
      );
      return rows.length > 0;
    });
  }
}
