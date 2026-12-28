import type {
  ProfessionalDecision, ProfessionalDirectory, ProfessionalListing, ProfessionalProfile,
  ProfessionalRegistration,
  ProfessionalStatus,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';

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
 * Professional registrations on Postgres, as app_auth (021/FR-020, FR-021).
 * Authentication belongs to the linked customer account; this directory owns no session.
 */
export default class PostgresProfessionalStore implements ProfessionalDirectory {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** Registration lookup for the seed; it exposes no authentication material. */
  async findByEmail(email: string): Promise<ProfessionalListing | null> {
    const [row] = await this.#run<ProfileRow>(`${profileSelect} WHERE p.email = :email`, { email });
    return row === undefined ? null : PostgresProfessionalStore.#listing(row);
  }

  async register(input: ProfessionalRegistration & {
    id: string; email: string; linkHash: string; linkExpiresAt: Date; now: Date;
  }): Promise<'registered' | 'taken' | 'customer_email'> {
    const customers = await this.#run<{ id: string }>(
      'SELECT id FROM accounts WHERE email = :email AND email_confirmed_at IS NOT NULL',
      input,
    );
    const accountId = customers[0]?.id ?? null;
    const created = await this.#run(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, kind, country, authority,
          link_hash, link_expires_at, created_at, account_id)
       VALUES (:id, :email, :name, :council, :region, :registration, :kind, :country, :authority,
          :linkHash, :linkExpiresAt, :now, :accountId)
       ON CONFLICT (email) DO UPDATE
          SET name = EXCLUDED.name, council = EXCLUDED.council, region = EXCLUDED.region,
              registration = EXCLUDED.registration, kind = EXCLUDED.kind,
              country = EXCLUDED.country, authority = EXCLUDED.authority,
              link_hash = EXCLUDED.link_hash,
              link_expires_at = EXCLUDED.link_expires_at,
              account_id = COALESCE(professional_accounts.account_id, EXCLUDED.account_id)
        WHERE professional_accounts.account_id IS NULL
       RETURNING id`,
      {
        ...input,
        kind: input.kind ?? null,
        country: input.country ?? null,
        authority: input.authority ?? null,
        accountId,
      },
    );
    return created.length === 1 ? 'registered' : 'taken';
  }

  async attachAccount(accountId: string): Promise<void> {
    await this.#run(
      `UPDATE professional_accounts p
          SET account_id = a.id
         FROM accounts a
        WHERE a.id = :accountId
          AND a.email = p.email
          AND a.email_confirmed_at IS NOT NULL
          AND p.account_id IS NULL
          AND p.link_hash IS NOT NULL
          AND p.link_expires_at > now()`,
      { accountId },
    );
  }

  /** Attaches every waiting invitation whose customer address is now confirmed (032, 033). */
  async attachConfirmedInvitations(): Promise<void> {
    await this.#run(
      `UPDATE professional_accounts p
          SET account_id = a.id
         FROM accounts a
        WHERE a.email = p.email
          AND a.email_confirmed_at IS NOT NULL
          AND p.account_id IS NULL
          AND p.link_hash IS NOT NULL
          AND p.link_expires_at > now()`,
      {},
    );
  }

  async profileForAccount(accountId: string): Promise<ProfessionalProfile | null> {
    const [row] = await this.#run<ProfileRow>(
      `${profileSelect} WHERE p.account_id = :accountId`,
      { accountId },
    );
    return row === undefined ? null : PostgresProfessionalStore.#listing(row);
  }

  async requestForAccount(input: ProfessionalRegistration & {
    id: string; accountId: string; email: string; now: Date;
  }): Promise<'requested' | 'taken'> {
    const existing = await this.profileForAccount(input.accountId);
    if (existing !== null) {
      return 'taken';
    }
    const created = await this.#run(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, kind, country, authority,
          created_at, account_id, status)
       VALUES (:id, :email, :name, :council, :region, :registration, :kind, :country, :authority,
          :now, :accountId, 'pending')
       ON CONFLICT (email) DO UPDATE
          SET name = EXCLUDED.name, council = EXCLUDED.council, region = EXCLUDED.region,
              registration = EXCLUDED.registration, kind = EXCLUDED.kind,
              country = EXCLUDED.country, authority = EXCLUDED.authority,
              account_id = EXCLUDED.account_id, status = 'pending',
              status_reason = NULL, decided_by = NULL, decided_at = NULL
        WHERE professional_accounts.account_id IS NULL
           OR professional_accounts.account_id = EXCLUDED.account_id
       RETURNING id`,
      {
        ...input,
        kind: input.kind ?? null,
        country: input.country ?? null,
        authority: input.authority ?? null,
      },
    );
    return created.length === 1 ? 'requested' : 'taken';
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
       WHERE email = :email AND account_id IS NULL RETURNING id`,
      { email, linkHash, expiresAt },
    )).length === 1;
  }

  async revokeInvitation(email: string): Promise<boolean> {
    return (await this.#run(
      `UPDATE professional_accounts SET link_hash = NULL, link_expires_at = NULL
       WHERE email = :email AND account_id IS NULL RETURNING id`,
      { email },
    )).length === 1;
  }

  /* leftover 021/FR-020 professional password port */
  /* eslint-disable class-methods-use-this, no-void */
  async setPassword(...args: Parameters<ProfessionalDirectory['setPassword']>): Promise<boolean> {
    void args;
    return false;
  }
  /* eslint-enable class-methods-use-this, no-void */

  profile(id: string): Promise<ProfessionalProfile | null> {
    return this.find(id);
  }

  async passwordHash(id: string): Promise<string | null> {
    const [row] = await this.#run<{ password_hash: string | null }>(
      `SELECT c.password_hash
         FROM professional_accounts p
         LEFT JOIN account_credentials c ON c.account_id = p.account_id
        WHERE p.id = :id`,
      { id },
    );
    return row?.password_hash ?? null;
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
        WHERE p.account_id IS NOT NULL AND (:status::text IS NULL OR p.status = :status)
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
        WHERE id = :id AND account_id IS NOT NULL AND status IN (:from)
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

  /** Recovery belongs to the customer account, including for legacy registrations (021/FR-020). */
  /* eslint-disable class-methods-use-this, no-void */
  async resetSecondFactor(...args: Parameters<ProfessionalDirectory['resetSecondFactor']>): Promise<boolean> {
    void args;
    return false;
  }
  /* eslint-enable class-methods-use-this, no-void */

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
