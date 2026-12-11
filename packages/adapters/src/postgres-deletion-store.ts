import type {
  DeletionRequest, DeletionState, DeletionStore, NewDeletionRequest,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type RequestRow = {
  id: string;
  account_id: string;
  account_email: string | null;
  state: DeletionState;
  reason: string;
  requested_via: 'app' | 'support';
  requested_by_operator: string | null;
  operator_email: string | null;
  requested_at: Date;
  expires_at: Date;
  confirmed_at: Date | null;
  closed_at: Date | null;
};

const select = `SELECT r.id, r.account_id, r.account_email, r.state, r.reason, r.requested_via,
    r.requested_by_operator, o.email AS operator_email, r.requested_at, r.expires_at,
    r.confirmed_at, r.closed_at
  FROM deletion_requests r LEFT JOIN operators o ON o.id = r.requested_by_operator`;

const at = (value: Date | null): Date | null => (value === null ? null : new Date(value));

/**
 * Deletion requests on Postgres (003/FR-013). Operator work runs as app_operator; the account's
 * confirmation runs as app_auth, which may only move a pending request with its token hash to
 * confirmed. Closing a request clears the e-mail and the token hash.
 */
export default class PostgresDeletionStore implements DeletionStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async accountEmail(accountId: string): Promise<string | null> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      'SELECT email FROM accounts WHERE id = :accountId',
      { accountId },
    )) as { email: string }[];
    return rows[0]?.email ?? null;
  }

  async list(now: Date): Promise<DeletionRequest[]> {
    const rows = await this.#as('app_operator', async (transaction) => {
      await this.#query(
        transaction,
        `UPDATE deletion_requests
            SET state = 'expired', account_email = NULL, token_hash = NULL, closed_at = expires_at
          WHERE state = 'pending_confirmation' AND expires_at <= :now`,
        { now },
      );
      return this.#query(transaction, `${select} ORDER BY r.requested_at DESC LIMIT 200`, {});
    }) as RequestRow[];
    return rows.map(PostgresDeletionStore.#request);
  }

  async find(id: string): Promise<DeletionRequest | null> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `${select} WHERE r.id = :id`,
      { id },
    )) as RequestRow[];
    return rows[0] ? PostgresDeletionStore.#request(rows[0]) : null;
  }

  async create(request: NewDeletionRequest): Promise<'created' | 'open_exists'> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `INSERT INTO deletion_requests (id, account_id, account_email, reason, requested_by_operator,
         requested_via, token_hash, requested_at, expires_at)
       VALUES (:id, :accountId, :accountEmail, :reason, :operatorId, 'support', :tokenHash,
         :requestedAt, :expiresAt)
       ON CONFLICT (account_id) WHERE state IN ('pending_confirmation', 'confirmed') DO NOTHING
       RETURNING id`,
      { ...request },
    ));
    return rows.length === 1 ? 'created' : 'open_exists';
  }

  async confirm(tokenHash: string, now: Date): Promise<boolean> {
    const rows = await this.#as('app_auth', (transaction) => this.#query(
      transaction,
      `UPDATE deletion_requests SET state = 'confirmed', confirmed_at = :now
        WHERE token_hash = :tokenHash AND state = 'pending_confirmation' AND :now < expires_at
        RETURNING id`,
      { tokenHash, now },
    ));
    return rows.length === 1;
  }

  async close(
    id: string,
    state: 'completed' | 'cancelled',
    operatorId: string,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.#as('app_operator', (transaction) => this.#query(
      transaction,
      `UPDATE deletion_requests
          SET state = :state, closed_at = :now, closed_by = :operatorId, account_email = NULL,
              token_hash = NULL
        WHERE id = :id AND state IN ('pending_confirmation', 'confirmed')
        RETURNING id`,
      {
        id, state, now, operatorId,
      },
    ));
    return rows.length === 1;
  }

  async #as<T>(role: 'app_operator' | 'app_auth', work: (transaction: Transaction) => Promise<T>) {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query(`SET LOCAL ROLE ${role}`, { transaction });
      return work(transaction);
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #request(row: RequestRow): DeletionRequest {
    return {
      id: row.id,
      accountId: row.account_id,
      accountEmail: row.account_email,
      state: row.state,
      reason: row.reason,
      requestedVia: row.requested_via,
      requestedByOperator: row.requested_by_operator,
      requestedByOperatorEmail: row.operator_email,
      requestedAt: new Date(row.requested_at),
      expiresAt: new Date(row.expires_at),
      confirmedAt: at(row.confirmed_at),
      closedAt: at(row.closed_at),
    };
  }
}
