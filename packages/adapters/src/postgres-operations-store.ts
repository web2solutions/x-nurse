import type {
  ExchangeRate, OperationsStore, RunStatus, ScheduledRun,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type RunRow = {
  id: string; job: string; status: RunStatus; started_at: Date | string;
  finished_at: Date | string | null; affected: number | string; failures: number | string;
  error: string | null; triggered_by_email: string | null;
};

type RateRow = {
  effective_hour: Date | string; source: 'automatic' | 'manual'; rate: string | number;
  reason: string | null; recorded_at: Date | string;
};

/**
 * Scheduled runs and exchange rates on Postgres (003/FR-019, FR-020): the operator reads both
 * and records manual rates and re-runs as app_operator; a re-run's own row is written as app_job,
 * the role every scheduled job writes with.
 */
export default class PostgresOperationsStore implements OperationsStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  runs(jobs: readonly string[], perJob: number): Promise<ScheduledRun[]> {
    if (jobs.length === 0) {
      return Promise.resolve([]);
    }
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT * FROM (
           SELECT r.id, r.job, r.status, r.started_at, r.finished_at, r.affected, r.failures,
                  r.error, o.email AS triggered_by_email,
                  row_number() OVER (PARTITION BY r.job ORDER BY r.started_at DESC) AS position
             FROM scheduled_runs r LEFT JOIN operators o ON o.id = r.triggered_by
            WHERE r.job IN (:jobs)
         ) ranked
         WHERE position <= :perJob ORDER BY started_at DESC`,
        { replacements: { jobs: [...jobs], perJob }, transaction },
      );
      return (rows as RunRow[]).map((row) => ({
        id: row.id,
        job: row.job,
        status: row.status,
        startedAt: new Date(row.started_at),
        finishedAt: row.finished_at === null ? null : new Date(row.finished_at),
        affected: Number(row.affected),
        failures: Number(row.failures),
        error: row.error,
        triggeredByEmail: row.triggered_by_email,
      }));
    });
  }

  async start(run: { id: string; job: string; at: Date; by: string }): Promise<void> {
    await this.#as('app_job', (transaction) => this.#sequelize.query(
      `INSERT INTO scheduled_runs (id, job, started_at, finished_at, status, triggered_by)
       VALUES (:id, :job, :at, NULL, 'running', :by)`,
      { replacements: run, transaction },
    ));
  }

  async finish(id: string, result: {
    at: Date; status: RunStatus; affected: number; failures: number; error: string | null;
  }): Promise<void> {
    await this.#as('app_job', (transaction) => this.#sequelize.query(
      `UPDATE scheduled_runs
          SET finished_at = :at, status = :status, affected = :affected, failures = :failures,
              error = :error
        WHERE id = :id`,
      { replacements: { ...result, id }, transaction },
    ));
  }

  rates(limit: number): Promise<ExchangeRate[]> {
    return this.#as('app_operator', async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT effective_hour, source, rate, reason, recorded_at FROM exchange_rates
          ORDER BY effective_hour DESC, source DESC LIMIT :limit`,
        { replacements: { limit }, transaction },
      );
      return (rows as RateRow[]).map((row) => ({
        effectiveHour: new Date(row.effective_hour),
        source: row.source,
        rate: Number(row.rate),
        reason: row.reason,
        recordedAt: new Date(row.recorded_at),
      }));
    });
  }

  async saveManualRate(rate: {
    effectiveHour: Date; rate: number; reason: string; at: Date;
  }): Promise<void> {
    await this.#as('app_operator', (transaction) => this.#sequelize.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, reason, recorded_at)
       VALUES (:effectiveHour, 'manual', :rate, :reason, :at)
       ON CONFLICT (effective_hour, source)
       DO UPDATE SET rate = EXCLUDED.rate, reason = EXCLUDED.reason, recorded_at = EXCLUDED.recorded_at`,
      { replacements: rate, transaction },
    ));
  }

  async saveAutomaticRate(rate: {
    effectiveHour: Date; rate: number; at: Date;
  }): Promise<void> {
    await this.#as('app_job', (transaction) => this.#sequelize.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, recorded_at)
       VALUES (:effectiveHour, 'automatic', :rate, :at)
       ON CONFLICT (effective_hour, source)
       DO UPDATE SET rate = EXCLUDED.rate, recorded_at = EXCLUDED.recorded_at`,
      { replacements: rate, transaction },
    ));
  }

  async #as<T>(
    role: 'app_operator' | 'app_job',
    work: (transaction: Transaction) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }
}
