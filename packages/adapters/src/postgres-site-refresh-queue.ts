import type { SiteRefreshQueueItem, SiteRefreshQueueStore, IdSource } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type QueueRow = {
  scope: string;
  status: 'pending' | 'succeeded';
  attempts: number | string;
  last_error: string | null;
  updated_at: Date | string;
  succeeded_at: Date | string | null;
};

/**
 * The site refresh queue on Postgres (002/FR-024). The publish path writes as app_operator, the
 * retry sweep as app_job; the role is fixed per instance because the two run in different
 * contexts. One pending row per scope: a repeated failure re-arms the same row.
 */
export default class PostgresSiteRefreshQueue implements SiteRefreshQueueStore {
  readonly #sequelize: Sequelize;

  readonly #role: 'app_operator' | 'app_job';

  readonly #ids: IdSource;

  constructor(sequelize: Sequelize, role: 'app_operator' | 'app_job', ids: IdSource) {
    this.#sequelize = sequelize;
    this.#role = role;
    this.#ids = ids;
  }

  async enqueue(scope: string, error: string, at: Date): Promise<void> {
    await this.#as((transaction) => this.#sequelize.query(
      `INSERT INTO site_refresh_queue (id, scope, status, attempts, last_error, created_at, updated_at)
       VALUES (:id, :scope, 'pending', 1, :error, :at, :at)
       ON CONFLICT (scope) WHERE status = 'pending'
       DO UPDATE SET attempts = site_refresh_queue.attempts + 1,
                     last_error = EXCLUDED.last_error,
                     updated_at = EXCLUDED.updated_at`,
      {
        replacements: {
          id: this.#ids.next(), scope, error, at,
        },
        transaction,
      },
    ));
  }

  pending(): Promise<SiteRefreshQueueItem[]> {
    return this.#as(async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT scope, status, attempts, last_error, updated_at, succeeded_at
           FROM site_refresh_queue WHERE status = 'pending' ORDER BY updated_at ASC`,
        { transaction },
      );
      return (rows as QueueRow[]).map((row) => PostgresSiteRefreshQueue.#item(row));
    });
  }

  async markSucceeded(scope: string, at: Date): Promise<void> {
    await this.#as((transaction) => this.#sequelize.query(
      `UPDATE site_refresh_queue
          SET status = 'succeeded', succeeded_at = :at, updated_at = :at, last_error = NULL
        WHERE scope = :scope AND status = 'pending'`,
      { replacements: { scope, at }, transaction },
    ));
  }

  async markAttemptFailed(scope: string, error: string, at: Date): Promise<void> {
    await this.#as((transaction) => this.#sequelize.query(
      `UPDATE site_refresh_queue
          SET attempts = attempts + 1, last_error = :error, updated_at = :at
        WHERE scope = :scope AND status = 'pending'`,
      { replacements: { scope, error, at }, transaction },
    ));
  }

  async latest(): Promise<SiteRefreshQueueItem | null> {
    const rows = await this.#as(async (transaction) => {
      const [found] = await this.#sequelize.query(
        `SELECT scope, status, attempts, last_error, updated_at, succeeded_at
           FROM site_refresh_queue ORDER BY updated_at DESC LIMIT 1`,
        { transaction },
      );
      return found as QueueRow[];
    });
    return rows[0] ? PostgresSiteRefreshQueue.#item(rows[0]) : null;
  }

  async #as<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${this.#role}`, { transaction });
      return work(transaction);
    });
  }

  static #item(row: QueueRow): SiteRefreshQueueItem {
    return {
      scope: row.scope,
      status: row.status,
      attempts: Number(row.attempts),
      lastError: row.last_error,
      updatedAt: new Date(row.updated_at),
      succeededAt: row.succeeded_at === null ? null : new Date(row.succeeded_at),
    };
  }
}
