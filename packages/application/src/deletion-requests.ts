import {
  OperatorGate, writeOperationalLog, type AuditRow, type OperationalLog, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type CloseAccount from './close-account';
import type CloseMember from './close-member';

export const deletionStates = [
  'pending_confirmation', 'confirmed', 'completed', 'cancelled', 'expired',
] as const;

export type DeletionState = (typeof deletionStates)[number];

/** Days an unconfirmed request stays open (decision 0019 item 6). */
export const deletionConfirmDays = 7;

export type DeletionRequest = {
  id: string;
  accountId: string;
  accountEmail: string | null;
  /** Set on member deletion: the target member while the request is open. */
  memberId: string | null;
  /** Kept only while the request is open, like the account e-mail. */
  memberName: string | null;
  state: DeletionState;
  reason: string;
  requestedVia: 'app' | 'support';
  requestedByOperator: string | null;
  requestedByOperatorEmail: string | null;
  requestedAt: Date;
  expiresAt: Date;
  confirmedAt: Date | null;
  closedAt: Date | null;
};

export type NewDeletionRequest = {
  id: string;
  accountId: string;
  accountEmail: string;
  memberId: string | null;
  memberName: string | null;
  reason: string;
  operatorId: string;
  tokenHash: string;
  requestedAt: Date;
  expiresAt: Date;
};

/** Postgres side of deletion requests. */
export interface DeletionStore {
  accountEmail(accountId: string): Promise<string | null>;
  /** The member of the account's group, or null when not found there. */
  member(
    accountId: string,
    memberId: string,
  ): Promise<{ name: string; accountId: string | null } | null>;
  /** Marks open requests past their expiry as expired, then lists the newest first. */
  list(now: Date): Promise<DeletionRequest[]>;
  find(id: string): Promise<DeletionRequest | null>;
  create(request: NewDeletionRequest): Promise<'created' | 'open_exists'>;
  /** Confirms the pending, unexpired request with this token hash. */
  confirm(tokenHash: string, now: Date): Promise<boolean>;
  /** What the mailed token opens: the pending, unexpired request it belongs to. */
  preview(
    tokenHash: string,
    now: Date,
  ): Promise<{ memberName: string | null; accountEmail: string | null } | null>;
  close(id: string, state: 'completed' | 'cancelled', operatorId: string, now: Date): Promise<boolean>;
}

export type DeletionPorts = {
  store: DeletionStore;
  closer: Pick<CloseAccount, 'close'>;
  memberCloser: Pick<CloseMember, 'close'>;
  mailer: { sendDeletionConfirmation(to: string, link: string): Promise<void> };
  link: (token: string) => string;
  tokens: { newToken(): string; hash(token: string): string };
  ids: { next(): string };
  clock: { now(): Date };
  logs: { write(record: OperationalLog): void };
  saveAudit: (row: AuditRow) => Promise<void>;
};

export type DeletionResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] }
  | { status: 'conflict'; code: 'open_exists' | 'not_confirmed' | 'closed' | 'close_conflict' | 'member_has_account' };

/**
 * Account or member deletion on request (003/FR-013, AC-013.1; 002/FR-017; XNU-153). Support
 * records the request with a reason, the account confirms it by the e-mailed link, and support
 * completes it by typing the account e-mail, or the member name for a member request;
 * completion closes the account through CloseAccount or the member through CloseMember. Every
 * operator step passes the role gate and is audited against the request, so the audit keeps
 * who asked after the data is gone.
 */
export default class DeletionRequests {
  readonly #ports: DeletionPorts;

  readonly #gate: OperatorGate;

  constructor(ports: DeletionPorts) {
    this.#ports = ports;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async list(operator: OperatorContext): Promise<DeletionResult<{ requests: DeletionRequest[] }>> {
    if (!await this.#allowed(operator, 'deletion_requests')) {
      return { status: 'denied' };
    }
    return { status: 'ok', requests: await this.#ports.store.list(this.#ports.clock.now()) };
  }

  async request(
    operator: OperatorContext,
    input: { accountId: string; reason: string; memberId?: string | undefined },
  ): Promise<DeletionResult<{ request: DeletionRequest; mailSent: boolean }>> {
    if (!await this.#allowed(operator, `account:${input.accountId}`)) {
      return { status: 'denied' };
    }
    const reason = input.reason.trim();
    if (reason.length < 10 || reason.length > 500) {
      return { status: 'invalid', fields: ['reason'] };
    }
    const email = await this.#ports.store.accountEmail(input.accountId);
    if (email === null) {
      return { status: 'not_found' };
    }
    let memberId: string | null = null;
    let memberName: string | null = null;
    if (input.memberId !== undefined) {
      const member = await this.#ports.store.member(input.accountId, input.memberId);
      if (member === null) {
        return { status: 'not_found' };
      }
      if (member.accountId !== null) {
        return { status: 'conflict', code: 'member_has_account' };
      }
      memberId = input.memberId;
      memberName = member.name;
    }
    const now = this.#ports.clock.now();
    const token = this.#ports.tokens.newToken();
    const id = this.#ports.ids.next();
    const created = await this.#ports.store.create({
      id,
      accountId: input.accountId,
      accountEmail: email,
      memberId,
      memberName,
      reason,
      operatorId: operator.operatorId,
      tokenHash: this.#ports.tokens.hash(token),
      requestedAt: now,
      expiresAt: new Date(now.getTime() + deletionConfirmDays * 24 * 60 * 60 * 1000),
    });
    if (created === 'open_exists') {
      return { status: 'conflict', code: 'open_exists' };
    }
    await this.#allowed(operator, `deletion_request:${id}:requested`, reason);
    let mailSent = true;
    try {
      await this.#ports.mailer.sendDeletionConfirmation(email, this.#ports.link(token));
    } catch {
      mailSent = false;
      this.#ports.logs.write(writeOperationalLog({
        correlationId: this.#ports.ids.next(),
        message: 'deletion confirmation mail delivery failed',
        fields: { requestId: id, useCase: 'deletion-request' },
      }));
    }
    const request = (await this.#ports.store.find(id))!;
    return { status: 'ok', request, mailSent };
  }

  /** The account confirms with the mailed token; no session, the token is the key. */
  async confirm(token: string): Promise<'confirmed' | 'rejected'> {
    if (token.length < 16 || token.length > 200) {
      return 'rejected';
    }
    const hash = this.#ports.tokens.hash(token);
    const done = await this.#ports.store.confirm(hash, this.#ports.clock.now());
    return done ? 'confirmed' : 'rejected';
  }

  /**
   * What the mailed token opens (XNU-153): the pending, unexpired request it belongs to, so the
   * confirmation screen can name the account or the member. The token is the key, like confirm.
   */
  async preview(token: string): Promise<
  | { kind: 'account'; target: string }
  | { kind: 'member'; target: string }
  | { status: 'rejected' }
  > {
    if (token.length < 16 || token.length > 200) {
      return { status: 'rejected' };
    }
    const hash = this.#ports.tokens.hash(token);
    const found = await this.#ports.store.preview(hash, this.#ports.clock.now());
    if (found === null || (found.memberName === null && found.accountEmail === null)) {
      return { status: 'rejected' };
    }
    return found.memberName !== null
      ? { kind: 'member', target: found.memberName }
      : { kind: 'account', target: found.accountEmail! };
  }

  async cancel(
    operator: OperatorContext,
    id: string,
  ): Promise<DeletionResult<{ request: DeletionRequest }>> {
    return this.#close(operator, id, 'cancelled', null);
  }

  /**
   * Completes a confirmed request after the operator types the account e-mail, or the member
   * name for a member request (003/FR-013; XNU-153).
   */
  async complete(
    operator: OperatorContext,
    id: string,
    typed: string,
  ): Promise<DeletionResult<{ request: DeletionRequest }>> {
    return this.#close(operator, id, 'completed', typed);
  }

  async #close(
    operator: OperatorContext,
    id: string,
    state: 'completed' | 'cancelled',
    typed: string | null,
  ): Promise<DeletionResult<{ request: DeletionRequest }>> {
    // Read first only to carry the request's reason into the audit; a denied operator learns
    // nothing from it, because the answer never mentions the row (decision 0019 item 5).
    const existing = await this.#ports.store.find(id);
    const allowed = await this.#allowed(
      operator,
      `deletion_request:${id}:${state}`,
      existing?.reason ?? null,
    );
    if (!allowed) {
      return { status: 'denied' };
    }
    const now = this.#ports.clock.now();
    await this.#ports.store.list(now);
    const found = await this.#ports.store.find(id);
    if (!found) {
      return { status: 'not_found' };
    }
    if (found.state !== 'pending_confirmation' && found.state !== 'confirmed') {
      return { status: 'conflict', code: 'closed' };
    }
    if (state === 'completed') {
      if (found.state !== 'confirmed') {
        return { status: 'conflict', code: 'not_confirmed' };
      }
      const typedValue = (typed ?? '').trim().toLowerCase();
      // A member request is identified by its name even after the database has nulled the
      // pointer (the member row went away): completing it then only closes the request, and
      // can never fall through to closing the whole account.
      if (found.memberId !== null || found.memberName !== null) {
        if (found.memberName === null || typedValue !== found.memberName.trim().toLowerCase()) {
          return { status: 'invalid', fields: ['confirmEmail'] };
        }
        if (found.memberId !== null) {
          const closed = await this.#ports.memberCloser.close(found.memberId, operator.operatorId);
          if (closed.status === 'refused') {
            return {
              status: 'conflict',
              code: closed.reason === 'member_has_account' ? 'member_has_account' : 'close_conflict',
            };
          }
        }
      } else {
        if (typedValue !== found.accountEmail) {
          return { status: 'invalid', fields: ['confirmEmail'] };
        }
        const closed = await this.#ports.closer.close(found.accountId, operator.operatorId);
        if (closed.status === 'refused') {
          return { status: 'conflict', code: 'close_conflict' };
        }
      }
    }
    await this.#ports.store.close(id, state, operator.operatorId, now);
    return { status: 'ok', request: (await this.#ports.store.find(id))! };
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
      action: 'deletion:write',
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
      justification,
    });
    return result.status === 'accepted';
  }
}
