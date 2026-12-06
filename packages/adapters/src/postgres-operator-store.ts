import { randomUUID } from 'node:crypto';
import type {
  OperatorAudit, OperatorRecord, OperatorSessionRecord, OperatorStore,
} from '@x-nurse/application';
import { sanitizeAuditEvent } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

type OperatorRow = {
  id: string;
  email: string;
  password_hash: string;
  roles: string;
  totp_secret_sealed: string | null;
  totp_last_step: string | number | null;
  pending_secret_sealed: string | null;
  pending_expires_at: Date | null;
  disabled_at: Date | null;
};

// Roles come back as one comma-joined string: drivers differ on text[] parsing, and the
// role names are fixed by a CHECK constraint and never contain a comma.
const operatorColumns = `id, email, password_hash, array_to_string(roles, ',') AS roles,
  totp_secret_sealed, totp_last_step, pending_secret_sealed, pending_expires_at, disabled_at FROM operators`;

/** Operators, their sessions, and their audit rows on Postgres, always as app_auth. */
export default class PostgresOperatorStore implements OperatorStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  findByEmail(email: string): Promise<OperatorRecord | null> {
    return this.#operator('email = :value', email);
  }

  findByPendingTicket(ticketHash: string): Promise<OperatorRecord | null> {
    return this.#operator('pending_ticket_hash = :value', ticketHash);
  }

  findById(id: string): Promise<OperatorRecord | null> {
    return this.#operator('id = :value', id);
  }

  async savePending(
    operatorId: string,
    secretSealed: string,
    ticketHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.#run(
      `UPDATE operators SET pending_secret_sealed = :secretSealed,
         pending_ticket_hash = :ticketHash, pending_expires_at = :expiresAt
       WHERE id = :operatorId`,
      {
        operatorId, secretSealed, ticketHash, expiresAt,
      },
    );
  }

  async enroll(operatorId: string, secretSealed: string, step: number): Promise<void> {
    await this.#run(
      `UPDATE operators SET totp_secret_sealed = :secretSealed, totp_last_step = :step,
         pending_secret_sealed = NULL, pending_ticket_hash = NULL, pending_expires_at = NULL
       WHERE id = :operatorId`,
      { operatorId, secretSealed, step },
    );
  }

  async useStep(operatorId: string, step: number): Promise<boolean> {
    const rows = await this.#run(
      `UPDATE operators SET totp_last_step = :step
       WHERE id = :operatorId AND (totp_last_step IS NULL OR totp_last_step < :step)
       RETURNING id`,
      { operatorId, step },
    );
    return rows.length === 1;
  }

  async createSession(tokenHash: string, operatorId: string, now: Date): Promise<void> {
    await this.#run(
      `INSERT INTO operator_sessions (token_hash, operator_id, created_at, last_used_at)
       VALUES (:tokenHash, :operatorId, :now, :now)`,
      { tokenHash, operatorId, now },
    );
  }

  async findSession(tokenHash: string): Promise<OperatorSessionRecord | null> {
    const rows = await this.#run(
      'SELECT operator_id, last_used_at, ended_at FROM operator_sessions WHERE token_hash = :tokenHash',
      { tokenHash },
    ) as { operator_id: string; last_used_at: Date; ended_at: Date | null }[];
    const row = rows[0];
    return row ? {
      operatorId: row.operator_id,
      lastUsedAt: new Date(row.last_used_at),
      ended: row.ended_at !== null,
    } : null;
  }

  async touchSession(tokenHash: string, now: Date): Promise<void> {
    await this.#run(
      'UPDATE operator_sessions SET last_used_at = :now WHERE token_hash = :tokenHash AND ended_at IS NULL',
      { tokenHash, now },
    );
  }

  async endSession(tokenHash: string, now: Date): Promise<void> {
    await this.#run(
      'UPDATE operator_sessions SET ended_at = COALESCE(ended_at, :now) WHERE token_hash = :tokenHash',
      { tokenHash, now },
    );
  }

  async audit(entry: OperatorAudit): Promise<void> {
    const event = sanitizeAuditEvent({
      id: randomUUID(),
      operatorId: entry.operatorId,
      roles: entry.roles,
      action: entry.action,
      target: entry.operatorId,
      before: null,
      after: null,
      at: entry.at,
      from: entry.origin,
      result: entry.result,
      correlationId: randomUUID(),
    });
    await this.#run(
      `INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
         after_values, occurred_at, origin, result, correlation_id)
       VALUES (:id, :operatorId, :roles, :action, :target, NULL, NULL, :at, :from, :result,
         :correlationId)`,
      { ...event, roles: JSON.stringify(event.roles) },
    );
  }

  async #operator(where: string, value: string): Promise<OperatorRecord | null> {
    const rows = await this.#run(`SELECT ${operatorColumns} WHERE ${where}`, { value }) as OperatorRow[];
    const row = rows[0];
    return row ? {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      roles: row.roles.split(','),
      totpSecretSealed: row.totp_secret_sealed,
      totpLastStep: row.totp_last_step === null ? null : Number(row.totp_last_step),
      pendingSecretSealed: row.pending_secret_sealed,
      pendingExpiresAt: row.pending_expires_at ? new Date(row.pending_expires_at) : null,
      disabled: row.disabled_at !== null,
    } : null;
  }

  #run(sql: string, replacements: Record<string, unknown>): Promise<unknown[]> {
    return this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
      return rows as unknown[];
    });
  }
}
