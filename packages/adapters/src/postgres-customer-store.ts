import type { CustomerAccount, CustomerStore, StoredToken } from '@x-nurse/domain';
import type { DisplayNames, StoredPublicAccount } from '@x-nurse/application';
import type CustomerConnection from './customer-connection';
import StoredInstant from './stored-instant';

const accountColumns = `id, group_id, email, password_hash, email_confirmed, google_subject,
  display_name, time_zone, confirmation_mode`;

function accountFrom(row: Record<string, unknown>): CustomerAccount {
  const id = typeof row.id === 'string' ? row.id : '';
  const groupId = typeof row.group_id === 'string' ? row.group_id : '';
  const email = typeof row.email === 'string' ? row.email : '';
  const timeZone = typeof row.time_zone === 'string' ? row.time_zone : '';
  const mode = typeof row.confirmation_mode === 'string' ? row.confirmation_mode : '';
  if (!id || !groupId || !email || !timeZone || mode !== 'manual') {
    throw new Error('Stored account is incomplete');
  }
  return {
    id,
    groupId,
    email,
    timeZone,
    confirmationMode: 'manual',
    passwordHash: typeof row.password_hash === 'string' ? row.password_hash : null,
    emailConfirmed: row.email_confirmed === true || row.email_confirmed === 't',
    googleSubject: typeof row.google_subject === 'string' ? row.google_subject : null,
  };
}

export default class PostgresCustomerStore implements CustomerStore, DisplayNames {
  private readonly instants = new StoredInstant();

  private readonly connection: CustomerConnection;

  constructor(connection: CustomerConnection) {
    this.connection = connection;
  }

  async createAccount(account: CustomerAccount): Promise<void> {
    await this.connection.work(account.groupId, async (transaction) => {
      await this.connection.query(
        `INSERT INTO groups (id, group_id, name, time_zone, confirmation_mode)
         VALUES (:id, :groupId, :name, :timeZone, :confirmationMode)`,
        {
          id: account.groupId,
          groupId: account.groupId,
          name: account.email,
          timeZone: account.timeZone,
          confirmationMode: account.confirmationMode,
        },
        transaction,
      );
      await this.connection.query(
        `INSERT INTO accounts (
           id, group_id, email, password_hash, email_confirmed, google_subject,
           display_name, time_zone, confirmation_mode
         ) VALUES (
           :id, :groupId, :email, :passwordHash, :emailConfirmed, :googleSubject,
           :displayName, :timeZone, :confirmationMode
         )`,
        {
          id: account.id,
          groupId: account.groupId,
          email: account.email,
          passwordHash: account.passwordHash,
          emailConfirmed: account.emailConfirmed,
          googleSubject: account.googleSubject,
          displayName: '',
          timeZone: account.timeZone,
          confirmationMode: account.confirmationMode,
        },
        transaction,
      );
    });
  }

  async findAccountByEmail(email: string): Promise<CustomerAccount | null> {
    return this.findOne('email = :email', { email });
  }

  async findAccountById(id: string): Promise<CustomerAccount | null> {
    return this.findOne('id = :id', { id });
  }

  async findAccountByGoogleSubject(subject: string): Promise<CustomerAccount | null> {
    return this.findOne('google_subject = :subject', { subject });
  }

  async saveAccount(account: CustomerAccount): Promise<void> {
    await this.connection.work(account.groupId, async (transaction) => {
      const rows = await this.connection.query(
        `UPDATE accounts
         SET email = :email,
             password_hash = :passwordHash,
             email_confirmed = :emailConfirmed,
             google_subject = :googleSubject,
             time_zone = :timeZone,
             confirmation_mode = :confirmationMode
         WHERE id = :id
         RETURNING id`,
        {
          id: account.id,
          email: account.email,
          passwordHash: account.passwordHash,
          emailConfirmed: account.emailConfirmed,
          googleSubject: account.googleSubject,
          timeZone: account.timeZone,
          confirmationMode: account.confirmationMode,
        },
        transaction,
      );
      if (!rows[0]) {
        throw new Error('Account was not stored');
      }
    });
  }

  async saveDisplayName(accountId: string, displayName: string): Promise<void> {
    const name = displayName.trim();
    if (name.length === 0) {
      throw new Error('Display name is required');
    }
    const account = await this.findAccountById(accountId);
    if (!account) {
      throw new Error('Account was not stored');
    }
    await this.connection.work(account.groupId, async (transaction) => {
      await this.connection.query(
        'UPDATE accounts SET display_name = :name WHERE id = :id',
        { name, id: account.id },
        transaction,
      );
      await this.connection.query(
        'UPDATE groups SET name = :name WHERE id = :groupId',
        { name, groupId: account.groupId },
        transaction,
      );
      const rows = await this.connection.query(
        'SELECT name FROM groups WHERE id = :groupId',
        { groupId: account.groupId },
        transaction,
      );
      const stored = rows[0];
      if (!stored || stored.name !== name) {
        throw new Error('Group name was not stored');
      }
    });
  }

  async readPublicByEmail(email: string): Promise<StoredPublicAccount | null> {
    const rows = await this.connection.work(null, (transaction) => (
      this.connection.query(
        'SELECT id, email, display_name FROM accounts WHERE email = :email',
        { email },
        transaction,
      )
    ));
    const row = rows[0];
    if (!row) {
      return null;
    }
    const accountId = typeof row.id === 'string' ? row.id : '';
    const storedEmail = typeof row.email === 'string' ? row.email : '';
    const displayName = typeof row.display_name === 'string' ? row.display_name : '';
    if (accountId.length === 0 || storedEmail.length === 0 || displayName.length === 0) {
      return null;
    }
    return { accountId, email: storedEmail, displayName };
  }

  async saveToken(token: StoredToken): Promise<void> {
    await this.connection.work(null, (transaction) => this.connection.query(
      `INSERT INTO auth_tokens (hash, account_id, kind, expires_at)
       VALUES (:hash, :accountId, :kind, :expiresAt)`,
      {
        hash: token.hash,
        accountId: token.accountId,
        kind: token.kind,
        expiresAt: token.expiresAt,
      },
      transaction,
    ));
  }

  async findToken(hash: string, kind: StoredToken['kind']): Promise<StoredToken | null> {
    const rows = await this.connection.work(null, (transaction) => this.connection.query(
      `SELECT hash, account_id, expires_at
       FROM auth_tokens
       WHERE hash = :hash AND kind = :kind`,
      { hash, kind },
      transaction,
    ));
    const row = rows[0];
    if (!row || typeof row.hash !== 'string' || typeof row.account_id !== 'string') {
      return null;
    }
    return {
      hash: row.hash,
      accountId: row.account_id,
      kind,
      expiresAt: this.instants.read(row.expires_at),
    };
  }

  async deleteToken(hash: string): Promise<void> {
    await this.connection.work(null, (transaction) => this.connection.query(
      'DELETE FROM auth_tokens WHERE hash = :hash',
      { hash },
      transaction,
    ));
  }

  async deleteTokensForAccount(accountId: string, kind: StoredToken['kind']): Promise<void> {
    await this.connection.work(null, (transaction) => this.connection.query(
      'DELETE FROM auth_tokens WHERE account_id = :accountId AND kind = :kind',
      { accountId, kind },
      transaction,
    ));
  }

  private async findOne(
    predicate: string,
    replacements: Record<string, unknown>,
  ): Promise<CustomerAccount | null> {
    const rows = await this.connection.work(null, (transaction) => this.connection.query(
      `SELECT ${accountColumns} FROM accounts WHERE ${predicate}`,
      replacements,
      transaction,
    ));
    const row = rows[0];
    if (!row) {
      return null;
    }
    return accountFrom(row);
  }
}
