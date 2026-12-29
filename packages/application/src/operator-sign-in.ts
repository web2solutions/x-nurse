import { OperatorPolicy, TotpVerifier, type HmacSha1 } from '@x-nurse/domain';
import type { OperatorRecord, OperatorStore, SecretBox } from './operator-ports';
import type { Clock, PasswordHasher, TokenCodec } from './ports';

export type OperatorSignInPorts = {
  store: OperatorStore;
  box: SecretBox;
  clock: Clock;
  hasher: PasswordHasher;
  tokens: TokenCodec;
  /** node:crypto in the API (ASVS 6.2.2); the domain holds no cryptographic code. */
  hmacSha1: HmacSha1;
  /**
   * `always` is the professional account, which needs one whatever its roles (021/FR-020).
   * Without it the roles decide.
   */
  secondFactor?: 'always';
  /** The name the authenticator app shows. */
  label?: string;
  /** Notice of 002/FR-028 after a second-factor enrollment. */
  mailer?: { sendSecondFactorNotice(to: string, action: 'enrolled' | 'removed'): Promise<void> };
};

export type OperatorSession = {
  status: 'signed_in';
  token: string;
  email: string;
  roles: string[];
  canRemoveFactor?: true;
  /** Set by the controller as an HttpOnly cookie and omitted from the JSON body (003/FR-033). */
  renewal?: string;
};

export type OperatorSignInResult =
  | OperatorSession
  | { status: 'code_required' }
  | { status: 'enroll'; ticket: string; secret: string; uri: string }
  | { status: 'rejected' };

const enrollMs = 10 * 60 * 1000;

/**
 * Operator sign-in (003/FR-002): password, then the second factor. Super admins and support
 * enroll a second factor before any screen. Each code is accepted once, every attempt is
 * audited, and a session ends after 30 minutes without action.
 */
export default class OperatorSignIn {
  readonly #ports: OperatorSignInPorts;

  readonly #policy: OperatorPolicy;

  readonly #totp: TotpVerifier;

  #decoy: Promise<string> | null = null;

  constructor(ports: OperatorSignInPorts) {
    this.#ports = ports;
    this.#policy = new OperatorPolicy(ports.secondFactor);
    this.#totp = new TotpVerifier(ports.hmacSha1);
  }

  async signIn(input: {
    email: string; password: string; code?: string; enrollFactor?: boolean; origin: string;
  }): Promise<OperatorSignInResult> {
    const { store, hasher } = this.#ports;
    const operator = await store.findByEmail(input.email.trim().toLowerCase());
    if (!operator || operator.disabled || operator.passwordHash === null) {
      await hasher.verify(await this.#decoyHash(), input.password);
      return { status: 'rejected' };
    }
    if (!await hasher.verify(operator.passwordHash, input.password)) {
      return this.#refuse(operator, input.origin);
    }
    if (operator.totpSecretSealed) {
      if (!input.code) {
        return { status: 'code_required' };
      }
      const secret = this.#ports.box.open(operator.totpSecretSealed);
      const step = await this.#totp.matchingStep(secret, input.code, this.#ports.clock.now());
      if (step === null || !await store.useStep(operator.id, step, operator.totpSecretSealed)) {
        return this.#refuse(operator, input.origin);
      }
      return this.#open(operator, input.origin, 'operator_sign_in');
    }
    if (this.#policy.requiresSecondFactor(operator.roles) || input.enrollFactor) {
      return this.#startEnrollment(operator);
    }
    return this.#open(operator, input.origin, 'operator_sign_in');
  }

  async enroll(input: {
    ticket: string; code: string; origin: string;
  }): Promise<OperatorSignInResult> {
    const {
      store, box, clock, tokens,
    } = this.#ports;
    const now = clock.now();
    const ticketHash = tokens.hash(input.ticket);
    const operator = await store.findByPendingTicket(ticketHash);
    const expiresAt = operator?.pendingExpiresAt;
    if (!operator?.pendingSecretSealed || !expiresAt || expiresAt <= now) {
      return { status: 'rejected' };
    }
    const secret = box.open(operator.pendingSecretSealed);
    const step = await this.#totp.matchingStep(secret, input.code, now);
    if (step === null) {
      return this.#refuse(operator, input.origin);
    }
    const secretSealed = operator.pendingSecretSealed;
    if (!await store.enroll({
      operatorId: operator.id, ticketHash, secretSealed, step, now,
    })) return this.#refuse(operator, input.origin);
    await this.#audit(operator, input.origin, 'operator_second_factor_enrolled', 'allowed');
    try {
      await this.#ports.mailer?.sendSecondFactorNotice(operator.email, 'enrolled');
    } catch {
      // Expected: the enrollment stands; a lost notice is not a sign-in failure (002/FR-028).
    }
    return this.#open({ ...operator, totpSecretSealed: secretSealed }, input.origin, 'operator_sign_in');
  }

  // 002/FR-028..030. Never weaken mandatory roles.
  #optional(roles: string[]): boolean {
    return this.#ports.secondFactor !== 'always' && !new OperatorPolicy().requiresSecondFactor(roles);
  }

  async removeFactor(input: {
    token: string; email: string; password: string; code: string; origin: string;
  }): Promise<boolean> {
    const {
      store, clock, hasher, box, tokens, mailer,
    } = this.#ports;
    const session = await this.session(input.token);
    if (!session || !store.removeFactor) return false;
    const operator = await store.findById(session.id);
    if (!operator || operator.disabled) return false;
    const { passwordHash, totpSecretSealed: secret } = operator;
    if (this.#optional(operator.roles) && operator.email === input.email && secret && passwordHash
      && await hasher.verify(passwordHash, input.password)) {
      const now = clock.now();
      const step = await this.#totp.matchingStep(box.open(secret), input.code, now);
      if (step !== null && await store.removeFactor({
        operatorId: operator.id,
        tokenHash: tokens.hash(input.token),
        origin: input.origin,
        passwordHash,
        secret,
        step,
        now,
      })) {
        try {
          await mailer?.sendSecondFactorNotice(operator.email, 'removed');
        } catch {
          // Expected: the audited change has committed. A transport failure cannot undo revocation.
        }
        return true;
      }
    }
    await this.#audit(operator, input.origin, 'operator_second_factor_removed', 'rejected');
    return false;
  }

  /** The operator behind a session token; refreshes the idle clock, or ends an idle session. */
  async session(token: string): Promise<{ id: string; email: string; roles: string[] } | null> {
    const { store, clock, tokens } = this.#ports;
    const hash = tokens.hash(token);
    const now = clock.now();
    const session = await store.findSession(hash);
    if (!session || session.ended) {
      return null;
    }
    if (this.#policy.idle(session.lastUsedAt, now)) {
      await store.endSession(hash, now);
      return null;
    }
    const operator = await store.findById(session.operatorId);
    if (!operator || operator.disabled) {
      return null;
    }
    // 002/AC-005.3. A role change can make a previously optional factor mandatory.
    if (!operator.totpSecretSealed && this.#policy.requiresSecondFactor(operator.roles)) {
      await store.endSession(hash, now);
      return null;
    }
    await store.touchSession(hash, now);
    return { id: operator.id, email: operator.email, roles: operator.roles };
  }

  /** Opens a new access token from a live renewal credential and replaces that credential. */
  async renew(renewal: string): Promise<OperatorSession | null> {
    const { store, clock, tokens } = this.#ports;
    if (!store.findRenewal || !store.rotateRenewal) {
      return null;
    }
    const renewalHash = tokens.hash(renewal);
    const found = await store.findRenewal(renewalHash);
    if (!found) {
      const spent = store.findSpentRenewal ? await store.findSpentRenewal(renewalHash) : null;
      if (spent && store.endSessionById) {
        await store.endSessionById(spent.sessionId, clock.now());
      }
      return null;
    }
    if (found.ended) {
      return null;
    }
    const now = clock.now();
    if (this.#policy.idle(found.lastUsedAt, now)) {
      await store.endSession(found.tokenHash, now);
      return null;
    }
    const operator = await store.findById(found.operatorId);
    if (!operator || operator.disabled) {
      return null;
    }
    if (!operator.totpSecretSealed && this.#policy.requiresSecondFactor(operator.roles)) {
      await store.endSession(found.tokenHash, now);
      return null;
    }
    const token = tokens.newToken();
    const nextRenewal = tokens.newToken();
    if (!await store.rotateRenewal(
      renewalHash,
      tokens.hash(token),
      tokens.hash(nextRenewal),
      now,
    )) {
      if (store.endSessionById) {
        await store.endSessionById(found.sessionId, now);
      }
      return null;
    }
    return {
      status: 'signed_in',
      token,
      renewal: nextRenewal,
      email: operator.email,
      roles: operator.roles,
      ...(operator.totpSecretSealed && this.#optional(operator.roles)
        ? { canRemoveFactor: true as const } : {}),
    };
  }

  async signOutRenewal(renewal: string, origin: string): Promise<void> {
    const { store, tokens } = this.#ports;
    if (!store.findRenewal) {
      return;
    }
    const renewalHash = tokens.hash(renewal);
    const found = await store.findRenewal(renewalHash);
    if (!found || found.ended) {
      const spent = store.findSpentRenewal ? await store.findSpentRenewal(renewalHash) : null;
      if (spent && store.endSessionById) {
        await store.endSessionById(spent.sessionId, this.#ports.clock.now());
      }
      return;
    }
    const operator = await store.findById(found.operatorId);
    if (!operator) {
      return;
    }
    await store.endSession(found.tokenHash, this.#ports.clock.now());
    await this.#audit(operator, origin, 'operator_sign_out', 'allowed');
  }

  async signOut(token: string, origin: string): Promise<void> {
    const { store, clock, tokens } = this.#ports;
    const hash = tokens.hash(token);
    const session = await store.findSession(hash);
    const operator = session && !session.ended ? await store.findById(session.operatorId) : null;
    if (operator) {
      await store.endSession(hash, clock.now());
      await this.#audit(operator, origin, 'operator_sign_out', 'allowed');
    }
  }

  async #startEnrollment(operator: OperatorRecord): Promise<OperatorSignInResult> {
    const {
      store, box, clock, tokens,
    } = this.#ports;
    const secret = TotpVerifier.generateSecret();
    const ticket = tokens.newToken();
    const expiresAt = new Date(clock.now().getTime() + enrollMs);
    await store.savePending(operator.id, box.seal(secret), tokens.hash(ticket), expiresAt);
    const label = encodeURIComponent(`${this.#ports.label ?? 'x-nurse backoffice'}:${operator.email}`);
    const uri = `otpauth://totp/${label}?secret=${secret}&issuer=x-nurse&algorithm=SHA1&digits=6&period=30`;
    return {
      status: 'enroll', ticket, secret, uri,
    };
  }

  async #open(
    operator: OperatorRecord,
    origin: string,
    action: 'operator_sign_in',
  ): Promise<OperatorSession | { status: 'rejected' }> {
    const token = this.#ports.tokens.newToken();
    const renewal = this.#ports.tokens.newToken();
    const { store, tokens, clock } = this.#ports;
    if (!await store.createSession(
      tokens.hash(token),
      operator,
      clock.now(),
      tokens.hash(renewal),
    )) {
      return this.#refuse(operator, origin);
    }
    await this.#audit(operator, origin, action, 'allowed');
    return {
      status: 'signed_in',
      token,
      renewal,
      email: operator.email,
      roles: operator.roles,
      ...(operator.totpSecretSealed && this.#optional(operator.roles)
        ? { canRemoveFactor: true as const } : {}),
    };
  }

  async #refuse(operator: OperatorRecord, origin: string): Promise<{ status: 'rejected' }> {
    await this.#audit(operator, origin, 'operator_sign_in', 'rejected');
    return { status: 'rejected' };
  }

  #audit(
    operator: OperatorRecord,
    origin: string,
    action: 'operator_sign_in' | 'operator_second_factor_enrolled'
    | 'operator_second_factor_removed' | 'operator_sign_out',
    result: 'allowed' | 'rejected',
  ): Promise<void> {
    return this.#ports.store.audit({
      operatorId: operator.id,
      roles: operator.roles,
      action,
      result,
      origin,
      at: this.#ports.clock.now(),
    });
  }

  #decoyHash(): Promise<string> {
    this.#decoy ??= this.#ports.hasher.hash(this.#ports.tokens.newToken());
    return this.#decoy;
  }
}
