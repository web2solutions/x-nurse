import { PasswordPolicy, SessionPolicy, writeOperationalLog } from '@x-nurse/domain';
import type CustomerSignUp from './customer-sign-up';
import type { CustomerContext } from './inventory-ports';
import type { AuthPorts, NewSession } from './ports';

export type IssuedSession = {
  status: 'signed_in';
  accessToken: string;
  accessExpiresAt: Date;
  refreshToken: string;
  refreshExpiresAt: Date;
  email: string;
};

export type SignInResult =
  | IssuedSession
  | { status: 'confirmation_required' }
  | { status: 'rejected' };

export type RenewResult = IssuedSession | { status: 'rejected' | 'reused' };

export type ChangePasswordResult =
  | { status: 'changed' }
  | { status: 'rejected' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'breached' };

/**
 * Customer sessions (002/FR-026, FR-030; decision 0006): sign-in, renewal that replaces the
 * renewal credential every time, reuse detection that ends the whole sign-in, and sign-out.
 */
export default class CustomerSessions {
  readonly #ports: AuthPorts;

  readonly #signUp: CustomerSignUp;

  readonly #policy = new SessionPolicy();

  readonly #passwords = new PasswordPolicy();

  #decoy: Promise<string> | null = null;

  constructor(ports: AuthPorts, signUp: CustomerSignUp) {
    this.#ports = ports;
    this.#signUp = signUp;
  }

  async signIn(
    input: { email: string; password: string; userAgent: string },
  ): Promise<SignInResult> {
    const { store, hasher } = this.#ports;
    const account = await store.findAccountByEmail(input.email.trim().toLowerCase());
    if (!account?.passwordHash) {
      // Same work as a real check, so the answer time does not reveal unknown addresses.
      await hasher.verify(await this.#decoyHash(), input.password);
      return { status: 'rejected' };
    }
    if (!await hasher.verify(account.passwordHash, input.password)) {
      return { status: 'rejected' };
    }
    if (!account.emailConfirmedAt) {
      await this.#signUp.resend(account.id, account.email);
      return { status: 'confirmation_required' };
    }
    const now = this.#ports.clock.now();
    const refreshToken = this.#ports.tokens.newToken();
    const familyId = this.#ports.ids.next();
    const session = this.#session(account.id, familyId, refreshToken, now, input.userAgent);
    await store.createSession(session);
    return this.#issue(account.id, account.email, refreshToken, now, now);
  }

  async renew(refreshToken: string, userAgent: string): Promise<RenewResult> {
    const { store, clock, tokens } = this.#ports;
    const now = clock.now();
    const current = await store.findSessionByRefresh(tokens.hash(refreshToken));
    if (!current) {
      return { status: 'rejected' };
    }
    const verdict = this.#policy.verdict(current, now);
    if (verdict === 'reused') {
      await store.revokeFamily(current.familyId, now);
      return { status: 'reused' };
    }
    const account = verdict === 'renew' ? await store.findAccountById(current.accountId) : null;
    if (!account?.emailConfirmedAt) {
      return { status: 'rejected' };
    }
    const nextToken = tokens.newToken();
    const { familyId, signedInAt } = current;
    const next = this.#session(account.id, familyId, nextToken, signedInAt, userAgent);
    if (!await store.rotateSession(current.id, next, now)) {
      await store.revokeFamily(current.familyId, now);
      return { status: 'reused' };
    }
    return this.#issue(account.id, account.email, nextToken, current.signedInAt, now);
  }

  /**
   * The confirmed account behind a live renewal credential, without rotating it
   * (005/FR-033). A reused or expired credential answers null and changes nothing.
   */
  async peek(refreshToken: string): Promise<{ email: string } | null> {
    const { store, clock, tokens } = this.#ports;
    const current = await store.findSessionByRefresh(tokens.hash(refreshToken));
    if (!current) {
      return null;
    }
    if (this.#policy.verdict(current, clock.now()) !== 'renew') {
      return null;
    }
    const account = await store.findAccountById(current.accountId);
    return account?.emailConfirmedAt ? { email: account.email } : null;
  }

  async signOut(refreshToken: string): Promise<void> {
    const { store, clock, tokens } = this.#ports;
    const current = await store.findSessionByRefresh(tokens.hash(refreshToken));
    if (current) {
      await store.revokeFamily(current.familyId, clock.now());
    }
  }

  /**
   * Changes the password of the signed-in customer (002/FR-027, FR-028, FR-029, FR-030):
   * the current password re-authenticates, the new one passes the policy and the offline
   * breached list, every other session ends in the same transaction, and the security
   * notice goes out. The session behind the renewal cookie survives.
   */
  async changePassword(
    refreshToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<ChangePasswordResult> {
    const { store, clock, tokens } = this.#ports;
    const now = clock.now();
    const current = await store.findSessionByRefresh(tokens.hash(refreshToken));
    if (!current || this.#policy.verdict(current, now) !== 'renew') {
      return { status: 'rejected' };
    }
    const account = await store.findAccountById(current.accountId);
    const validCurrent = account?.passwordHash
      && await this.#ports.hasher.verify(account.passwordHash, currentPassword);
    if (!validCurrent) {
      return { status: 'rejected' };
    }
    if (!this.#passwords.accepts(newPassword)) {
      return { status: 'invalid', fields: ['password'] };
    }
    if (this.#ports.breached.isBreached(newPassword)) {
      return { status: 'breached' };
    }
    await store.updatePassword(
      account.id,
      await this.#ports.hasher.hash(newPassword),
      current.familyId,
      now,
    );
    // The password already changed and the other sessions died; a failed notice (002/FR-028)
    // is logged, never rolled back and never shown as an error of the change itself.
    try {
      await this.#ports.mailer.sendPasswordChangedNotice(account.email);
    } catch {
      this.#log('password-changed notice delivery failed', account.id);
    }
    return { status: 'changed' };
  }

  /** The group and time zone behind a confirmed account; null when it no longer qualifies. */
  async customer(accountId: string): Promise<CustomerContext | null> {
    const account = await this.#ports.store.findAccountById(accountId);
    return account?.emailConfirmedAt && account.memberId && account.memberRole
      ? {
        accountId: account.id,
        groupId: account.groupId,
        timeZone: account.timeZone,
        confirmationMode: account.confirmationMode,
        memberId: account.memberId,
        role: account.memberRole,
      }
      : null;
  }

  /** The signed-in customer's own profile, or null when the account no longer exists. */
  async profile(accountId: string): Promise<{ email: string } | null> {
    const account = await this.#ports.store.findAccountById(accountId);
    return account?.emailConfirmedAt ? { email: account.email } : null;
  }

  #session(
    accountId: string,
    familyId: string,
    refreshToken: string,
    signedInAt: Date,
    userAgent: string,
  ): NewSession {
    return {
      id: this.#ports.ids.next(),
      accountId,
      familyId,
      refreshHash: this.#ports.tokens.hash(refreshToken),
      signedInAt,
      userAgent: userAgent.slice(0, 256),
    };
  }

  #issue(
    accountId: string,
    email: string,
    refreshToken: string,
    signedInAt: Date,
    now: Date,
  ): IssuedSession {
    const accessExpiresAt = new Date(now.getTime() + SessionPolicy.accessMs);
    return {
      status: 'signed_in',
      accessToken: this.#ports.access.sign(accountId, accessExpiresAt),
      accessExpiresAt,
      refreshToken,
      refreshExpiresAt: this.#policy.cookieExpiry({ signedInAt }, now),
      email,
    };
  }

  #decoyHash(): Promise<string> {
    this.#decoy ??= this.#ports.hasher.hash(this.#ports.tokens.newToken());
    return this.#decoy;
  }

  #log(message: string, accountId: string): void {
    this.#ports.logs.write(writeOperationalLog({
      correlationId: this.#ports.ids.next(),
      message,
      fields: { accountId, useCase: 'customer-sessions' },
    }));
  }
}
