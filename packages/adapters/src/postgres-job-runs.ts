import type { Sequelize, Transaction } from 'sequelize';

export type JobRunRow = {
  id: string;
  job: string;
  startedAt: Date;
  finishedAt: Date;
  affected: number;
};

/** One row per scheduled job run (002/plan); written as the app_job role. */
export default class PostgresJobRuns {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async record(row: JobRunRow): Promise<void> {
    await this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_job', { transaction });
      await this.#sequelize.query(
        `INSERT INTO scheduled_runs (id, job, started_at, finished_at, affected)
         VALUES (:id, :job, :startedAt, :finishedAt, :affected)`,
        { replacements: { ...row }, transaction },
      );
    });
  }
}
