import {
  OperatorGate, writeOperationalLog, type AuditRow, type OperationalLog, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type CloseAccount from './close-account';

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
  reason: string;
  operatorId: string;
  tokenHash: string;
  requestedAt: Date;
  expiresAt: Date;
};

/** Postgres side of deletion requests. */
export interface DeletionStore {
  accountEmail(accountId: string): Promise<string | null>;
  /** Marks open requests past their expiry as expired, then lists the newest first. */
  list(now: Date): Promise<DeletionRequest[]>;
  find(id: string): Promise<DeletionRequest | null>;
  create(request: NewDeletionRequest): Promise<'created' | 'open_exists'>;
  /** Confirms the pending, unexpired request with this token hash. */
  confirm(tokenHash: string, now: Date): Promise<boolean>;
  close(id: string, state: 'completed' | 'cancelled', operatorId: string, now: Date): Promise<boolean>;
}

export type DeletionPorts = {
  store: DeletionStore;
  closer: Pick<CloseAccount, 'close'>;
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
  | { status: 'conflict'; code: 'open_exists' | 'not_confirmed' | 'closed' | 'close_conflict' };

/**
 * Account deletion on request (003/FR-013, AC-013.1; 002/FR-017). Support records the request
 * with a reason, the account confirms it by the e-mailed link, and support completes it by
 * typing the account e-mail; completion closes the account through CloseAccount (group handed
 * over or removed). Every operator step passes the role gate and is audited against the
 * request, so the audit keeps who asked after the account is gone.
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
    input: { accountId: string; reason: string },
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
    const now = this.#ports.clock.now();
    const token = this.#ports.tokens.newToken();
    const id = this.#ports.ids.next();
    const created = await this.#ports.store.create({
      id,
      accountId: input.accountId,
      accountEmail: email,
      reason,
      operatorId: operator.operatorId,
      tokenHash: this.#ports.tokens.hash(token),
      requestedAt: now,
      expiresAt: new Date(now.getTime() + deletionConfirmDays * 24 * 60 * 60 * 1000),
    });
    if (created === 'open_exists') {
      return { status: 'conflict', code: 'open_exists' };
    }
    await this.#allowed(operator, `deletion_request:${id}:requested`);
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

  async cancel(
    operator: OperatorContext,
    id: string,
  ): Promise<DeletionResult<{ request: DeletionRequest }>> {
    return this.#close(operator, id, 'cancelled', null);
  }

  /** Completes a confirmed request after the operator types the account e-mail (FR-022). */
  async complete(
    operator: OperatorContext,
    id: string,
    typedEmail: string,
  ): Promise<DeletionResult<{ request: DeletionRequest }>> {
    return this.#close(operator, id, 'completed', typedEmail);
  }

  async #close(
    operator: OperatorContext,
    id: string,
    state: 'completed' | 'cancelled',
    typedEmail: string | null,
  ): Promise<DeletionResult<{ request: DeletionRequest }>> {
    if (!await this.#allowed(operator, `deletion_request:${id}:${state}`)) {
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
      if ((typedEmail ?? '').trim().toLowerCase() !== found.accountEmail) {
        return { status: 'invalid', fields: ['confirmEmail'] };
      }
      const closed = await this.#ports.closer.close(found.accountId, operator.operatorId);
      if (closed.status === 'refused') {
        return { status: 'conflict', code: 'close_conflict' };
      }
    }
    await this.#ports.store.close(id, state, operator.operatorId, now);
    return { status: 'ok', request: (await this.#ports.store.find(id))! };
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'deletion:write',
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
