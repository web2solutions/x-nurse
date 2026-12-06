/* eslint-disable max-len */
import {
  confirmEmail,
  registerEmail,
  requestPasswordRecovery,
  signInOperator,
  signInWithGoogle,
  signInWithPassword,
  type AuthDeps,
  type CustomerStore,
  type OperatorDeps,
  type OperatorStore,
} from '@x-nurse/domain';

import type {
  AccessIssuer,
  AccessReader,
  AlertStore,
  AuditLog,
  InventoryStore,
  CatalogRecord,
  CatalogStore,
  CatalogType,
  Clock,
  CustomerDirectory,
  DoseStore,
  GoogleVerifier,
  IdSource,
  Mailbox,
  PasswordHasher,
  PayoutState,
  PayoutStore,
  TokenCodec,
} from './ports';

export const localCustomerEmail = 'cliente@x-nurse.test';
export const localOperatorEmail = 'admin@x-nurse.test';

const passwordFloor = 12;

export type MvpPorts = {
  catalog: CatalogStore;
  accounts: CustomerStore;
  directory: CustomerDirectory;
  operators: OperatorStore;
  payouts: PayoutStore;
  audit: AuditLog;
  doses: DoseStore;
  alerts: AlertStore;
  inventory: InventoryStore;
  clock: Clock;
  ids: IdSource;
  passwords: PasswordHasher;
  tokens: TokenCodec;
  mailbox: Mailbox;
  google: GoogleVerifier;
  appIssuer: AccessIssuer;
  adminIssuer: AccessIssuer;
  access: AccessReader;
  appOrigin: string;
};

type Rejected = { status: 'rejected' };
type Missing = { status: 'missing' };

function dayStamp(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function slugOf(value: string): string {
  return value.trim().toLowerCase();
}

export class MvpApplication {
  constructor(private readonly ports: MvpPorts) {}

  async listPublishedCatalog(): Promise<{ products: CatalogRecord[] }> {
    const products = await this.ports.catalog.listPublished();
    return { products };
  }

  async listOfficeCatalog(): Promise<{ products: CatalogRecord[] }> {
    const products = await this.ports.catalog.listAll();
    return { products };
  }

  async createCatalogDraft(
    operatorId: string,
    input: { name: string; slug: string; type: CatalogType; summary: string; category: string },
  ): Promise<{ status: 'created'; id: string; state: 'draft' } | Rejected> {
    const name = input.name.trim();
    const slug = slugOf(input.slug);
    if (name.length === 0 || slug.length === 0 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug)) {
      return { status: 'rejected' };
    }
    if (await this.ports.catalog.findBySlug(slug)) {
      return { status: 'rejected' };
    }
    const id = this.ports.ids.next();
    await this.ports.catalog.insert({
      id,
      slug,
      name,
      type: input.type,
      summary: input.summary.trim(),
      category: input.category.trim(),
      status: 'draft',
      updatedAt: dayStamp(this.ports.clock.now()),
    });
    await this.appendAudit(operatorId, 'catalog_draft', id);
    return { status: 'created', id, state: 'draft' };
  }

  async publishCatalogProduct(
    operatorId: string,
    productId: string,
  ): Promise<{ status: 'published'; id: string; state: 'published' } | Missing> {
    const product = await this.ports.catalog.findById(productId);
    if (!product) {
      return { status: 'missing' };
    }
    const published: CatalogRecord = {
      ...product,
      status: 'published',
      updatedAt: dayStamp(this.ports.clock.now()),
    };
    await this.ports.catalog.save(published);
    await this.appendAudit(operatorId, 'catalog_publish', product.id);
    return { status: 'published', id: product.id, state: 'published' };
  }

  async registerCustomer(input: {
    email: string;
    password: string;
    displayName: string;
    timeZone: string;
  }): Promise<{ status: 'confirmation_required' } | Rejected> {
    const displayName = input.displayName.trim();
    if (displayName.length === 0 || input.password.length < passwordFloor) {
      return { status: 'rejected' };
    }
    const result = await registerEmail(this.authDeps(), {
      email: input.email,
      password: input.password,
      timeZone: input.timeZone,
    });
    if (result.status !== 'confirmation_required') {
      return { status: 'rejected' };
    }
    const account = await this.ports.accounts.findAccountByEmail(normalizeEmail(input.email));
    if (!account) {
      return { status: 'rejected' };
    }
    await this.ports.directory.savePublic({
      id: account.id,
      email: account.email,
      displayName,
      groupId: account.groupId,
    });
    return { status: 'confirmation_required' };
  }

  async confirmCustomer(token: string): Promise<{ status: 'confirmed' } | Rejected> {
    const result = await confirmEmail(this.authDeps(), token);
    if (result.status !== 'confirmed') {
      return { status: 'rejected' };
    }
    return { status: 'confirmed' };
  }

  async latestConfirmation(email: string): Promise<{ link: string } | Missing> {
    const link = await this.ports.mailbox.latest(normalizeEmail(email), 'confirmation');
    if (!link) {
      return { status: 'missing' };
    }
    return { link };
  }

  async signInCustomer(input: { email: string; password: string }): Promise<
  | {
    status: 'signed_in';
    accessToken: string;
    accessExpiresAt: string;
    email: string;
    displayName: string;
  }
  | { status: 'confirmation_required' }
  | Rejected
  > {
    const result = await signInWithPassword(this.authDeps(), input);
    if (result.status !== 'signed_in') {
      return { status: result.status };
    }
    const account = await this.ports.accounts.findAccountByEmail(normalizeEmail(input.email));
    if (!account) {
      return { status: 'rejected' };
    }
    const profile = await this.ports.directory.findPublicById(account.id);
    return {
      status: 'signed_in',
      accessToken: result.accessToken,
      accessExpiresAt: result.accessExpiresAt.toISOString(),
      email: account.email,
      displayName: profile && profile.displayName.length > 0 ? profile.displayName : account.email,
    };
  }

  async customerHome(accountId: string): Promise<
  | {
    status: 'ready';
    email: string;
    displayName: string;
    doses: Awaited<ReturnType<DoseStore['listForAccount']>>;
    alerts: Awaited<ReturnType<AlertStore['listForAccount']>>;
  }
  | Missing
  > {
    const profile = await this.ports.directory.findPublicById(accountId);
    if (!profile) {
      return { status: 'missing' };
    }
    const doses = await this.ports.doses.listForAccount(accountId);
    const alerts = await this.ports.alerts.listForAccount(accountId);
    return {
      status: 'ready',
      email: profile.email,
      displayName: profile.displayName.length > 0 ? profile.displayName : profile.email,
      doses,
      alerts,
    };
  }

  async customerInventory(accountId: string): Promise<{ items: AlertRecordList }> {
    const items = await this.ports.inventory.listForAccount(accountId);
    return { items };
  }

  async customerSchedule(accountId: string): Promise<{ doses: DoseRecordList }> {
    const doses = await this.ports.doses.listForAccount(accountId);
    return { doses };
  }

  readAccount(token: string, audience: 'app' | 'admin'): { accountId: string } | null {
    return this.ports.access.read(token, audience, this.ports.clock.now());
  }

  async listAccounts(): Promise<{
    accounts: Array<{ id: string; email: string; displayName: string }>;
  }> {
    const accounts = await this.ports.directory.listPublic();
    return {
      accounts: accounts.map((account) => ({
        id: account.id,
        email: account.email,
        displayName: account.displayName,
      })),
    };
  }

  async dashboard(): Promise<{ accounts: number; groups: number; publishedProducts: number }> {
    const accounts = await this.ports.directory.listPublic();
    const groups = new Set(accounts.map((account) => account.groupId));
    const published = await this.ports.catalog.listPublished();
    return {
      accounts: accounts.length,
      groups: groups.size,
      publishedProducts: published.length,
    };
  }

  async listAudit(): Promise<{ rows: Awaited<ReturnType<AuditLog['list']>> }> {
    const rows = await this.ports.audit.list();
    return { rows };
  }

  async decidePayout(
    operatorId: string,
    input: { payoutId: string; decision: 'approved' | 'rejected' },
  ): Promise<{ status: 'saved'; id: string; state: PayoutState } | Missing> {
    const payout = await this.ports.payouts.findById(input.payoutId);
    if (!payout) {
      return { status: 'missing' };
    }
    const state: PayoutState = input.decision;
    await this.ports.payouts.save({ id: payout.id, state });
    await this.appendAudit(operatorId, 'payout_decision', payout.id);
    return { status: 'saved', id: payout.id, state };
  }

  async signInOperator(input: { email: string; password: string; totpCode?: string }): Promise<
  | { status: 'signed_in'; accessToken: string; accessExpiresAt: string; email: string }
  | { status: 'totp_required' }
  | Rejected
  > {
    const deps: OperatorDeps = {
      store: this.ports.operators,
      clock: this.ports.clock,
      verifyPassword: (passwordHash, password) => this.ports.passwords.verify(passwordHash, password),
      signAccess: (operatorId, expiresAt) => this.ports.adminIssuer.sign(operatorId, expiresAt),
    };
    const { totpCode } = input;
    const result = await signInOperator(deps, totpCode === undefined
      ? { email: input.email, password: input.password }
      : { email: input.email, password: input.password, totpCode });
    if (result.status !== 'signed_in') {
      return { status: result.status };
    }
    const operator = await this.ports.operators.findByEmail(normalizeEmail(input.email));
    if (!operator) {
      return { status: 'rejected' };
    }
    await this.appendAudit(operator.id, 'operator_sign_in', operator.id);
    return {
      status: 'signed_in',
      accessToken: result.accessToken,
      accessExpiresAt: result.accessExpiresAt.toISOString(),
      email: operator.email,
    };
  }

  async requestRecovery(email: string): Promise<void> {
    await requestPasswordRecovery(this.authDeps(), email);
  }

  async signInWithGoogleId(idToken: string): Promise<
  | { status: 'signed_in'; accessToken: string; accessExpiresAt: string }
  | Rejected
  > {
    const result = await signInWithGoogle(this.authDeps(), idToken);
    if (result.status !== 'signed_in') {
      return { status: 'rejected' };
    }
    return {
      status: 'signed_in',
      accessToken: result.accessToken,
      accessExpiresAt: result.accessExpiresAt.toISOString(),
    };
  }

  async operatorSession(operatorId: string): Promise<{ id: string; email: string } | Missing> {
    const operator = await this.ports.operators.findById(operatorId);
    if (!operator) {
      return { status: 'missing' };
    }
    return { id: operator.id, email: operator.email };
  }

  async ensureLocalAccounts(input: {
    env: 'local' | 'test' | 'production';
    customerPassword: string;
    adminPassword: string;
  }): Promise<void> {
    if (input.env === 'production') {
      return;
    }
    await this.ensureCustomer(input.customerPassword);
    await this.ensureOperator(input.adminPassword);
  }

  private async ensureCustomer(password: string): Promise<void> {
    if (password.length === 0) {
      return;
    }
    if (password.length < passwordFloor) {
      throw new Error('Local customer password must be at least 12 characters.');
    }
    const existing = await this.ports.accounts.findAccountByEmail(localCustomerEmail);
    if (existing) {
      return;
    }
    const id = this.ports.ids.next();
    const groupId = this.ports.ids.next();
    await this.ports.accounts.createAccount({
      id,
      email: localCustomerEmail,
      passwordHash: await this.ports.passwords.hash(password),
      emailConfirmed: true,
      googleSubject: null,
      groupId,
      timeZone: 'America/Sao_Paulo',
      confirmationMode: 'manual',
    });
    await this.ports.directory.savePublic({
      id,
      email: localCustomerEmail,
      displayName: 'Cliente local',
      groupId,
    });
  }

  private async ensureOperator(password: string): Promise<void> {
    if (password.length === 0) {
      return;
    }
    if (password.length < passwordFloor) {
      throw new Error('Local operator password must be at least 12 characters.');
    }
    const existing = await this.ports.operators.findByEmail(localOperatorEmail);
    if (existing) {
      return;
    }
    await this.ports.operators.create({
      id: this.ports.ids.next(),
      email: localOperatorEmail,
      passwordHash: await this.ports.passwords.hash(password),
      totpSecret: null,
    });
  }

  private authDeps(): AuthDeps {
    return {
      store: this.ports.accounts,
      clock: this.ports.clock,
      ids: this.ports.ids,
      hashPassword: (password) => this.ports.passwords.hash(password),
      verifyPassword: (passwordHash, password) => this.ports.passwords.verify(passwordHash, password),
      hashToken: (token) => this.ports.tokens.hash(token),
      newToken: () => this.ports.tokens.newToken(),
      signAccess: (accountId, groupId, expiresAt) => this.ports.appIssuer.sign(
        accountId === groupId ? groupId : accountId,
        expiresAt,
      ),
      mailer: {
        sendConfirmation: (to, link) => this.ports.mailbox.save(to, 'confirmation', link),
        sendRecovery: (to, link) => this.ports.mailbox.save(to, 'recovery', link),
      },
      google: this.ports.google,
      links: {
        confirmation: (token) => `${this.ports.appOrigin}/confirmar?token=${encodeURIComponent(token)}`,
        recovery: (token) => `${this.ports.appOrigin}/recuperar?token=${encodeURIComponent(token)}`,
      },
    };
  }

  private async appendAudit(operatorId: string, action: string, target: string): Promise<void> {
    await this.ports.audit.append({
      id: this.ports.ids.next(),
      operatorId,
      action,
      target,
      at: this.ports.clock.now(),
    });
  }
}

type AlertRecordList = Awaited<ReturnType<AlertStore['listForAccount']>>;
type DoseRecordList = Awaited<ReturnType<DoseStore['listForAccount']>>;
