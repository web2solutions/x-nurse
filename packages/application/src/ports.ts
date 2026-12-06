export interface Clock {
  now(): Date;
}

export interface IdSource {
  next(): string;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(passwordHash: string, password: string): Promise<boolean>;
}

export interface TokenCodec {
  newToken(): string;
  hash(token: string): string;
}

export interface AccessIssuer {
  sign(accountId: string, expiresAt: Date): string;
}

export type AccessAudience = 'app' | 'admin';

export interface AccessReader {
  read(
    token: string,
    audience: AccessAudience,
    now: Date,
  ): { accountId: string } | null;
}

export type CatalogType = 'peptide' | 'supplement';
export type CatalogStatus = 'draft' | 'published';

export type CatalogRecord = {
  id: string;
  slug: string;
  name: string;
  type: CatalogType;
  summary: string;
  category: string;
  status: CatalogStatus;
  updatedAt: string;
};

export interface CatalogStore {
  insert(record: CatalogRecord): Promise<void>;
  findById(id: string): Promise<CatalogRecord | null>;
  findBySlug(slug: string): Promise<CatalogRecord | null>;
  save(record: CatalogRecord): Promise<void>;
  listPublished(): Promise<CatalogRecord[]>;
  listAll(): Promise<CatalogRecord[]>;
}

export type CustomerPublic = {
  id: string;
  email: string;
  displayName: string;
  groupId: string;
};

export interface CustomerDirectory {
  savePublic(profile: CustomerPublic): Promise<void>;
  findPublicById(accountId: string): Promise<CustomerPublic | null>;
  listPublic(): Promise<CustomerPublic[]>;
}

export type DoseStatus = 'pending' | 'done' | 'skipped' | 'late';

export type DoseRecord = {
  id: string;
  label: string;
  status: DoseStatus;
};

export interface DoseStore {
  listForAccount(accountId: string): Promise<DoseRecord[]>;
  insert(accountId: string, dose: DoseRecord): Promise<void>;
}

export type AlertRecord = {
  id: string;
  label: string;
};

export interface AlertStore {
  listForAccount(accountId: string): Promise<AlertRecord[]>;
  insert(accountId: string, alert: AlertRecord): Promise<void>;
}

export interface InventoryStore {
  listForAccount(accountId: string): Promise<AlertRecord[]>;
  insert(accountId: string, item: AlertRecord): Promise<void>;
}

export type PayoutState = 'pending' | 'approved' | 'rejected';

export type PayoutRecord = {
  id: string;
  state: PayoutState;
};

export interface PayoutStore {
  insert(record: PayoutRecord): Promise<void>;
  findById(id: string): Promise<PayoutRecord | null>;
  save(record: PayoutRecord): Promise<void>;
}

export type AuditRow = {
  id: string;
  operatorId: string;
  action: string;
  target: string;
  at: string;
};

export interface AuditLog {
  append(entry: {
    id: string;
    operatorId: string;
    action: string;
    target: string;
    at: Date;
  }): Promise<void>;
  list(): Promise<AuditRow[]>;
}

export interface Mailbox {
  save(email: string, kind: 'confirmation' | 'recovery', link: string): Promise<void>;
  latest(email: string, kind: 'confirmation' | 'recovery'): Promise<string | null>;
}

export type GoogleIdentity = { subject: string; email: string };

export interface GoogleVerifier {
  verify(idToken: string): Promise<GoogleIdentity | null>;
}
