import type {
  OperatorRecord, OperatorSessionRecord, OperatorStore, ProfessionalDecision,
  ProfessionalDirectory, ProfessionalListing, ProfessionalProfile, ProfessionalRegistration,
  ProfessionalStatus,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

type SignInRow = {
  id: string;
  email: string;
  password_hash: string | null;
  totp_secret_sealed: string | null;
  totp_last_step: string | number | null;
  pending_secret_sealed: string | null;
  pending_expires_at: Date | null;
};

type ProfileRow = {
  id: string;
  email: string;
  name: string;
  council: string;
  region: string;
  registration: string;
  status: ProfessionalStatus;
  status_reason: string | null;
  created_at: Date;
  decided_at: Date | null;
  second_factor: boolean;
  decided_by: string | null;
  kind: string | null;
  country: string | null;
  authority: string | null;
};

const profileSelect = `SELECT p.id, p.email, p.name, p.council, p.region, p.registration, p.status,
    p.status_reason, p.created_at, p.decided_at, p.totp_secret_sealed IS NOT NULL AS second_factor,
    o.email AS decided_by, p.kind, p.country, p.authority
  FROM professional_accounts p LEFT JOIN operators o ON o.id = p.decided_by`;

/**
 * Professional accounts and their sessions on Postgres, always as app_auth (021/FR-020, FR-021).
 * It is an `OperatorStore`, so both audiences sign in by the same rules. A suspended account still
 * signs in, to see why; the database refuses its reads.
 */
export default class PostgresProfessionalStore implements OperatorStore, ProfessionalDirectory {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  findByEmail(email: string): Promise<OperatorRecord | null> {
    return this.#account('email = :value', email);
  }

  findByPendingTicket(ticketHash: string): Promise<OperatorRecord | null> {
    return this.#account('pending_ticket_hash = :value', ticketHash);
  }

  findById(id: string): Promise<OperatorRecord | null> {
    return this.#account('id = :value', id);
  }

  async savePending(
    id: string,
    secretSealed: string,
    ticketHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.#run(
      `UPDATE professional_accounts SET pending_secret_sealed = :secretSealed,
         pending_ticket_hash = :ticketHash, pending_expires_at = :expiresAt WHERE id = :id`,
      {
        id, secretSealed, ticketHash, expiresAt,
      },
    );
  }

  async enroll(input: Parameters<OperatorStore['enroll']>[0]): Promise<boolean> {
    const rows = await this.#run(
      `WITH enrolled AS (
         UPDATE professional_accounts SET totp_secret_sealed = :secretSealed, totp_last_step = :step,
           pending_secret_sealed = NULL, pending_ticket_hash = NULL, pending_expires_at = NULL
         WHERE id = :operatorId AND totp_secret_sealed IS NULL
           AND pending_ticket_hash = :ticketHash AND pending_secret_sealed = :secretSealed
           AND pending_expires_at > :now RETURNING id
       ), ended AS (
         UPDATE professional_sessions SET ended_at = :now
         WHERE professional_id IN (SELECT id FROM enrolled) AND ended_at IS NULL
       )
       SELECT id FROM enrolled`,
      input,
    );
    return rows.length === 1;
  }

  async useStep(operatorId: string, step: number, secretSealed: string): Promise<boolean> {
    const rows = await this.#run(
      `UPDATE professional_accounts SET totp_last_step = :step
       WHERE id = :operatorId AND totp_secret_sealed = :secretSealed
         AND (totp_last_step IS NULL OR totp_last_step < :step)
       RETURNING id`,
      { operatorId, step, secretSealed },
    );
    return rows.length === 1;
  }

  async createSession(tokenHash: string, operator: OperatorRecord, now: Date): Promise<boolean> {
    const rows = await this.#run(
      `INSERT INTO professional_sessions (token_hash, professional_id, created_at, last_used_at)
       SELECT :tokenHash, id, :now, :now FROM professional_accounts
       WHERE id = :id
         AND password_hash = :passwordHash
         AND totp_secret_sealed IS NOT DISTINCT FROM :expectedFactor
       FOR UPDATE RETURNING professional_id`,
      {
        tokenHash,
        now,
        id: operator.id,
        passwordHash: operator.passwordHash,
        expectedFactor: operator.totpSecretSealed,
      },
    );
    return rows.length === 1;
  }

  async findSession(tokenHash: string): Promise<OperatorSessionRecord | null> {
    const [row] = await this.#run<{ professional_id: string; last_used_at: Date; ended: boolean }>(
      `SELECT professional_id, last_used_at, ended_at IS NOT NULL AS ended
         FROM professional_sessions WHERE token_hash = :tokenHash`,
      { tokenHash },
    );
    return row === undefined ? null : {
      operatorId: row.professional_id, lastUsedAt: new Date(row.last_used_at), ended: row.ended,
    };
  }

  async touchSession(tokenHash: string, now: Date): Promise<void> {
    await this.#run(
      `UPDATE professional_sessions SET last_used_at = :now
       WHERE token_hash = :tokenHash AND ended_at IS NULL`,
      { tokenHash, now },
    );
  }

  async endSession(tokenHash: string, now: Date): Promise<void> {
    await this.#run(
      `UPDATE professional_sessions SET ended_at = COALESCE(ended_at, :now)
       WHERE token_hash = :tokenHash`,
      { tokenHash, now },
    );
  }

  /** The operator audit holds operators only; what a professional reads is in the grant history. */
  // eslint-disable-next-line class-methods-use-this
  async audit(): Promise<void> {
    return undefined;
  }

  async register(input: ProfessionalRegistration & {
    id: string; email: string; linkHash: string; linkExpiresAt: Date; now: Date;
  }): Promise<'registered' | 'taken' | 'customer_email'> {
    const customers = await this.#run(
      'SELECT 1 FROM accounts WHERE email = :email AND email_confirmed_at IS NOT NULL',
      input,
    );
    if (customers.length > 0) {
      return 'customer_email';
    }
    const created = await this.#run(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, kind, country, authority,
          link_hash, link_expires_at, created_at)
       VALUES (:id, :email, :name, :council, :region, :registration, :kind, :country, :authority,
          :linkHash, :linkExpiresAt, :now)
       ON CONFLICT (email) DO UPDATE
          SET name = EXCLUDED.name, council = EXCLUDED.council, region = EXCLUDED.region,
              registration = EXCLUDED.registration, kind = EXCLUDED.kind,
              country = EXCLUDED.country, authority = EXCLUDED.authority,
              link_hash = EXCLUDED.link_hash,
              link_expires_at = EXCLUDED.link_expires_at
        WHERE professional_accounts.password_hash IS NULL
       RETURNING id`,
      {
        ...input,
        kind: input.kind ?? null,
        country: input.country ?? null,
        authority: input.authority ?? null,
      },
    );
    return created.length === 1 ? 'registered' : 'taken';
  }

  async saveLink(email: string, linkHash: string, expiresAt: Date): Promise<boolean> {
    return (await this.#run(
      `UPDATE professional_accounts SET link_hash = :linkHash, link_expires_at = :expiresAt
       WHERE email = :email RETURNING id`,
      { email, linkHash, expiresAt },
    )).length === 1;
  }

  async resendInvitation(email: string, linkHash: string, expiresAt: Date): Promise<boolean> {
    return (await this.#run(
      `UPDATE professional_accounts SET link_hash = :linkHash, link_expires_at = :expiresAt
       WHERE email = :email AND password_hash IS NULL RETURNING id`,
      { email, linkHash, expiresAt },
    )).length === 1;
  }

  async revokeInvitation(email: string): Promise<boolean> {
    return (await this.#run(
      `UPDATE professional_accounts SET link_hash = NULL, link_expires_at = NULL
       WHERE email = :email AND password_hash IS NULL RETURNING id`,
      { email },
    )).length === 1;
  }

  async setPassword(linkHash: string, passwordHash: string, now: Date): Promise<boolean> {
    return (await this.#run(
      `WITH changed AS (
         UPDATE professional_accounts
            SET password_hash = :passwordHash, link_hash = NULL, link_expires_at = NULL,
                pending_secret_sealed = NULL, pending_ticket_hash = NULL, pending_expires_at = NULL
          WHERE link_hash = :linkHash AND link_expires_at > :now
            AND NOT EXISTS (
              SELECT 1 FROM accounts a
               WHERE a.email = professional_accounts.email AND a.email_confirmed_at IS NOT NULL
            )
          RETURNING id
       ), ended AS (
         UPDATE professional_sessions SET ended_at = COALESCE(ended_at, :now)
          WHERE professional_id IN (SELECT id FROM changed)
       )
       SELECT id FROM changed`,
      { linkHash, passwordHash, now },
    )).length === 1;
  }

  profile(id: string): Promise<ProfessionalProfile | null> {
    return this.find(id);
  }

  async passwordHash(id: string): Promise<string | null> {
    return (await this.findById(id))?.passwordHash ?? null;
  }

  async correct(id: string, input: ProfessionalRegistration): Promise<boolean> {
    return (await this.#run(
      `UPDATE professional_accounts
          SET name = :name, council = :council, region = :region, registration = :registration,
              status = 'pending', status_reason = NULL, decided_by = NULL, decided_at = NULL
        WHERE id = :id AND status IN ('pending', 'refused') RETURNING id`,
      { ...input, id },
    )).length === 1;
  }

  async remove(id: string, now: Date): Promise<void> {
    await this.#transaction(async (transaction) => {
      await this.#query(
        transaction,
        `UPDATE nutrition_grants SET ended_at = COALESCE(ended_at, :now)
          WHERE professional_id = :id`,
        { id, now },
      );
      await this.#query(transaction, 'DELETE FROM professional_accounts WHERE id = :id', { id });
    });
  }

  /** Only accounts whose e-mail was proven by setting a password; the longest wait comes first. */
  async list(status: ProfessionalStatus | null): Promise<ProfessionalListing[]> {
    const rows = await this.#run<ProfileRow>(
      `${profileSelect}
        WHERE p.password_hash IS NOT NULL AND (:status::text IS NULL OR p.status = :status)
        ORDER BY CASE WHEN p.status = 'pending' THEN p.created_at END, p.created_at DESC
        LIMIT 200`,
      { status },
    );
    return rows.map(PostgresProfessionalStore.#listing);
  }

  async find(id: string): Promise<ProfessionalListing | null> {
    const [row] = await this.#run<ProfileRow>(`${profileSelect} WHERE p.id = :id`, { id });
    return row === undefined ? null : PostgresProfessionalStore.#listing(row);
  }

  async decide(id: string, decision: {
    status: ProfessionalDecision;
    from: readonly ProfessionalStatus[];
    reason: string | null;
    operatorId: string;
    now: Date;
    checked: ProfessionalRegistration | null;
  }): Promise<boolean> {
    return (await this.#run(
      `UPDATE professional_accounts
          SET status = :status, status_reason = :reason, decided_by = :operatorId, decided_at = :now
        WHERE id = :id AND password_hash IS NOT NULL AND status IN (:from)
          AND (:name::text IS NULL OR (name, council, region, registration)
            = (:name, :council, :region, :registration))
        RETURNING id`,
      {
        status: decision.status,
        from: decision.from,
        reason: decision.reason,
        operatorId: decision.operatorId,
        now: decision.now,
        id,
        name: decision.checked?.name ?? null,
        council: decision.checked?.council ?? null,
        region: decision.checked?.region ?? null,
        registration: decision.checked?.registration ?? null,
      },
    )).length === 1;
  }

  async resetSecondFactor(id: string, now: Date): Promise<boolean> {
    return (await this.#run(
      `WITH changed AS (
         UPDATE professional_accounts SET totp_secret_sealed = NULL, totp_last_step = NULL
          WHERE id = :id AND totp_secret_sealed IS NOT NULL RETURNING id
       ), ended AS (
         UPDATE professional_sessions SET ended_at = COALESCE(ended_at, :now)
          WHERE professional_id IN (SELECT id FROM changed)
       )
       SELECT id FROM changed`,
      { id, now },
    )).length === 1;
  }

  static #listing(row: ProfileRow): ProfessionalListing {
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      council: row.council,
      region: row.region,
      registration: row.registration,
      status: row.status,
      reason: row.status_reason,
      createdAt: new Date(row.created_at),
      decidedAt: row.decided_at === null ? null : new Date(row.decided_at),
      secondFactor: row.second_factor,
      decidedBy: row.decided_by,
      kind: row.kind,
      country: row.country,
      authority: row.authority,
    };
  }

  async #account(where: string, value: string): Promise<OperatorRecord | null> {
    const [row] = await this.#run<SignInRow>(
      `SELECT id, email, password_hash, totp_secret_sealed, totp_last_step, pending_secret_sealed,
              pending_expires_at
         FROM professional_accounts WHERE ${where}`,
      { value },
    );
    return row === undefined ? null : {
      id: row.id,
      email: row.email,
      passwordHash: row.password_hash,
      roles: ['professional'],
      totpSecretSealed: row.totp_secret_sealed,
      totpLastStep: row.totp_last_step === null ? null : Number(row.totp_last_step),
      pendingSecretSealed: row.pending_secret_sealed,
      pendingExpiresAt: row.pending_expires_at === null ? null : new Date(row.pending_expires_at),
      disabled: false,
    };
  }

  #run<Row>(sql: string, replacements: Record<string, unknown>): Promise<Row[]> {
    return this.#transaction((transaction) => this.#query<Row>(transaction, sql, replacements));
  }

  #transaction<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      return work(transaction);
    });
  }

  async #query<Row>(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<Row[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as Row[];
  }
}
