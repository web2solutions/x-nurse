import type {
  AccountRecord, ActiveSession, AuthStore, EmailToken, NewAccount, NewGoogleAccount, NewSession,
  SessionRecord,
} from '@x-nurse/application';
import { SessionPolicy } from '@x-nurse/domain';
import { type Sequelize, type Transaction, UniqueConstraintError } from 'sequelize';

type AccountRow = {
  id: string;
  group_id: string;
  email: string;
  time_zone: string;
  confirmation_mode: AccountRecord['confirmationMode'];
  email_confirmed_at: Date | null;
  password_hash: string | null;
  google_subject: string | null;
  member_id: string | null;
  member_role: AccountRecord['memberRole'];
};

type SessionRow = {
  id: string;
  account_id: string;
  family_id: string;
  signed_in_at: Date;
  last_used_at: Date;
  replaced_at: Date | null;
  revoked_at: Date | null;
};

// The time zone and mode come from the group (decision 0010); the account's own time_zone is the
// device's at sign-up, which seeds the group.
const accountColumns = `a.id, a.group_id, a.email, g.time_zone, g.confirmation_mode,
    a.email_confirmed_at, c.password_hash, a.google_subject, m.id AS member_id, m.role AS member_role
  FROM accounts a JOIN groups g ON g.id = a.group_id
  LEFT JOIN account_credentials c ON c.account_id = a.id
  LEFT JOIN members m ON m.account_id = a.id AND m.group_id = a.group_id`;

const sessionColumns = 'id, account_id, family_id, signed_in_at, last_used_at, replaced_at, revoked_at';

/**
 * Customer auth tables on Postgres. Every call runs in a transaction as app_auth, the only role
 * granted these tables; the API login itself holds no privilege on them.
 */
export default class PostgresAuthStore implements AuthStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async createAccount(account: NewAccount, token: EmailToken): Promise<'created' | 'taken'> {
    // A professional account has an e-mail of its own (021, section 10). One whose address was
    // never proven blocks nobody, or anyone could stop the sign-up of another person.
    const professionals = await this.#asAuth((transaction) => this.#run(
      transaction,
      'SELECT 1 FROM professional_accounts WHERE email = :email AND password_hash IS NOT NULL',
      { email: account.email },
    ));
    if (professionals.length > 0) {
      return 'taken';
    }
    try {
      await this.#asAuth(async (transaction) => {
        const values: Record<string, unknown> = { ...account, ...PostgresAuthStore.#token(token) };
        await this.#run(
          transaction,
          'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :timeZone)',
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO accounts (id, group_id, email, time_zone)
           VALUES (:id, :groupId, :email, :timeZone)`,
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO members (id, group_id, name, role, account_id)
           VALUES (:memberId, :groupId, left(split_part(:email, '@', 1), 80), 'owner', :id)`,
          values,
        );
        await this.#run(
          transaction,
          'INSERT INTO account_credentials (account_id, password_hash) VALUES (:id, :passwordHash)',
          values,
        );
        // The group starts with the three routine windows of 001/FR-038, covering the whole
        // local day, so every dose has a window from the first protocol on.
        await this.#run(
          transaction,
          `INSERT INTO routine_windows (group_id, member_id, name, starts_at, ends_at, position)
           VALUES (:groupId, NULL, 'Manhã', '00:00', '12:00', 0),
                  (:groupId, NULL, 'Tarde', '12:00', '18:00', 1),
                  (:groupId, NULL, 'Noite', '18:00', '24:00', 2)`,
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO account_tokens (hash, account_id, kind, expires_at)
           VALUES (:tokenHash, :id, :tokenKind, :tokenExpiresAt)`,
          values,
        );
        // The sign-up form asks for the terms and privacy acceptance (003/FR-024): the account
        // starts with the versions current at this moment.
        await this.#run(
          transaction,
          `INSERT INTO legal_acceptances (account_id, kind, version, accepted_at)
           SELECT :id, kind, max(version), now() FROM legal_documents GROUP BY kind`,
          values,
        );
        await this.#commission(transaction, account.referralCode, values);
      });
      return 'created';
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        return 'taken';
      }
      throw error;
    }
  }

  /**
   * Sign-up through an affiliate link creates its pending commission with the account
   * (002/FR-020). No commission when the code is unknown or the amount is 0.
   */
  async #commission(
    transaction: Transaction,
    referralCode: string | null | undefined,
    values: Record<string, unknown>,
  ): Promise<void> {
    if (!referralCode) {
      return;
    }
    await this.#run(
      transaction,
      `INSERT INTO affiliate_commissions (id, affiliate_id, referred_account_id, amount_cents,
         created_at)
       SELECT gen_random_uuid(), a.id, :id, s.affiliate_commission_cents, now()
         FROM affiliates a CROSS JOIN backoffice_settings s
        WHERE a.code = :referralCode AND s.id = 1 AND s.affiliate_commission_cents > 0`,
      values,
    );
  }

  async saveEmailToken(accountId: string, token: EmailToken): Promise<void> {
    await this.#asAuth(async (transaction) => {
      if (token.kind === 'email_change') {
        await this.#run(
          transaction,
          `DELETE FROM account_tokens
            WHERE account_id = :accountId AND kind = 'email_change'`,
          { accountId },
        );
      }
      await this.#run(
        transaction,
        `INSERT INTO account_tokens (hash, account_id, kind, expires_at, intended_email)
         VALUES (:tokenHash, :accountId, :tokenKind, :tokenExpiresAt, :intendedEmail)`,
        {
          accountId,
          ...PostgresAuthStore.#token(token),
          intendedEmail: token.intendedEmail ?? null,
        },
      );
    });
  }

  async findAccountByEmail(email: string): Promise<AccountRecord | null> {
    return this.#account('a.email = :value', email);
  }

  async findAccountById(id: string): Promise<AccountRecord | null> {
    return this.#account('a.id = :value', id);
  }

  async findAccountByGoogleSubject(subject: string): Promise<AccountRecord | null> {
    return this.#account('a.google_subject = :value', subject);
  }

  async createGoogleAccount(account: NewGoogleAccount): Promise<'created' | 'taken'> {
    const professionals = await this.#asAuth((transaction) => this.#run(
      transaction,
      'SELECT 1 FROM professional_accounts WHERE email = :email AND password_hash IS NOT NULL',
      { email: account.email },
    ));
    if (professionals.length > 0) {
      return 'taken';
    }
    try {
      await this.#asAuth(async (transaction) => {
        const values: Record<string, unknown> = { ...account };
        await this.#run(
          transaction,
          'INSERT INTO groups (id, group_id, time_zone) VALUES (:groupId, :groupId, :timeZone)',
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at, google_subject)
           VALUES (:id, :groupId, :email, :timeZone, :now, :googleSubject)`,
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO members (id, group_id, name, role, account_id)
           VALUES (:memberId, :groupId, left(split_part(:email, '@', 1), 80), 'owner', :id)`,
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO routine_windows (group_id, member_id, name, starts_at, ends_at, position)
           VALUES (:groupId, NULL, 'Manhã', '00:00', '12:00', 0),
                  (:groupId, NULL, 'Tarde', '12:00', '18:00', 1),
                  (:groupId, NULL, 'Noite', '18:00', '24:00', 2)`,
          values,
        );
        await this.#run(
          transaction,
          `INSERT INTO legal_acceptances (account_id, kind, version, accepted_at)
           SELECT :id, kind, max(version), now() FROM legal_documents GROUP BY kind`,
          values,
        );
        await this.#commission(transaction, account.referralCode, values);
      });
      return 'created';
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        return 'taken';
      }
      throw error;
    }
  }

  async linkGoogleSubject(accountId: string, subject: string, now: Date): Promise<boolean> {
    try {
      const rows = await this.#asAuth((transaction) => this.#run(
        transaction,
        `UPDATE accounts
            SET google_subject = :subject,
                email_confirmed_at = COALESCE(email_confirmed_at, :now)
          WHERE id = :accountId
            AND (google_subject IS NULL OR google_subject = :subject)
          RETURNING id`,
        { accountId, subject, now },
      )) as { id: string }[];
      return rows.length > 0;
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        return false;
      }
      throw error;
    }
  }

  async claimUnconfirmedWithGoogle(
    accountId: string,
    subject: string,
    now: Date,
  ): Promise<boolean> {
    try {
      return await this.#asAuth(async (transaction) => {
        const rows = await this.#run(
          transaction,
          `UPDATE accounts
              SET google_subject = :subject,
                  email_confirmed_at = :now
            WHERE id = :accountId
              AND email_confirmed_at IS NULL
              AND (google_subject IS NULL OR google_subject = :subject)
            RETURNING id`,
          { accountId, subject, now },
        ) as { id: string }[];
        if (rows.length === 0) {
          return false;
        }
        await this.#run(
          transaction,
          'DELETE FROM account_credentials WHERE account_id = :accountId',
          { accountId },
        );
        await this.#run(
          transaction,
          `DELETE FROM account_tokens
            WHERE account_id = :accountId AND kind = 'confirmation'`,
          { accountId },
        );
        return true;
      });
    } catch (error) {
      if (error instanceof UniqueConstraintError) {
        return false;
      }
      throw error;
    }
  }

  async confirmEmail(tokenHash: string, now: Date): Promise<boolean> {
    return this.#asAuth(async (transaction) => {
      const rows = await this.#run(
        transaction,
        `DELETE FROM account_tokens
         WHERE hash = :tokenHash AND kind = 'confirmation' AND expires_at > :now
           AND NOT EXISTS (
             SELECT 1 FROM accounts a JOIN professional_accounts p ON p.email = a.email
              WHERE a.id = account_tokens.account_id AND p.password_hash IS NOT NULL
           )
         RETURNING account_id`,
        { tokenHash, now },
      ) as { account_id: string }[];
      const accountId = rows[0]?.account_id;
      if (!accountId) {
        return false;
      }
      await this.#run(
        transaction,
        'UPDATE accounts SET email_confirmed_at = COALESCE(email_confirmed_at, :now) WHERE id = :accountId',
        { accountId, now },
      );
      return true;
    });
  }

  async resetPassword(
    tokenHash: string,
    passwordHash: string,
    now: Date,
  ): Promise<AccountRecord | null> {
    return this.#asAuth(async (transaction) => {
      const consumed = await this.#run(
        transaction,
        `DELETE FROM account_tokens
         WHERE hash = :tokenHash AND kind = 'recovery' AND expires_at > :now
         RETURNING account_id`,
        { tokenHash, now },
      ) as { account_id: string }[];
      const accountId = consumed[0]?.account_id;
      if (!accountId) {
        return null;
      }
      await this.#run(
        transaction,
        `UPDATE account_credentials
         SET password_hash = :passwordHash, updated_at = :now
         WHERE account_id = :accountId`,
        { accountId, passwordHash, now },
      );
      // A recovery ends every session of the account (002/FR-030); the person signs in again.
      await this.#run(
        transaction,
        'UPDATE sessions SET revoked_at = COALESCE(revoked_at, :now) WHERE account_id = :accountId',
        { accountId, now },
      );
      const rows = await this.#run(
        transaction,
        `SELECT ${accountColumns} WHERE a.id = :accountId`,
        { accountId },
      ) as AccountRow[];
      const row = rows[0];
      return row ? PostgresAuthStore.#toAccount(row) : null;
    });
  }

  async updatePassword(
    accountId: string,
    passwordHash: string,
    keepFamilyId: string,
    now: Date,
  ): Promise<void> {
    await this.#asAuth(async (transaction) => {
      await this.#run(
        transaction,
        `UPDATE account_credentials
         SET password_hash = :passwordHash, updated_at = :now
         WHERE account_id = :accountId`,
        { accountId, passwordHash, now },
      );
      // A password change ends every other session (002/FR-030, AC-030.1); the family of the
      // session that made the change survives, so that device stays signed in.
      await this.#run(
        transaction,
        `UPDATE sessions SET revoked_at = COALESCE(revoked_at, :now)
         WHERE account_id = :accountId AND family_id <> :keepFamilyId`,
        { accountId, keepFamilyId, now },
      );
    });
  }

  async createSession(session: NewSession): Promise<void> {
    await this.#asAuth((transaction) => this.#insertSession(transaction, session));
  }

  async findSessionByRefresh(refreshHash: string): Promise<SessionRecord | null> {
    const rows = await this.#asAuth((transaction) => this.#run(
      transaction,
      `SELECT ${sessionColumns} FROM sessions WHERE refresh_hash = :refreshHash`,
      { refreshHash },
    )) as SessionRow[];
    const row = rows[0];
    return row ? {
      id: row.id,
      accountId: row.account_id,
      familyId: row.family_id,
      signedInAt: new Date(row.signed_in_at),
      lastUsedAt: new Date(row.last_used_at),
      replacedAt: row.replaced_at ? new Date(row.replaced_at) : null,
      revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    } : null;
  }

  async rotateSession(previousId: string, next: NewSession, now: Date): Promise<boolean> {
    return this.#asAuth(async (transaction) => {
      const owner = await this.#run(
        transaction,
        'SELECT account_id FROM sessions WHERE id = :previousId',
        { previousId },
      ) as { account_id: string }[];
      const accountId = owner[0]?.account_id;
      if (!accountId) {
        return false;
      }
      await this.#lockAccount(transaction, accountId);
      const replaced = await this.#run(
        transaction,
        `UPDATE sessions SET replaced_at = :now
         WHERE id = :previousId AND replaced_at IS NULL AND revoked_at IS NULL
         RETURNING id`,
        { previousId, now },
      ) as { id: string }[];
      if (replaced.length === 0) {
        return false;
      }
      await this.#insertSession(transaction, next, now);
      return true;
    });
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.#asAuth(async (transaction) => {
      const owner = await this.#run(
        transaction,
        'SELECT account_id FROM sessions WHERE family_id = :familyId LIMIT 1',
        { familyId },
      ) as { account_id: string }[];
      const accountId = owner[0]?.account_id;
      if (accountId) {
        await this.#lockAccount(transaction, accountId);
      }
      await this.#run(
        transaction,
        'UPDATE sessions SET revoked_at = COALESCE(revoked_at, :now) WHERE family_id = :familyId',
        { familyId, now },
      );
    });
  }

  async listActiveSessions(accountId: string, now: Date): Promise<ActiveSession[]> {
    const rows = await this.#asAuth((transaction) => this.#run(
      transaction,
      `SELECT id, user_agent, signed_in_at, last_used_at FROM sessions
       WHERE account_id = :accountId AND replaced_at IS NULL AND revoked_at IS NULL
         AND signed_in_at > :absolute AND last_used_at > :idle
       ORDER BY last_used_at DESC`,
      {
        accountId,
        absolute: new Date(now.getTime() - SessionPolicy.absoluteMs),
        idle: new Date(now.getTime() - SessionPolicy.idleMs),
      },
    )) as { id: string; user_agent: string; signed_in_at: Date; last_used_at: Date }[];
    return rows.map((row) => ({
      id: row.id,
      userAgent: row.user_agent,
      signedInAt: new Date(row.signed_in_at),
      lastUsedAt: new Date(row.last_used_at),
    }));
  }

  async revokeSession(accountId: string, sessionId: string, now: Date): Promise<boolean> {
    // The listed id can already be replaced when that device renewed. Ending the family
    // still signs the device out, which is the race named in 018 section 10.
    return this.#asAuth(async (transaction) => {
      await this.#lockAccount(transaction, accountId);
      const found = await this.#run(
        transaction,
        'SELECT family_id FROM sessions WHERE id = :sessionId AND account_id = :accountId',
        { accountId, sessionId },
      ) as { family_id: string }[];
      const familyId = found[0]?.family_id;
      if (!familyId) {
        return false;
      }
      const live = await this.#run(
        transaction,
        `SELECT id FROM sessions
         WHERE family_id = :familyId AND account_id = :accountId
           AND replaced_at IS NULL AND revoked_at IS NULL`,
        { familyId, accountId },
      ) as { id: string }[];
      if (live.length === 0) {
        return false;
      }
      await this.#run(
        transaction,
        `UPDATE sessions SET revoked_at = COALESCE(revoked_at, :now)
         WHERE family_id = :familyId AND account_id = :accountId`,
        { familyId, accountId, now },
      );
      return true;
    });
  }

  async findSessionFamily(accountId: string, sessionId: string): Promise<string | null> {
    return this.#asAuth(async (transaction) => {
      const found = await this.#run(
        transaction,
        'SELECT family_id FROM sessions WHERE id = :sessionId AND account_id = :accountId',
        { accountId, sessionId },
      ) as { family_id: string }[];
      return found[0]?.family_id ?? null;
    });
  }

  async savePendingEmail(accountId: string, email: string): Promise<'saved' | 'taken'> {
    const taken = await this.findAccountByEmail(email);
    if (taken && taken.id !== accountId) {
      return 'taken';
    }
    const professionals = await this.#asAuth((transaction) => this.#run(
      transaction,
      'SELECT 1 FROM professional_accounts WHERE email = :email AND password_hash IS NOT NULL',
      { email },
    ));
    if (professionals.length > 0) {
      return 'taken';
    }
    await this.#asAuth(async (transaction) => {
      await this.#run(
        transaction,
        'SELECT id FROM accounts WHERE id = :accountId FOR UPDATE',
        { accountId },
      );
      await this.#run(
        transaction,
        'UPDATE accounts SET pending_email = :email WHERE id = :accountId',
        { accountId, email },
      );
      await this.#run(
        transaction,
        `DELETE FROM account_tokens
          WHERE account_id = :accountId AND kind = 'email_change'`,
        { accountId },
      );
    });
    return 'saved';
  }

  async beginEmailChange(
    accountId: string,
    email: string,
    token: EmailToken,
    now: Date,
  ): Promise<'saved' | 'taken'> {
    return this.#asAuth(async (transaction) => {
      const locked = await this.#run(
        transaction,
        'SELECT id FROM accounts WHERE id = :accountId FOR UPDATE',
        { accountId },
      ) as { id: string }[];
      if (!locked[0]) {
        return 'taken';
      }
      const taken = await this.#run(
        transaction,
        `SELECT id FROM accounts
          WHERE email = :email AND id <> :accountId
         UNION
         SELECT a.id FROM accounts a
           JOIN account_tokens t ON t.account_id = a.id
          WHERE a.pending_email = :email AND a.id <> :accountId
            AND t.kind = 'email_change'
            AND t.expires_at > :now
            AND (t.intended_email IS NULL OR t.intended_email = a.pending_email)`,
        { email, accountId, now },
      );
      if (taken.length > 0) {
        return 'taken';
      }
      const professionals = await this.#run(
        transaction,
        'SELECT 1 FROM professional_accounts WHERE email = :email AND password_hash IS NOT NULL',
        { email },
      );
      if (professionals.length > 0) {
        return 'taken';
      }
      await this.#run(
        transaction,
        'UPDATE accounts SET pending_email = :email WHERE id = :accountId',
        { accountId, email },
      );
      await this.#run(
        transaction,
        `DELETE FROM account_tokens
          WHERE account_id = :accountId AND kind = 'email_change'`,
        { accountId },
      );
      await this.#run(
        transaction,
        `INSERT INTO account_tokens (hash, account_id, kind, expires_at, intended_email)
         VALUES (:tokenHash, :accountId, :tokenKind, :tokenExpiresAt, :intendedEmail)`,
        {
          accountId,
          ...PostgresAuthStore.#token(token),
          intendedEmail: token.intendedEmail ?? email,
        },
      );
      return 'saved';
    });
  }

  async confirmEmailChange(
    tokenHash: string,
    now: Date,
  ): Promise<{ accountId: string; previousEmail: string; email: string } | null> {
    return this.#asAuth(async (transaction) => {
      const peek = await this.#run(
        transaction,
        `SELECT account_id FROM account_tokens
         WHERE hash = :tokenHash AND kind = 'email_change' AND expires_at > :now`,
        { tokenHash, now },
      ) as { account_id: string }[];
      const accountId = peek[0]?.account_id;
      if (!accountId) {
        return null;
      }
      const rows = await this.#run(
        transaction,
        'SELECT email, pending_email FROM accounts WHERE id = :accountId FOR UPDATE',
        { accountId },
      ) as { email: string; pending_email: string | null }[];
      const found = await this.#run(
        transaction,
        `SELECT intended_email FROM account_tokens
         WHERE hash = :tokenHash AND account_id = :accountId
           AND kind = 'email_change' AND expires_at > :now
         FOR UPDATE`,
        { tokenHash, accountId, now },
      ) as { intended_email: string | null }[];
      const token = found[0];
      const row = rows[0];
      // A replaced token must not fall back to the newer pending address (002/FR-029).
      if (!token || !row || !row.pending_email) {
        return null;
      }
      const intended = token.intended_email ?? row.pending_email;
      if (row.pending_email !== intended) {
        return null;
      }
      try {
        await this.#run(
          transaction,
          `UPDATE accounts SET email = :email, pending_email = NULL, email_confirmed_at = :now
           WHERE id = :accountId`,
          { accountId, email: intended, now },
        );
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          return null;
        }
        throw error;
      }
      await this.#run(
        transaction,
        `DELETE FROM account_tokens
          WHERE account_id = :accountId AND kind = 'email_change'`,
        { accountId },
      );
      return { accountId, previousEmail: row.email, email: intended };
    });
  }

  async revokeAccountSessions(accountId: string, now: Date): Promise<void> {
    await this.#asAuth(async (transaction) => {
      await this.#lockAccount(transaction, accountId);
      await this.#run(
        transaction,
        `UPDATE sessions SET revoked_at = COALESCE(revoked_at, :now)
         WHERE account_id = :accountId AND revoked_at IS NULL`,
        { accountId, now },
      );
    });
  }

  async #lockAccount(transaction: Transaction, accountId: string): Promise<void> {
    await this.#run(
      transaction,
      'SELECT pg_advisory_xact_lock(hashtext(:accountId))',
      { accountId },
    );
  }

  async #account(where: string, value: string): Promise<AccountRecord | null> {
    const rows = await this.#asAuth((transaction) => this.#run(
      transaction,
      `SELECT ${accountColumns} WHERE ${where}`,
      { value },
    )) as AccountRow[];
    const row = rows[0];
    return row ? PostgresAuthStore.#toAccount(row) : null;
  }

  static #toAccount(row: AccountRow): AccountRecord {
    return {
      id: row.id,
      groupId: row.group_id,
      email: row.email,
      timeZone: row.time_zone,
      confirmationMode: row.confirmation_mode,
      emailConfirmedAt: row.email_confirmed_at ? new Date(row.email_confirmed_at) : null,
      passwordHash: row.password_hash,
      googleSubject: row.google_subject,
      memberId: row.member_id,
      memberRole: row.member_role,
    };
  }

  #insertSession(
    transaction: Transaction,
    session: NewSession,
    lastUsedAt?: Date,
  ): Promise<unknown[]> {
    return this.#run(
      transaction,
      `INSERT INTO sessions
         (id, account_id, family_id, refresh_hash, signed_in_at, last_used_at, user_agent)
       VALUES (:id, :accountId, :familyId, :refreshHash, :signedInAt, :lastUsedAt, :userAgent)`,
      { ...session, lastUsedAt: lastUsedAt ?? session.signedInAt } as Record<string, unknown>,
    );
  }

  async #run(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  #asAuth<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      return work(transaction);
    });
  }

  static #token(token: EmailToken): Record<string, unknown> {
    return { tokenHash: token.hash, tokenKind: token.kind, tokenExpiresAt: token.expiresAt };
  }
}
