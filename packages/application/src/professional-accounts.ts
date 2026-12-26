import {
  OperatorGate, PasswordPolicy, writeOperationalLog,
  type AuditRow, type BreachedPasswords, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type {
  Clock, IdSource, OperationalLogSink, PasswordHasher, TokenCodec,
} from './ports';

/** What a professional declares and an operator checks (021/FR-020, FR-021). */
export type ProfessionalRegistration = {
  readonly name: string;
  readonly council: string;
  readonly region: string;
  readonly registration: string;
  readonly kind?: string | null | undefined;
  readonly country?: string | null | undefined;
  readonly authority?: string | null | undefined;
};

export type ProfessionalStatus = 'pending' | 'approved' | 'refused' | 'suspended';

export type ProfessionalProfile = ProfessionalRegistration & {
  readonly id: string;
  readonly email: string;
  readonly status: ProfessionalStatus;
  readonly reason: string | null;
  readonly createdAt: Date;
  readonly decidedAt: Date | null;
};

/** One account as the support desk sees it: no password, no secret, and no member. */
export type ProfessionalListing = ProfessionalProfile & {
  readonly secondFactor: boolean;
  readonly decidedBy: string | null;
};

export type ProfessionalDecision = 'approved' | 'refused' | 'suspended';

export interface ProfessionalDirectory {
  /** Creates the account, or writes over one whose address was never proven. */
  register(input: ProfessionalRegistration & {
    id: string; email: string; linkHash: string; linkExpiresAt: Date; now: Date;
  }): Promise<'registered' | 'taken' | 'customer_email'>;
  /** A new link to set the password; false when no account has the e-mail. */
  saveLink(email: string, linkHash: string, expiresAt: Date): Promise<boolean>;
  /** A new invitation link, only while the password is still unset. */
  resendInvitation(email: string, linkHash: string, expiresAt: Date): Promise<boolean>;
  /** Makes an unused invitation unusable. */
  revokeInvitation(email: string): Promise<boolean>;
  /** Uses the link once, sets the password, and ends every session. */
  setPassword(linkHash: string, passwordHash: string, now: Date): Promise<boolean>;
  profile(id: string): Promise<ProfessionalProfile | null>;
  /** The registration of a customer account, after attaching a waiting invitation (027). */
  profileForAccount(accountId: string): Promise<ProfessionalProfile | null>;
  /** Writes the registration of a signed-in customer, or refuses a second one (027/FR-002). */
  requestForAccount(input: ProfessionalRegistration & {
    id: string; accountId: string; email: string; now: Date;
  }): Promise<'requested' | 'taken'>;
  /** Links a waiting invitation to the customer account of that address (027/FR-004). */
  attachAccount(accountId: string): Promise<void>;
  passwordHash(id: string): Promise<string | null>;
  /** Corrects the registration and sends it back to the check; never once approved. */
  correct(id: string, input: ProfessionalRegistration): Promise<boolean>;
  /** Ends the grants and deletes the account (021, section 9). */
  remove(id: string, now: Date): Promise<void>;
  list(status: ProfessionalStatus | null): Promise<ProfessionalListing[]>;
  find(id: string): Promise<ProfessionalListing | null>;
  decide(id: string, decision: {
    status: ProfessionalDecision;
    from: readonly ProfessionalStatus[];
    reason: string | null;
    operatorId: string;
    now: Date;
    /** What the operator checked; a registration that changed since is not decided. */
    checked: ProfessionalRegistration | null;
  }): Promise<boolean>;
  /** Clears the second factor and ends every session, so the next sign-in sets up a new one. */
  resetSecondFactor(id: string, now: Date): Promise<boolean>;
}

export interface ProfessionalMailer {
  sendProfessionalPasswordLink(to: string, link: string): Promise<void>;
  /** The address already belongs to a customer account (021, section 10). */
  sendProfessionalEmailInUse(to: string): Promise<void>;
  sendSecondFactorNotice(to: string, action: 'enrolled' | 'removed'): Promise<void>;
}

export type ProfessionalAccountsPorts = {
  directory: ProfessionalDirectory;
  mailer: ProfessionalMailer;
  passwordLink: (token: string) => string;
  /** Where a invited professional signs in as a customer (027/FR-001). */
  customerEnterLink: () => string;
  tokens: TokenCodec;
  ids: IdSource;
  clock: Clock;
  hasher: PasswordHasher;
  breached: Pick<BreachedPasswords, 'isBreached'>;
  logs: OperationalLogSink;
  saveAudit: (row: AuditRow) => Promise<void>;
};

export type ProfessionalResult =
  | { status: 'ok'; professional: ProfessionalListing }
  | { status: 'denied' | 'not_found' | 'conflict' };

const linkMs = 24 * 60 * 60 * 1000;

/** The states each decision may leave (021/FR-021). A suspended account can be approved again. */
const allowedFrom: Record<ProfessionalDecision, readonly ProfessionalStatus[]> = {
  approved: ['pending', 'refused', 'suspended'],
  refused: ['pending'],
  suspended: ['approved'],
};

/** The life of a professional account: registration, password, check, end (021/FR-020, FR-021). */
export default class ProfessionalAccounts {
  readonly #ports: ProfessionalAccountsPorts;

  readonly #gate: OperatorGate;

  readonly #passwords = new PasswordPolicy();

  constructor(ports: ProfessionalAccountsPorts) {
    this.#ports = ports;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  /** An operator invitation starts the account and is audited (025/FR-015). */
  async invite(
    operator: OperatorContext,
    input: ProfessionalRegistration & { email: string },
  ): Promise<boolean> {
    if (!await this.#allowed(operator, `professional:${input.email.trim().toLowerCase()}`)) {
      return false;
    }
    await this.register(input);
    return true;
  }

  /** Nothing in the result tells whether the address has an account, like the customer sign-up. */
  async register(input: ProfessionalRegistration & { email: string }): Promise<void> {
    const email = ProfessionalAccounts.#email(input.email);
    const { token, linkHash, linkExpiresAt } = this.#link();
    const result = await this.#ports.directory.register({
      ...input,
      email,
      id: this.#ports.ids.next(),
      linkHash,
      linkExpiresAt,
      now: this.#ports.clock.now(),
    });
    if (result === 'customer_email') {
      await this.#mail(() => this.#ports.mailer.sendProfessionalEmailInUse(email));
    } else if (result === 'registered') {
      await this.#sendCustomerInvite(email);
    } else {
      await this.requestLink(email);
    }
  }

  /** Sends the invitation again while the professional has not set a password (025/FR-015). */
  async resend(operator: OperatorContext, address: string): Promise<boolean> {
    const email = ProfessionalAccounts.#email(address);
    if (!await this.#allowed(operator, `professional:${email}:resend`)) {
      return false;
    }
    const { token, linkHash, linkExpiresAt } = this.#link();
    if (!await this.#ports.directory.resendInvitation(email, linkHash, linkExpiresAt)) {
      return false;
    }
    await this.#sendLink(email, token);
    return true;
  }

  /** Revokes an invitation that has not become an account yet (025/FR-015). */
  async revoke(operator: OperatorContext, address: string): Promise<boolean> {
    const email = ProfessionalAccounts.#email(address);
    if (!await this.#allowed(operator, `professional:${email}:revoke`)) {
      return false;
    }
    return this.#ports.directory.revokeInvitation(email);
  }

  async requestLink(address: string): Promise<void> {
    const email = ProfessionalAccounts.#email(address);
    const { token, linkHash, linkExpiresAt } = this.#link();
    if (await this.#ports.directory.saveLink(email, linkHash, linkExpiresAt)) {
      await this.#sendLink(email, token);
    }
  }

  async setPassword(
    token: string,
    password: string,
  ): Promise<'saved' | 'invalid' | 'breached' | 'invalid_token'> {
    if (!this.#passwords.accepts(password)) {
      return 'invalid';
    }
    if (this.#ports.breached.isBreached(password)) {
      return 'breached';
    }
    const { directory, hasher, tokens } = this.#ports;
    const saved = await directory.setPassword(
      tokens.hash(token),
      await hasher.hash(password),
      this.#ports.clock.now(),
    );
    return saved ? 'saved' : 'invalid_token';
  }

  profile(id: string): Promise<ProfessionalProfile | null> {
    return this.#ports.directory.profile(id);
  }

  async profileForAccount(accountId: string): Promise<ProfessionalProfile | null> {
    await this.#ports.directory.attachAccount(accountId);
    return this.#ports.directory.profileForAccount(accountId);
  }

  async requestForAccount(
    accountId: string,
    email: string,
    input: ProfessionalRegistration,
  ): Promise<'requested' | 'taken'> {
    await this.#ports.directory.attachAccount(accountId);
    return this.#ports.directory.requestForAccount({
      ...input,
      id: this.#ports.ids.next(),
      accountId,
      email: ProfessionalAccounts.#email(email),
      now: this.#ports.clock.now(),
    });
  }

  correct(id: string, input: ProfessionalRegistration): Promise<boolean> {
    return this.#ports.directory.correct(id, input);
  }

  /** The password is asked again, because this cannot be undone. */
  async remove(id: string, password: string): Promise<boolean> {
    const { directory, hasher, clock } = this.#ports;
    const hash = await directory.passwordHash(id);
    if (hash === null || !await hasher.verify(hash, password)) {
      return false;
    }
    await directory.remove(id, clock.now());
    return true;
  }

  async list(
    operator: OperatorContext,
    status: ProfessionalStatus | null,
  ): Promise<ProfessionalListing[] | null> {
    return await this.#allowed(operator, 'professionals')
      ? this.#ports.directory.list(status)
      : null;
  }

  async decide(
    operator: OperatorContext,
    id: string,
    decision: {
      status: ProfessionalDecision;
      reason: string | null;
      checked: ProfessionalRegistration | null;
    },
  ): Promise<ProfessionalResult> {
    const { status, reason, checked } = decision;
    if (!await this.#allowed(operator, `professional:${id}:${status}`, reason)) {
      return { status: 'denied' };
    }
    return this.#after(id, await this.#ports.directory.decide(id, {
      status,
      from: allowedFrom[status],
      reason,
      operatorId: operator.operatorId,
      now: this.#ports.clock.now(),
      checked,
    }));
  }

  async resetSecondFactor(
    operator: OperatorContext,
    id: string,
    reason: string,
  ): Promise<ProfessionalResult> {
    if (!await this.#allowed(operator, `professional:${id}:second-factor`, reason)) {
      return { status: 'denied' };
    }
    const now = this.#ports.clock.now();
    const result = await this.#after(id, await this.#ports.directory.resetSecondFactor(id, now));
    if (result.status === 'ok') {
      try {
        await this.#ports.mailer.sendSecondFactorNotice(result.professional.email, 'removed');
      } catch {
        this.#ports.logs.write(writeOperationalLog({
          correlationId: this.#ports.ids.next(),
          message: 'second-factor notice delivery failed',
          fields: { useCase: 'professional-accounts' },
        }));
      }
    }
    return result;
  }

  async #after(id: string, changed: boolean): Promise<ProfessionalResult> {
    const professional = await this.#ports.directory.find(id);
    if (professional === null) {
      return { status: 'not_found' };
    }
    return changed ? { status: 'ok', professional } : { status: 'conflict' };
  }

  async #allowed(
    operator: OperatorContext,
    target: string,
    justification: string | null = null,
  ): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'professionals:write',
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
      justification,
    });
    return result.status === 'accepted';
  }

  static #email(address: string): string {
    return address.trim().toLowerCase();
  }

  #link(): { token: string; linkHash: string; linkExpiresAt: Date } {
    const token = this.#ports.tokens.newToken();
    return {
      token,
      linkHash: this.#ports.tokens.hash(token),
      linkExpiresAt: new Date(this.#ports.clock.now().getTime() + linkMs),
    };
  }

  #sendLink(email: string, token: string): Promise<void> {
    return this.#mail(() => (
      this.#ports.mailer.sendProfessionalPasswordLink(email, this.#ports.passwordLink(token))
    ));
  }

  #sendCustomerInvite(email: string): Promise<void> {
    return this.#mail(() => (
      this.#ports.mailer.sendProfessionalPasswordLink(email, this.#ports.customerEnterLink())
    ));
  }

  /** A mail outage is logged and never surfaced: an error would reveal which addresses exist. */
  async #mail(send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch {
      this.#ports.logs.write(writeOperationalLog({
        correlationId: this.#ports.ids.next(),
        message: 'professional mail delivery failed',
        fields: { useCase: 'professional-accounts' },
      }));
    }
  }
}
