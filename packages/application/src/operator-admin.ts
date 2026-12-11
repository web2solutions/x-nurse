import {
  OperatorGate, PasswordPolicy, operatorRoles, writeOperationalLog,
  type AuditRow, type BreachedPasswords, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type {
  OperatorChange, OperatorDirectory, OperatorInviteMailer, OperatorListing, OperatorStore,
} from './operator-ports';
import type {
  Clock, IdSource, OperationalLogSink, PasswordHasher, TokenCodec,
} from './ports';

/** An invite link lives seven days: long enough for a new teammate, short enough to expire. */
export const operatorInviteDays = 7;

const inviteMs = operatorInviteDays * 24 * 60 * 60 * 1000;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

export type OperatorAdminPorts = {
  directory: OperatorDirectory;
  /** Writes the audit row of an accepted invite, like every operator sign-in event. */
  signInStore: Pick<OperatorStore, 'audit'>;
  mailer: OperatorInviteMailer;
  /** The invite link on the backoffice; null when the backoffice origin is not configured. */
  inviteLink: ((token: string) => string) | null;
  tokens: TokenCodec;
  ids: IdSource;
  clock: Clock;
  hasher: PasswordHasher;
  breached: Pick<BreachedPasswords, 'isBreached'>;
  logs: OperationalLogSink;
  saveAudit: (row: AuditRow) => Promise<void>;
};

export type OperatorAdminResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'denied' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'not_found' }
  | { status: 'conflict'; code: 'email_taken' | 'last_super_admin' | 'not_invited' }
  | { status: 'unavailable' };

export type InviteOutcome = { operator: OperatorListing; mailSent: boolean };

export type AcceptInviteResult =
  | { status: 'accepted' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'breached' }
  | { status: 'invalid_token' };

/**
 * Operator administration for the super admin (003/FR-004, AC-004.1): invite by e-mail, grant
 * and remove roles, deactivate and reactivate. Every call passes the role gate, which audits it.
 * The store refuses to remove the last active super admin; the use case maps that refusal.
 */
export default class OperatorAdmin {
  readonly #ports: OperatorAdminPorts;

  readonly #gate: OperatorGate;

  readonly #passwords = new PasswordPolicy();

  constructor(ports: OperatorAdminPorts) {
    this.#ports = ports;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async list(operator: OperatorContext): Promise<OperatorAdminResult<OperatorListing[]>> {
    if (!await this.#allowed(operator, 'operators')) {
      return { status: 'denied' };
    }
    return { status: 'ok', value: await this.#ports.directory.list() };
  }

  async invite(
    operator: OperatorContext,
    input: { email: string; roles: readonly string[] },
  ): Promise<OperatorAdminResult<InviteOutcome>> {
    const email = input.email.trim().toLowerCase();
    const roles = OperatorAdmin.#roles(input.roles);
    const fields = [
      ...(email.length > 254 || !emailPattern.test(email) ? ['email'] : []),
      ...(roles ? [] : ['roles']),
    ];
    if (!await this.#allowed(operator, `operator:${email}`)) {
      return { status: 'denied' };
    }
    if (fields.length > 0 || !roles) {
      return { status: 'invalid', fields };
    }
    if (!this.#ports.inviteLink) {
      return { status: 'unavailable' };
    }
    const id = this.#ports.ids.next();
    const token = this.#ports.tokens.newToken();
    const created = await this.#ports.directory.invite({
      id, email, roles, tokenHash: this.#ports.tokens.hash(token), expiresAt: this.#expiry(),
    });
    if (created === 'taken') {
      return { status: 'conflict', code: 'email_taken' };
    }
    const mailSent = await this.#send(email, token, id);
    const listing = await this.#ports.directory.find(id);
    return { status: 'ok', value: { operator: listing!, mailSent } };
  }

  async resendInvite(
    operator: OperatorContext,
    id: string,
  ): Promise<OperatorAdminResult<InviteOutcome>> {
    if (!await this.#allowed(operator, `operator:${id}`)) {
      return { status: 'denied' };
    }
    if (!this.#ports.inviteLink) {
      return { status: 'unavailable' };
    }
    const found = await this.#ports.directory.find(id);
    if (!found) {
      return { status: 'not_found' };
    }
    const token = this.#ports.tokens.newToken();
    const renewed = await this.#ports.directory.renewInvite(
      id,
      this.#ports.tokens.hash(token),
      this.#expiry(),
    );
    if (!renewed) {
      return { status: 'conflict', code: 'not_invited' };
    }
    const mailSent = await this.#send(found.email, token, id);
    const listing = await this.#ports.directory.find(id);
    return { status: 'ok', value: { operator: listing!, mailSent } };
  }

  async setRoles(
    operator: OperatorContext,
    id: string,
    requested: readonly string[],
  ): Promise<OperatorAdminResult<OperatorListing>> {
    const roles = OperatorAdmin.#roles(requested);
    if (!await this.#allowed(operator, `operator:${id}`)) {
      return { status: 'denied' };
    }
    if (!roles) {
      return { status: 'invalid', fields: ['roles'] };
    }
    return this.#after(id, await this.#ports.directory.setRoles(id, roles));
  }

  async setActive(
    operator: OperatorContext,
    id: string,
    active: boolean,
  ): Promise<OperatorAdminResult<OperatorListing>> {
    if (!await this.#allowed(operator, `operator:${id}`)) {
      return { status: 'denied' };
    }
    // An operator never locks themself out; another super admin deactivates them if needed.
    if (!active && id === operator.operatorId) {
      return { status: 'invalid', fields: ['self'] };
    }
    const at = active ? null : this.#ports.clock.now();
    return this.#after(id, await this.#ports.directory.setDisabled(id, at));
  }

  /** The invited operator sets a password through the link (no session; the token is the key). */
  async acceptInvite(input: {
    token: string; password: string; origin: string;
  }): Promise<AcceptInviteResult> {
    if (input.token.length === 0 || input.token.length > 256) {
      return { status: 'invalid_token' };
    }
    if (!this.#passwords.accepts(input.password)) {
      return { status: 'invalid', fields: ['password'] };
    }
    if (this.#ports.breached.isBreached(input.password)) {
      return { status: 'breached' };
    }
    const now = this.#ports.clock.now();
    const accepted = await this.#ports.directory.acceptInvite(
      this.#ports.tokens.hash(input.token),
      await this.#ports.hasher.hash(input.password),
      now,
    );
    if (!accepted) {
      return { status: 'invalid_token' };
    }
    await this.#ports.signInStore.audit({
      operatorId: accepted.id,
      roles: accepted.roles,
      action: 'operator_invite_accepted',
      result: 'allowed',
      origin: input.origin,
      at: now,
    });
    return { status: 'accepted' };
  }

  async #after(id: string, change: OperatorChange): Promise<OperatorAdminResult<OperatorListing>> {
    if (change === 'not_found') {
      return { status: 'not_found' };
    }
    if (change === 'last_super_admin') {
      return { status: 'conflict', code: 'last_super_admin' };
    }
    return { status: 'ok', value: (await this.#ports.directory.find(id))! };
  }

  /** Mails the link; an outage is logged and reported, never a reason to undo the invite. */
  async #send(email: string, token: string, operatorId: string): Promise<boolean> {
    try {
      await this.#ports.mailer.sendOperatorInvite(email, this.#ports.inviteLink!(token));
      return true;
    } catch {
      this.#ports.logs.write(writeOperationalLog({
        correlationId: this.#ports.ids.next(),
        message: 'operator invite delivery failed',
        fields: { operatorId, useCase: 'operator-admin' },
      }));
      return false;
    }
  }

  #expiry(): Date {
    return new Date(this.#ports.clock.now().getTime() + inviteMs);
  }

  /** The distinct known roles, or null when none is given or one is unknown. */
  static #roles(requested: readonly string[]): OperatorRole[] | null {
    const known: readonly string[] = operatorRoles;
    if (requested.length === 0 || requested.some((role) => !known.includes(role))) {
      return null;
    }
    return operatorRoles.filter((role) => requested.includes(role));
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'operators:write',
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
