/* eslint-disable max-classes-per-file, class-methods-use-this, max-len */
import { randomUUID } from 'node:crypto';

import type {
  AlertRecord,
  AlertStore,
  AuditLog,
  CatalogRecord,
  CatalogStatus,
  CatalogStore,
  CatalogType,
  CustomerDirectory,
  CustomerPublic,
  DoseRecord,
  DoseStatus,
  DoseStore,
  InventoryStore,
  Mailbox,
  PayoutRecord,
  PayoutState,
  PayoutStore,
} from '@x-nurse/application';
import type {
  CustomerAccount, CustomerStore, OperatorAccount, OperatorStore, StoredToken,
} from '@x-nurse/domain';
import { Sequelize } from 'sequelize';

import { insertAuditEvent } from './audit-log';

class Sql {
  constructor(private readonly db: Sequelize) {}

  async rows(statement: string, replacements: Record<string, unknown> = {}): Promise<Record<string, unknown>[]> {
    const result = await this.db.query(statement, { replacements });
    const records = result[0];
    if (!Array.isArray(records)) {
      return [];
    }
    return records.filter((row): row is Record<string, unknown> => (
      typeof row === 'object' && row !== null
    ));
  }

  async run(statement: string, replacements: Record<string, unknown>): Promise<void> {
    await this.db.query(statement, { replacements });
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : String(value);
}

function nullableText(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

function asDate(value: unknown): Date {
  if (value instanceof Date) {
    return value;
  }
  return new Date(text(value));
}

function flag(value: unknown): boolean {
  return value === true;
}

function catalogType(value: unknown): CatalogType {
  if (value === 'supplement') {
    return 'supplement';
  }
  if (value === 'peptide') {
    return 'peptide';
  }
  throw new Error('Unexpected catalog type');
}

function catalogStatus(value: unknown): CatalogStatus {
  if (value === 'published') {
    return 'published';
  }
  if (value === 'draft') {
    return 'draft';
  }
  throw new Error('Unexpected catalog status');
}

function doseStatus(value: unknown): DoseStatus {
  if (value === 'done' || value === 'skipped' || value === 'late' || value === 'pending') {
    return value;
  }
  throw new Error('Unexpected dose status');
}

function payoutState(value: unknown): PayoutState {
  if (value === 'approved' || value === 'rejected' || value === 'pending') {
    return value;
  }
  throw new Error('Unexpected payout state');
}

function catalogFrom(row: Record<string, unknown>): CatalogRecord {
  return {
    id: text(row.id),
    slug: text(row.slug),
    name: text(row.name),
    type: catalogType(row.product_type),
    summary: text(row.summary),
    category: text(row.category),
    status: catalogStatus(row.status),
    updatedAt: text(row.updated_at),
  };
}

export class PostgresCatalog implements CatalogStore {
  private readonly sql: Sql;

  constructor(db: Sequelize) {
    this.sql = new Sql(db);
  }

  async insert(record: CatalogRecord): Promise<void> {
    await this.sql.run(
      `INSERT INTO catalog_products (
        id, slug, name, product_type, summary, category, status, updated_at
      ) VALUES (
        :id, :slug, :name, :type, :summary, :category, :status, :updatedAt
      )`,
      record,
    );
  }

  async findById(id: string): Promise<CatalogRecord | null> {
    const rows = await this.sql.rows(
      'SELECT * FROM catalog_products WHERE id = :id',
      { id },
    );
    const row = rows[0];
    return row ? catalogFrom(row) : null;
  }

  async findBySlug(slug: string): Promise<CatalogRecord | null> {
    const rows = await this.sql.rows(
      'SELECT * FROM catalog_products WHERE slug = :slug',
      { slug },
    );
    const row = rows[0];
    return row ? catalogFrom(row) : null;
  }

  async save(record: CatalogRecord): Promise<void> {
    await this.sql.run(
      `UPDATE catalog_products
       SET slug = :slug, name = :name, product_type = :type, summary = :summary,
           category = :category, status = :status, updated_at = :updatedAt
       WHERE id = :id`,
      record,
    );
  }

  async listPublished(): Promise<CatalogRecord[]> {
    const rows = await this.sql.rows(
      'SELECT * FROM catalog_products WHERE status = \'published\' ORDER BY name',
    );
    return rows.map(catalogFrom);
  }

  async listAll(): Promise<CatalogRecord[]> {
    const rows = await this.sql.rows('SELECT * FROM catalog_products ORDER BY name');
    return rows.map(catalogFrom);
  }
}

function accountFrom(row: Record<string, unknown>): CustomerAccount {
  return {
    id: text(row.id),
    email: text(row.email),
    passwordHash: nullableText(row.password_hash),
    emailConfirmed: flag(row.email_confirmed),
    googleSubject: nullableText(row.google_subject),
    groupId: text(row.group_id),
    timeZone: text(row.time_zone),
    confirmationMode: 'manual',
  };
}

export class PostgresCustomers implements CustomerStore, CustomerDirectory {
  private readonly sql: Sql;

  constructor(db: Sequelize) {
    this.sql = new Sql(db);
  }

  async createAccount(account: CustomerAccount): Promise<void> {
    await this.sql.run(
      `INSERT INTO customer_accounts (
        id, email, password_hash, email_confirmed, google_subject, group_id, time_zone, display_name
      ) VALUES (
        :id, :email, :passwordHash, :emailConfirmed, :googleSubject, :groupId, :timeZone, :displayName
      )`,
      { ...account, displayName: '' },
    );
  }

  async findAccountByEmail(email: string): Promise<CustomerAccount | null> {
    const rows = await this.sql.rows(
      'SELECT * FROM customer_accounts WHERE email = :email',
      { email },
    );
    const row = rows[0];
    return row ? accountFrom(row) : null;
  }

  async findAccountById(id: string): Promise<CustomerAccount | null> {
    const rows = await this.sql.rows(
      'SELECT * FROM customer_accounts WHERE id = :id',
      { id },
    );
    const row = rows[0];
    return row ? accountFrom(row) : null;
  }

  async findAccountByGoogleSubject(subject: string): Promise<CustomerAccount | null> {
    const rows = await this.sql.rows(
      'SELECT * FROM customer_accounts WHERE google_subject = :subject',
      { subject },
    );
    const row = rows[0];
    return row ? accountFrom(row) : null;
  }

  async saveAccount(account: CustomerAccount): Promise<void> {
    await this.sql.run(
      `UPDATE customer_accounts
       SET email = :email, password_hash = :passwordHash, email_confirmed = :emailConfirmed,
           google_subject = :googleSubject, group_id = :groupId, time_zone = :timeZone
       WHERE id = :id`,
      account,
    );
  }

  async saveToken(token: StoredToken): Promise<void> {
    await this.sql.run(
      `INSERT INTO customer_tokens (hash, account_id, kind, expires_at)
       VALUES (:hash, :accountId, :kind, :expiresAt)`,
      token,
    );
  }

  async findToken(hash: string, kind: StoredToken['kind']): Promise<StoredToken | null> {
    const rows = await this.sql.rows(
      'SELECT * FROM customer_tokens WHERE hash = :hash AND kind = :kind',
      { hash, kind },
    );
    const row = rows[0];
    if (!row) {
      return null;
    }
    const storedKind = text(row.kind);
    if (storedKind !== 'confirmation' && storedKind !== 'recovery' && storedKind !== 'refresh') {
      return null;
    }
    return {
      hash: text(row.hash),
      accountId: text(row.account_id),
      kind: storedKind,
      expiresAt: asDate(row.expires_at),
    };
  }

  async deleteToken(hash: string): Promise<void> {
    await this.sql.run('DELETE FROM customer_tokens WHERE hash = :hash', { hash });
  }

  async deleteTokensForAccount(accountId: string, kind: StoredToken['kind']): Promise<void> {
    await this.sql.run(
      'DELETE FROM customer_tokens WHERE account_id = :accountId AND kind = :kind',
      { accountId, kind },
    );
  }

  async savePublic(profile: CustomerPublic): Promise<void> {
    await this.sql.run(
      'UPDATE customer_accounts SET display_name = :displayName WHERE id = :id',
      profile,
    );
  }

  async findPublicById(accountId: string): Promise<CustomerPublic | null> {
    const rows = await this.sql.rows(
      'SELECT id, email, display_name, group_id FROM customer_accounts WHERE id = :accountId',
      { accountId },
    );
    const row = rows[0];
    return row ? this.publicFrom(row) : null;
  }

  async listPublic(): Promise<CustomerPublic[]> {
    const rows = await this.sql.rows(
      'SELECT id, email, display_name, group_id FROM customer_accounts ORDER BY email',
    );
    return rows.map((row) => this.publicFrom(row));
  }

  private publicFrom(row: Record<string, unknown>): CustomerPublic {
    return {
      id: text(row.id),
      email: text(row.email),
      displayName: text(row.display_name),
      groupId: text(row.group_id),
    };
  }
}

function operatorFrom(row: Record<string, unknown>): OperatorAccount {
  return {
    id: text(row.id),
    email: text(row.email),
    passwordHash: text(row.password_hash),
    totpSecret: nullableText(row.totp_secret),
  };
}

export class PostgresOperators implements OperatorStore {
  private readonly sql: Sql;

  constructor(db: Sequelize) {
    this.sql = new Sql(db);
  }

  async create(account: OperatorAccount): Promise<void> {
    await this.sql.run(
      `INSERT INTO operators (id, email, password_hash, totp_secret)
       VALUES (:id, :email, :passwordHash, :totpSecret)`,
      account,
    );
  }

  async findByEmail(email: string): Promise<OperatorAccount | null> {
    const rows = await this.sql.rows('SELECT * FROM operators WHERE email = :email', { email });
    const row = rows[0];
    return row ? operatorFrom(row) : null;
  }

  async findById(id: string): Promise<OperatorAccount | null> {
    const rows = await this.sql.rows('SELECT * FROM operators WHERE id = :id', { id });
    const row = rows[0];
    return row ? operatorFrom(row) : null;
  }

  async save(account: OperatorAccount): Promise<void> {
    await this.sql.run(
      `UPDATE operators
       SET email = :email, password_hash = :passwordHash, totp_secret = :totpSecret
       WHERE id = :id`,
      account,
    );
  }
}

export class PostgresPayouts implements PayoutStore {
  private readonly sql: Sql;

  constructor(db: Sequelize) {
    this.sql = new Sql(db);
  }

  async insert(record: PayoutRecord): Promise<void> {
    await this.sql.run(
      'INSERT INTO payouts (id, state) VALUES (:id, :state)',
      record,
    );
  }

  async findById(id: string): Promise<PayoutRecord | null> {
    const rows = await this.sql.rows('SELECT * FROM payouts WHERE id = :id', { id });
    const row = rows[0];
    if (!row) {
      return null;
    }
    return { id: text(row.id), state: payoutState(row.state) };
  }

  async save(record: PayoutRecord): Promise<void> {
    await this.sql.run('UPDATE payouts SET state = :state WHERE id = :id', record);
  }
}

export class PostgresAudit implements AuditLog {
  constructor(private readonly db: Sequelize) {}

  async append(entry: {
    id: string;
    operatorId: string;
    action: string;
    target: string;
    at: Date;
  }): Promise<void> {
    await insertAuditEvent(this.db, {
      id: entry.id,
      operatorId: entry.operatorId,
      roles: ['admin'],
      action: entry.action,
      target: entry.target,
      before: null,
      after: null,
      at: entry.at,
      from: 'api',
      result: 'allowed',
      correlationId: entry.id,
    });
  }

  async list(): Promise<Array<{
    id: string;
    operatorId: string;
    action: string;
    target: string;
    at: string;
  }>> {
    const sql = new Sql(this.db);
    const rows = await sql.rows(
      `SELECT id, operator_id, action, target, occurred_at
       FROM audit_events ORDER BY occurred_at DESC`,
    );
    return rows.map((row) => ({
      id: text(row.id),
      operatorId: text(row.operator_id),
      action: text(row.action),
      target: text(row.target),
      at: asDate(row.occurred_at).toISOString(),
    }));
  }
}

export class PostgresDoses implements DoseStore {
  private readonly sql: Sql;

  constructor(db: Sequelize) {
    this.sql = new Sql(db);
  }

  async listForAccount(accountId: string): Promise<DoseRecord[]> {
    const rows = await this.sql.rows(
      'SELECT id, label, status FROM customer_doses WHERE account_id = :accountId ORDER BY label',
      { accountId },
    );
    return rows.map((row) => ({
      id: text(row.id),
      label: text(row.label),
      status: doseStatus(row.status),
    }));
  }

  async insert(accountId: string, dose: DoseRecord): Promise<void> {
    await this.sql.run(
      `INSERT INTO customer_doses (id, account_id, label, status)
       VALUES (:id, :accountId, :label, :status)`,
      { ...dose, accountId },
    );
  }
}

class LabelStore {
  constructor(private readonly sql: Sql, private readonly table: string) {}

  async listForAccount(accountId: string): Promise<AlertRecord[]> {
    const rows = await this.sql.rows(
      `SELECT id, label FROM ${this.table} WHERE account_id = :accountId ORDER BY label`,
      { accountId },
    );
    return rows.map((row) => ({ id: text(row.id), label: text(row.label) }));
  }

  async insert(accountId: string, item: AlertRecord): Promise<void> {
    await this.sql.run(
      `INSERT INTO ${this.table} (id, account_id, label) VALUES (:id, :accountId, :label)`,
      { ...item, accountId },
    );
  }
}

export class PostgresAlerts implements AlertStore {
  private readonly labels: LabelStore;

  constructor(db: Sequelize) {
    this.labels = new LabelStore(new Sql(db), 'customer_alerts');
  }

  listForAccount(accountId: string): Promise<AlertRecord[]> {
    return this.labels.listForAccount(accountId);
  }

  insert(accountId: string, alert: AlertRecord): Promise<void> {
    return this.labels.insert(accountId, alert);
  }
}

export class PostgresInventory implements InventoryStore {
  private readonly labels: LabelStore;

  constructor(db: Sequelize) {
    this.labels = new LabelStore(new Sql(db), 'customer_inventory');
  }

  listForAccount(accountId: string): Promise<AlertRecord[]> {
    return this.labels.listForAccount(accountId);
  }

  insert(accountId: string, item: AlertRecord): Promise<void> {
    return this.labels.insert(accountId, item);
  }
}

export class PostgresMailbox implements Mailbox {
  private readonly sql: Sql;

  constructor(db: Sequelize) {
    this.sql = new Sql(db);
  }

  async save(email: string, kind: 'confirmation' | 'recovery', link: string): Promise<void> {
    await this.sql.run(
      `INSERT INTO mailbox_messages (id, email, kind, link, saved_at)
       VALUES (:id, :email, :kind, :link, :savedAt)`,
      {
        id: randomUUID(), email, kind, link, savedAt: new Date(),
      },
    );
  }

  async latest(email: string, kind: 'confirmation' | 'recovery'): Promise<string | null> {
    const rows = await this.sql.rows(
      `SELECT link FROM mailbox_messages
       WHERE email = :email AND kind = :kind
       ORDER BY saved_at DESC`,
      { email, kind },
    );
    const row = rows[0];
    return row ? text(row.link) : null;
  }
}
