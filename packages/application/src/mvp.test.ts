/* eslint-disable max-classes-per-file, class-methods-use-this, max-len */
import type { CustomerAccount, OperatorAccount, StoredToken } from '@x-nurse/domain';
import { describe, expect, it } from 'vitest';

import { MvpApplication, type MvpPorts } from './mvp';
import type {
  AccessReader,
  AlertRecord,
  AuditRow,
  CatalogRecord,
  CustomerPublic,
  DoseRecord,
  GoogleIdentity,
} from './ports';

const now = new Date('2026-12-06T15:00:00.000Z');
const password = 'correct horse battery staple';

class Clock {
  now(): Date {
    return now;
  }
}

class Ids {
  private n = 0;

  constructor(private readonly pinned: string | null = null) {}

  next(): string {
    if (this.pinned) {
      return this.pinned;
    }
    this.n += 1;
    return `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`;
  }
}

class Passwords {
  hash(secret: string): Promise<string> {
    return Promise.resolve(`hashed:${secret}`);
  }

  verify(passwordHash: string, secret: string): Promise<boolean> {
    return Promise.resolve(passwordHash === `hashed:${secret}`);
  }
}

class Tokens {
  private n = 0;

  newToken(): string {
    this.n += 1;
    return `token-${this.n}`;
  }

  hash(token: string): string {
    return `h:${token}`;
  }
}

class Issuer {
  sign(accountId: string, expiresAt: Date): string {
    return `${accountId}|${expiresAt.toISOString()}`;
  }
}

class Reader implements AccessReader {
  read(token: string, audience: 'app' | 'admin'): { accountId: string } | null {
    const [accountId, stamp] = token.split('|');
    const expires = new Date(stamp ?? '');
    if (!accountId || Number.isNaN(expires.getTime()) || expires.getTime() < now.getTime()) {
      return null;
    }
    if (audience.length === 0) {
      return null;
    }
    return { accountId };
  }
}

class Catalog {
  rows: CatalogRecord[] = [];

  async insert(record: CatalogRecord): Promise<void> {
    this.rows.push(record);
  }

  async findById(id: string): Promise<CatalogRecord | null> {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async findBySlug(slug: string): Promise<CatalogRecord | null> {
    return this.rows.find((row) => row.slug === slug) ?? null;
  }

  async save(record: CatalogRecord): Promise<void> {
    this.rows = this.rows.map((row) => (row.id === record.id ? record : row));
  }

  async listPublished(): Promise<CatalogRecord[]> {
    return this.rows.filter((row) => row.status === 'published');
  }

  async listAll(): Promise<CatalogRecord[]> {
    return [...this.rows];
  }
}

class Accounts {
  rows: CustomerAccount[] = [];

  tokens: StoredToken[] = [];

  dropNextWrite = false;

  missSecondFind = false;

  private finds = 0;

  async createAccount(account: CustomerAccount): Promise<void> {
    if (this.dropNextWrite) {
      this.dropNextWrite = false;
      return;
    }
    this.rows.push(account);
  }

  async findAccountByEmail(email: string): Promise<CustomerAccount | null> {
    const found = this.rows.find((row) => row.email === email) ?? null;
    if (!this.missSecondFind) {
      return found;
    }
    this.finds += 1;
    if (this.finds % 2 === 0) {
      return null;
    }
    return found;
  }

  async findAccountById(id: string): Promise<CustomerAccount | null> {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async findAccountByGoogleSubject(subject: string): Promise<CustomerAccount | null> {
    return this.rows.find((row) => row.googleSubject === subject) ?? null;
  }

  async saveAccount(account: CustomerAccount): Promise<void> {
    this.rows = this.rows.map((row) => (row.id === account.id ? account : row));
  }

  async saveToken(token: StoredToken): Promise<void> {
    this.tokens.push(token);
  }

  async findToken(hash: string, kind: StoredToken['kind']): Promise<StoredToken | null> {
    return this.tokens.find((token) => token.hash === hash && token.kind === kind) ?? null;
  }

  async deleteToken(hash: string): Promise<void> {
    this.tokens = this.tokens.filter((token) => token.hash !== hash);
  }

  async deleteTokensForAccount(accountId: string, kind: StoredToken['kind']): Promise<void> {
    this.tokens = this.tokens.filter((token) => token.accountId !== accountId || token.kind !== kind);
  }
}

class Directory {
  rows = new Map<string, CustomerPublic>();

  async savePublic(profile: CustomerPublic): Promise<void> {
    this.rows.set(profile.id, profile);
  }

  async findPublicById(accountId: string): Promise<CustomerPublic | null> {
    return this.rows.get(accountId) ?? null;
  }

  async listPublic(): Promise<CustomerPublic[]> {
    return [...this.rows.values()];
  }

  remember(account: CustomerAccount, displayName: string): void {
    this.rows.set(account.id, {
      id: account.id,
      email: account.email,
      displayName,
      groupId: account.groupId,
    });
  }
}

class Doses {
  rows: Array<DoseRecord & { accountId: string }> = [];

  async listForAccount(accountId: string): Promise<DoseRecord[]> {
    return this.rows.filter((row) => row.accountId === accountId);
  }

  async insert(accountId: string, dose: DoseRecord): Promise<void> {
    this.rows.push({ ...dose, accountId });
  }
}

class Labels {
  rows: Array<AlertRecord & { accountId: string }> = [];

  async listForAccount(accountId: string): Promise<AlertRecord[]> {
    return this.rows.filter((row) => row.accountId === accountId);
  }

  async insert(accountId: string, item: AlertRecord): Promise<void> {
    this.rows.push({ ...item, accountId });
  }
}

class Payouts {
  rows: Array<{ id: string; state: 'pending' | 'approved' | 'rejected' }> = [];

  async insert(record: { id: string; state: 'pending' | 'approved' | 'rejected' }): Promise<void> {
    this.rows.push(record);
  }

  async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async save(record: { id: string; state: 'pending' | 'approved' | 'rejected' }): Promise<void> {
    this.rows = this.rows.map((row) => (row.id === record.id ? record : row));
  }
}

class Audit {
  rows: AuditRow[] = [];

  async append(entry: {
    id: string; operatorId: string; action: string; target: string; at: Date;
  }): Promise<void> {
    this.rows.push({
      id: entry.id,
      operatorId: entry.operatorId,
      action: entry.action,
      target: entry.target,
      at: entry.at.toISOString(),
    });
  }

  async list(): Promise<AuditRow[]> {
    return [...this.rows];
  }
}

class Mail {
  links: Array<{ email: string; kind: string; link: string }> = [];

  async save(email: string, kind: 'confirmation' | 'recovery', link: string): Promise<void> {
    this.links.push({ email, kind, link });
  }

  async latest(email: string, kind: 'confirmation' | 'recovery'): Promise<string | null> {
    const found = this.links.filter((link) => link.email === email && link.kind === kind);
    return found[found.length - 1]?.link ?? null;
  }
}

class Operators {
  rows: OperatorAccount[] = [];

  missSecond = false;

  private finds = 0;

  async create(account: OperatorAccount): Promise<void> {
    this.rows.push(account);
  }

  async findByEmail(email: string): Promise<OperatorAccount | null> {
    this.finds += 1;
    if (this.missSecond && this.finds % 2 === 0) {
      return null;
    }
    return this.rows.find((row) => row.email === email) ?? null;
  }

  async findById(id: string): Promise<OperatorAccount | null> {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async save(account: OperatorAccount): Promise<void> {
    this.rows = this.rows.map((row) => (row.id === account.id ? account : row));
  }
}

class Google {
  identity: GoogleIdentity | null = null;

  async verify(): Promise<GoogleIdentity | null> {
    return this.identity;
  }
}

function world(pinned: string | null = null) {
  const accounts = new Accounts();
  const directory = new Directory();
  const operators = new Operators();
  const google = new Google();
  const ports: MvpPorts = {
    catalog: new Catalog(),
    accounts,
    directory,
    operators,
    payouts: new Payouts(),
    audit: new Audit(),
    doses: new Doses(),
    alerts: new Labels(),
    inventory: new Labels(),
    clock: new Clock(),
    ids: new Ids(pinned),
    passwords: new Passwords(),
    tokens: new Tokens(),
    mailbox: new Mail(),
    google,
    appIssuer: new Issuer(),
    adminIssuer: new Issuer(),
    access: new Reader(),
    appOrigin: 'http://127.0.0.1:5176',
  };
  return {
    app: new MvpApplication(ports),
    accounts,
    directory,
    operators,
    google,
    catalog: ports.catalog,
    doses: ports.doses,
    alerts: ports.alerts,
    inventory: ports.inventory,
    payouts: ports.payouts,
    mailbox: ports.mailbox,
  };
}

describe('mvp application', () => {
  it('stores catalog, accounts, doses, and office decisions', async () => {
    const box = world();
    expect(await box.app.listPublishedCatalog()).toEqual({ products: [] });
    expect(await box.app.createCatalogDraft('op', {
      name: ' ', slug: ' ', type: 'peptide', summary: '', category: '',
    })).toEqual({ status: 'rejected' });
    expect(await box.app.createCatalogDraft('op', {
      name: 'BPC', slug: 'Bad Slug', type: 'peptide', summary: '', category: '',
    })).toEqual({ status: 'rejected' });

    const draft = await box.app.createCatalogDraft('op', {
      name: 'BPC-157',
      slug: 'bpc-157',
      type: 'peptide',
      summary: 'Resumo',
      category: 'recuperacao',
    });
    expect(draft.status).toBe('created');
    if (draft.status !== 'created') {
      return;
    }
    expect(await box.app.createCatalogDraft('op', {
      name: 'Outro', slug: 'bpc-157', type: 'supplement', summary: '', category: '',
    })).toEqual({ status: 'rejected' });
    expect(await box.app.publishCatalogProduct('op', 'missing')).toEqual({ status: 'missing' });
    const published = await box.app.publishCatalogProduct('op', draft.id);
    expect(published).toEqual({ status: 'published', id: draft.id, state: 'published' });
    const listed = await box.app.listPublishedCatalog();
    expect(listed.products.map((product) => product.id)).toEqual([draft.id]);
    expect(listed.products[0]?.id).not.toBe('productId');
    expect((await box.app.listOfficeCatalog()).products).toHaveLength(1);

    expect(await box.app.registerCustomer({
      email: 'a@b.c', password: 'short', displayName: 'Ana', timeZone: 'UTC',
    })).toEqual({ status: 'rejected' });
    expect(await box.app.registerCustomer({
      email: 'a@b.c', password, displayName: ' ', timeZone: 'UTC',
    })).toEqual({ status: 'rejected' });
    expect(await box.app.registerCustomer({
      email: 'not-an-email', password, displayName: 'Ana', timeZone: 'UTC',
    })).toEqual({ status: 'rejected' });
    box.accounts.dropNextWrite = true;
    expect(await box.app.registerCustomer({
      email: 'lost@example.com', password, displayName: 'Lost', timeZone: 'UTC',
    })).toEqual({ status: 'rejected' });

    expect(await box.app.registerCustomer({
      email: 'Ana@Example.com', password, displayName: 'Ana', timeZone: 'America/Sao_Paulo',
    })).toEqual({ status: 'confirmation_required' });
    expect(await box.app.registerCustomer({
      email: 'ana@example.com', password, displayName: 'Ana', timeZone: 'UTC',
    })).toEqual({ status: 'rejected' });
    expect(await box.app.signInCustomer({ email: 'ana@example.com', password })).toEqual({
      status: 'confirmation_required',
    });
    expect(await box.app.confirmCustomer('nope')).toEqual({ status: 'rejected' });
    const link = await box.app.latestConfirmation('ana@example.com');
    expect(link).toHaveProperty('link');
    if (!('link' in link)) {
      return;
    }
    const token = new URL(link.link).searchParams.get('token') ?? '';
    expect(await box.app.confirmCustomer(token)).toEqual({ status: 'confirmed' });
    expect(await box.app.latestConfirmation('missing@example.com')).toEqual({ status: 'missing' });
    expect(await box.app.signInCustomer({ email: 'ana@example.com', password: 'wrong-password-here' }))
      .toEqual({ status: 'rejected' });
    const signed = await box.app.signInCustomer({ email: 'ana@example.com', password });
    expect(signed.status).toBe('signed_in');
    if (signed.status !== 'signed_in') {
      return;
    }
    expect(signed.displayName).toBe('Ana');
    expect(signed.accessToken.startsWith('account-1')).toBe(false);
    const account = await box.accounts.findAccountByEmail('ana@example.com');
    expect(account).not.toBeNull();
    if (!account) {
      return;
    }
    await box.directory.savePublic({
      id: account.id, email: account.email, displayName: '', groupId: account.groupId,
    });
    const namedByEmail = await box.app.signInCustomer({ email: 'ana@example.com', password });
    expect(namedByEmail.status === 'signed_in' && namedByEmail.displayName).toBe(account.email);
    box.directory.rows.delete(account.id);
    const withoutProfile = await box.app.signInCustomer({ email: 'ana@example.com', password });
    expect(withoutProfile.status === 'signed_in' && withoutProfile.displayName).toBe(account.email);
    box.accounts.missSecondFind = true;
    expect(await box.app.signInCustomer({ email: 'ana@example.com', password }))
      .toEqual({ status: 'rejected' });
    box.accounts.missSecondFind = false;

    expect(await box.app.customerHome('missing')).toEqual({ status: 'missing' });
    await box.doses.insert(account.id, { id: 'dose-real', label: 'Manhã', status: 'pending' });
    await box.alerts.insert(account.id, { id: 'alert-real', label: 'Estoque' });
    await box.inventory.insert(account.id, { id: 'item-real', label: 'Frasco' });
    box.directory.remember(account, 'Ana');
    const home = await box.app.customerHome(account.id);
    expect(home.status === 'ready' && home.doses.map((dose) => dose.label)).toEqual(['Manhã']);
    expect(home.status === 'ready' && home.alerts[0]?.label).toBe('Estoque');
    expect(await box.app.customerSchedule(account.id)).toEqual({
      doses: [{
        accountId: '00000000-0000-4000-8000-000000000006',
        id: 'dose-real',
        label: 'Manhã',
        status: 'pending',
      }],
    });
    expect(await box.app.customerInventory(account.id)).toEqual({
      items: [{ accountId: account.id, id: 'item-real', label: 'Frasco' }],
    });
    await box.directory.savePublic({
      id: account.id, email: account.email, displayName: '', groupId: account.groupId,
    });
    const emptyName = await box.app.customerHome(account.id);
    expect(emptyName.status === 'ready' && emptyName.displayName).toBe(account.email);

    expect(box.app.readAccount('nope', 'app')).toBeNull();
    expect(box.app.readAccount(signed.accessToken, 'app')?.accountId).toBe(account.id);

    const accounts = await box.app.listAccounts();
    expect(accounts.accounts.map((row) => row.id)).toContain(account.id);
    expect(accounts.accounts.map((row) => row.id)).not.toContain('account-1');
    const counts = await box.app.dashboard();
    expect(counts.accounts).toBe(1);
    expect(counts.publishedProducts).toBe(1);
    const audit = await box.app.listAudit();
    expect(audit.rows.some((row) => row.id === 'audit-1')).toBe(false);
    expect(audit.rows.some((row) => row.action === 'catalog_publish')).toBe(true);

    expect(await box.app.decidePayout('op', { payoutId: 'missing', decision: 'approved' }))
      .toEqual({ status: 'missing' });
    await box.payouts.insert({ id: 'pay-real', state: 'pending' });
    expect(await box.app.decidePayout('op', { payoutId: 'pay-real', decision: 'rejected' }))
      .toEqual({ status: 'saved', id: 'pay-real', state: 'rejected' });

    await box.app.requestRecovery('nobody@example.com');
    await box.app.requestRecovery('ana@example.com');
    const recovery = await box.mailbox.latest('ana@example.com', 'recovery');
    expect(recovery).toContain('/recuperar?token=');

    box.google.identity = null;
    expect(await box.app.signInWithGoogleId('bad')).toEqual({ status: 'rejected' });
    box.google.identity = { subject: 'sub-1', email: 'google@example.com' };
    const google = await box.app.signInWithGoogleId('good');
    expect(google.status).toBe('signed_in');

    expect(await box.app.signInOperator({
      email: 'admin@x-nurse.test', password,
    })).toEqual({ status: 'rejected' });
    await box.operators.create({
      id: 'op-1',
      email: 'admin@x-nurse.test',
      passwordHash: `hashed:${password}`,
      totpSecret: 'JBSWY3DPEHPK3PXP',
    });
    expect(await box.app.signInOperator({
      email: 'admin@x-nurse.test', password,
    })).toEqual({ status: 'totp_required' });
    await box.operators.save({
      id: 'op-1',
      email: 'admin@x-nurse.test',
      passwordHash: `hashed:${password}`,
      totpSecret: null,
    });
    const office = await box.app.signInOperator({ email: 'admin@x-nurse.test', password });
    expect(office.status).toBe('signed_in');
    if (office.status === 'signed_in') {
      expect(office.email).toBe('admin@x-nurse.test');
    }
    expect(await box.app.signInOperator({
      email: 'admin@x-nurse.test', password, totpCode: '000000',
    }).then((result) => result.status)).toBe('signed_in');
    box.operators.missSecond = true;
    expect(await box.app.signInOperator({
      email: 'admin@x-nurse.test', password,
    })).toEqual({ status: 'rejected' });
    expect(await box.app.operatorSession('missing')).toEqual({ status: 'missing' });
    expect(await box.app.operatorSession('op-1')).toEqual({ id: 'op-1', email: 'admin@x-nurse.test' });
  });

  it('seeds local accounts and refuses them in production', async () => {
    const box = world();
    await box.app.ensureLocalAccounts({
      env: 'production',
      customerPassword: password,
      adminPassword: password,
    });
    expect(await box.accounts.findAccountByEmail('cliente@x-nurse.test')).toBeNull();
    await box.app.ensureLocalAccounts({ env: 'local', customerPassword: '', adminPassword: '' });
    expect(await box.accounts.findAccountByEmail('cliente@x-nurse.test')).toBeNull();
    await expect(box.app.ensureLocalAccounts({
      env: 'local', customerPassword: 'short', adminPassword: password,
    })).rejects.toThrow('Local customer password');
    await expect(box.app.ensureLocalAccounts({
      env: 'test', customerPassword: password, adminPassword: 'short',
    })).rejects.toThrow('Local operator password');
    await box.app.ensureLocalAccounts({
      env: 'local', customerPassword: password, adminPassword: password,
    });
    await box.app.ensureLocalAccounts({
      env: 'local', customerPassword: password, adminPassword: password,
    });
    const signed = await box.app.signInCustomer({ email: 'cliente@x-nurse.test', password });
    expect(signed.status === 'signed_in' && signed.displayName).toBe('Cliente local');
    const office = await box.app.signInOperator({ email: 'admin@x-nurse.test', password });
    expect(office.status).toBe('signed_in');
  });

  it('signs access with the group id when the two identifiers match', async () => {
    const box = world('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    await box.app.registerCustomer({
      email: 'same@example.com', password, displayName: 'Same', timeZone: 'UTC',
    });
    const link = await box.app.latestConfirmation('same@example.com');
    if (!('link' in link)) {
      throw new Error('missing confirmation');
    }
    const token = new URL(link.link).searchParams.get('token') ?? '';
    await box.app.confirmCustomer(token);
    const signed = await box.app.signInCustomer({ email: 'same@example.com', password });
    expect(signed.status === 'signed_in' && signed.accessToken.startsWith('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))
      .toBe(true);
  });
});
