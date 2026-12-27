import { randomUUID } from 'node:crypto';
import type {
  FactorRemoval, OperatorAudit, OperatorChange, OperatorDirectory, OperatorListing, OperatorRecord,
  OperatorSessionRecord, OperatorStore,
} from '@x-nurse/application';
import { OperatorPolicy, sanitizeAuditEvent } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';

type OperatorRow = {
  id: string;
  email: string;
  password_hash: string | null;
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

type ListingRow = {
  id: string;
  email: string;
  roles: string;
  has_password: boolean;
  has_second_factor: boolean;
  disabled_at: Date | null;
  created_at: Date;
  invite_expires_at: Date | null;
};

const listingColumns = `id, email, array_to_string(roles, ',') AS roles,
  password_hash IS NOT NULL AS has_password, totp_secret_sealed IS NOT NULL AS has_second_factor,
  disabled_at, created_at, invite_expires_at FROM operators`;

/** The trigger of migration 20261211100000 refuses to remove the last active super admin. */
function lastSuperAdmin(error: unknown): boolean {
  const cause = (error as { parent?: { message?: string }; message?: string });
  return `${cause.parent?.message ?? ''} ${cause.message ?? ''}`.includes('last_super_admin');
}

/** Operators, their sessions, and their audit rows on Postgres, always as app_auth. */
export default class PostgresOperatorStore implements OperatorStore, OperatorDirectory {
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

  async enroll(input: Parameters<OperatorStore['enroll']>[0]): Promise<boolean> {
    const rows = await this.#run(
      `WITH enrolled AS (
         UPDATE operators SET totp_secret_sealed = :secretSealed, totp_last_step = :step,
           pending_secret_sealed = NULL, pending_ticket_hash = NULL, pending_expires_at = NULL
         WHERE id = :operatorId AND disabled_at IS NULL AND totp_secret_sealed IS NULL
           AND pending_ticket_hash = :ticketHash AND pending_secret_sealed = :secretSealed
           AND pending_expires_at > :now RETURNING id
       ), ended AS (
         UPDATE operator_sessions SET ended_at = :now
         WHERE operator_id IN (SELECT id FROM enrolled) AND ended_at IS NULL
       )
       SELECT id FROM enrolled`,
      input,
      input.operatorId,
    );
    return rows.length === 1;
  }

  /** 002/FR-030. Serialize session creation with removal and commit the audit together. */
  async removeFactor(input: FactorRemoval): Promise<boolean> {
    const rows = await this.#run(
      `WITH actor AS (
         SELECT operator_id FROM operator_sessions
          WHERE token_hash = :tokenHash AND operator_id = :operatorId AND ended_at IS NULL
            AND last_used_at > :cutoff FOR UPDATE
       ), changed AS (
         UPDATE operators SET totp_secret_sealed = NULL, totp_last_step = NULL,
           pending_secret_sealed = NULL, pending_ticket_hash = NULL, pending_expires_at = NULL
         WHERE id IN (SELECT operator_id FROM actor)
           AND disabled_at IS NULL AND password_hash = :passwordHash
           AND totp_secret_sealed = :secret AND (totp_last_step IS NULL OR totp_last_step < :step)
           AND NOT (roles && ARRAY['super admin', 'support']::text[])
         RETURNING id, roles
       ), ended AS (
         UPDATE operator_sessions SET ended_at = :now
          WHERE operator_id IN (SELECT id FROM changed)
            AND token_hash <> :tokenHash AND ended_at IS NULL
       )
       INSERT INTO audit_events (id, operator_id, roles, action, target, before_values,
          after_values, occurred_at, origin, result, correlation_id)
       SELECT :eventId, id, to_jsonb(roles), 'operator_second_factor_removed', id,
         NULL, NULL, :now, :origin, 'allowed', :correlationId FROM changed
       RETURNING 1 AS inserted`,
      {
        ...input,
        cutoff: new Date(input.now.getTime() - OperatorPolicy.idleMs),
        eventId: randomUUID(),
        correlationId: randomUUID(),
      },
      input.operatorId,
    );
    return rows.length === 1;
  }

  async useStep(operatorId: string, step: number, secretSealed: string): Promise<boolean> {
    const rows = await this.#run(
      `UPDATE operators SET totp_last_step = :step
       WHERE id = :operatorId AND totp_secret_sealed = :secretSealed
         AND (totp_last_step IS NULL OR totp_last_step < :step)
       RETURNING id`,
      { operatorId, step, secretSealed },
    );
    return rows.length === 1;
  }

  async createSession(
    tokenHash: string,
    operator: OperatorRecord,
    now: Date,
    renewalHash?: string,
  ): Promise<boolean> {
    const rows = await this.#run(
      `INSERT INTO operator_sessions (id, token_hash, renewal_hash, operator_id, created_at, last_used_at)
       SELECT :sessionId, :tokenHash, :renewalHash, id, :now, :now FROM operators
       WHERE id = :id AND disabled_at IS NULL AND array_to_string(roles, ',') = :roles
         AND password_hash = :passwordHash
         AND totp_secret_sealed IS NOT DISTINCT FROM :expectedFactor
       FOR UPDATE RETURNING operator_id`,
      {
        sessionId: randomUUID(),
        tokenHash,
        renewalHash: renewalHash ?? null,
        now,
        id: operator.id,
        passwordHash: operator.passwordHash,
        expectedFactor: operator.totpSecretSealed,
        roles: operator.roles.join(','),
      },
    );
    return rows.length === 1;
  }

  async findRenewal(
    renewalHash: string,
  ): Promise<(OperatorSessionRecord & { tokenHash: string; sessionId: string }) | null> {
    const rows = await this.#run(
      `SELECT id, token_hash, operator_id, last_used_at, ended_at
         FROM operator_sessions WHERE renewal_hash = :renewalHash`,
      { renewalHash },
    ) as {
      id: string;
      token_hash: string;
      operator_id: string;
      last_used_at: Date;
      ended_at: Date | null;
    }[];
    const row = rows[0];
    return row ? {
      sessionId: row.id,
      tokenHash: row.token_hash,
      operatorId: row.operator_id,
      lastUsedAt: new Date(row.last_used_at),
      ended: row.ended_at !== null,
    } : null;
  }

  async findSpentRenewal(renewalHash: string): Promise<{ sessionId: string } | null> {
    const rows = await this.#run(
      'SELECT session_id FROM operator_renewal_spends WHERE renewal_hash = :renewalHash',
      { renewalHash },
    ) as { session_id: string }[];
    const row = rows[0];
    return row ? { sessionId: row.session_id } : null;
  }

  async rotateRenewal(
    renewalHash: string,
    nextTokenHash: string,
    nextRenewalHash: string,
    now: Date,
  ): Promise<boolean> {
    const rows = await this.#run(
      `WITH current AS (
         SELECT id FROM operator_sessions
          WHERE renewal_hash = :renewalHash AND ended_at IS NULL
          FOR UPDATE
       ), spent AS (
         INSERT INTO operator_renewal_spends (renewal_hash, session_id, spent_at)
         SELECT :renewalHash, id, :now FROM current
         RETURNING session_id
       )
       UPDATE operator_sessions
          SET token_hash = :nextTokenHash, renewal_hash = :nextRenewalHash, last_used_at = :now
        WHERE id = (SELECT session_id FROM spent)
        RETURNING operator_id`,
      {
        renewalHash, nextTokenHash, nextRenewalHash, now,
      },
    );
    return rows.length === 1;
  }

  async endSessionById(sessionId: string, now: Date): Promise<void> {
    await this.#run(
      'UPDATE operator_sessions SET ended_at = COALESCE(ended_at, :now) WHERE id = :sessionId',
      { sessionId, now },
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

  async list(): Promise<OperatorListing[]> {
    const rows = await this.#run(
      `SELECT ${listingColumns} ORDER BY disabled_at IS NOT NULL, email`,
      {},
    ) as ListingRow[];
    return rows.map(PostgresOperatorStore.#listing);
  }

  async find(id: string): Promise<OperatorListing | null> {
    const rows = await this.#run(`SELECT ${listingColumns} WHERE id = :id`, { id }) as ListingRow[];
    return rows[0] ? PostgresOperatorStore.#listing(rows[0]) : null;
  }

  async invite(input: {
    id: string; email: string; roles: string[]; tokenHash: string; expiresAt: Date;
  }): Promise<'created' | 'taken'> {
    const rows = await this.#run(
      `INSERT INTO operators (id, email, roles, invite_token_hash, invite_expires_at)
       VALUES (:id, :email, ARRAY[:roles]::text[], :tokenHash, :expiresAt)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      input,
    );
    return rows.length === 1 ? 'created' : 'taken';
  }

  async renewInvite(id: string, tokenHash: string, expiresAt: Date): Promise<boolean> {
    const rows = await this.#run(
      `UPDATE operators SET invite_token_hash = :tokenHash, invite_expires_at = :expiresAt
       WHERE id = :id AND password_hash IS NULL
       RETURNING id`,
      { id, tokenHash, expiresAt },
    );
    return rows.length === 1;
  }

  setRoles(id: string, roles: string[]): Promise<OperatorChange> {
    return this.#change(
      'UPDATE operators SET roles = ARRAY[:roles]::text[] WHERE id = :id RETURNING id',
      { id, roles },
    );
  }

  setDisabled(id: string, at: Date | null): Promise<OperatorChange> {
    return this.#change(
      at === null
        ? 'UPDATE operators SET disabled_at = NULL WHERE id = :id RETURNING id'
        : `WITH changed AS (
             UPDATE operators SET disabled_at = COALESCE(disabled_at, :at) WHERE id = :id
             RETURNING id
           ), ended AS (
             UPDATE operator_sessions SET ended_at = COALESCE(ended_at, :at)
             WHERE operator_id IN (SELECT id FROM changed)
           )
           SELECT id FROM changed`,
      { id, at },
    );
  }

  async acceptInvite(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<{ id: string; roles: string[] } | null> {
    const rows = await this.#run(
      `UPDATE operators SET password_hash = :passwordHash, invite_token_hash = NULL,
         invite_expires_at = NULL
       WHERE invite_token_hash = :tokenHash AND invite_expires_at > :now AND disabled_at IS NULL
       RETURNING id, array_to_string(roles, ',') AS roles`,
      { tokenHash, passwordHash, now },
    ) as { id: string; roles: string }[];
    const row = rows[0];
    return row ? { id: row.id, roles: row.roles.split(',') } : null;
  }

  async #change(sql: string, replacements: Record<string, unknown>): Promise<OperatorChange> {
    try {
      const rows = await this.#run(sql, replacements);
      return rows.length === 1 ? 'saved' : 'not_found';
    } catch (error) {
      if (lastSuperAdmin(error)) {
        return 'last_super_admin';
      }
      throw error;
    }
  }

  static #listing(row: ListingRow): OperatorListing {
    let status: OperatorListing['status'] = 'active';
    if (row.disabled_at !== null) {
      status = 'disabled';
    } else if (!row.has_password) {
      status = 'invited';
    }
    return {
      id: row.id,
      email: row.email,
      roles: row.roles.split(','),
      status,
      secondFactor: row.has_second_factor,
      createdAt: new Date(row.created_at),
      inviteExpiresAt: row.invite_expires_at ? new Date(row.invite_expires_at) : null,
    };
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

  #run(sql: string, replacements: Record<string, unknown>, lockId?: string): Promise<unknown[]> {
    return this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      if (lockId) {
        await this.#sequelize.query('SELECT id FROM operators WHERE id = :lockId FOR UPDATE', {
          replacements: { lockId }, transaction,
        });
      }
      const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
      return rows as unknown[];
    });
  }
}
