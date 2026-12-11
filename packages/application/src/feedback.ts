import {
  OperatorGate, type AuditRow, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

export const feedbackCategories = ['bug', 'suggestion', 'usage', 'other'] as const;
export const feedbackStates = ['new', 'read', 'resolved', 'archived'] as const;

export type FeedbackCategory = (typeof feedbackCategories)[number];
export type FeedbackState = (typeof feedbackStates)[number];

export type FeedbackInput = {
  stars: number | null;
  category: FeedbackCategory;
  message: string;
  allowContact: boolean;
};

export type FeedbackNote = {
  id: string;
  operatorEmail: string | null;
  body: string;
  createdAt: Date;
};

export type FeedbackEntry = {
  id: string;
  stars: number | null;
  category: FeedbackCategory;
  message: string;
  allowContact: boolean;
  /** The account's current e-mail, only when the person allowed contact. */
  contactEmail: string | null;
  state: FeedbackState;
  sentAt: Date;
  updatedAt: Date;
  notes: FeedbackNote[];
};

export interface FeedbackStore {
  send(accountId: string, entry: FeedbackInput & { id: string; at: Date }): Promise<void>;
  list(state: FeedbackState | null): Promise<FeedbackEntry[]>;
  find(id: string): Promise<FeedbackEntry | null>;
  setState(id: string, state: FeedbackState, operatorId: string, at: Date): Promise<boolean>;
  addNote(note: {
    id: string; feedbackId: string; operatorId: string; body: string; at: Date;
  }): Promise<void>;
}

export type FeedbackPorts = {
  store: FeedbackStore;
  ids: { next(): string };
  clock: { now(): Date };
  saveAudit: (row: AuditRow) => Promise<void>;
};

export type FeedbackResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'invalid'; fields: string[] };

/**
 * Customer feedback (001 "Feedback"; 003/FR-015, AC-015.1). A customer sends it from the app;
 * support and the super admin read it, change its state, and add notes. Operator steps pass
 * the role gate and are audited against the feedback id; the message never reaches the audit.
 */
export default class FeedbackDesk {
  readonly #ports: FeedbackPorts;

  readonly #gate: OperatorGate;

  constructor(ports: FeedbackPorts) {
    this.#ports = ports;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  /** The signed-in customer sends feedback; the account comes from the session. */
  async send(accountId: string, input: FeedbackInput): Promise<FeedbackResult<{ id: string }>> {
    const message = input.message.trim();
    const fields = [
      ...(message.length === 0 || message.length > 2000 ? ['message'] : []),
      ...(input.stars === null || FeedbackDesk.#validStars(input.stars) ? [] : ['stars']),
    ];
    if (fields.length > 0) {
      return { status: 'invalid', fields };
    }
    const id = this.#ports.ids.next();
    await this.#ports.store.send(accountId, {
      ...input, message, id, at: this.#ports.clock.now(),
    });
    return { status: 'ok', id };
  }

  async list(
    operator: OperatorContext,
    state: FeedbackState | null,
  ): Promise<FeedbackResult<{ entries: FeedbackEntry[] }>> {
    if (!await this.#allowed(operator, 'feedback')) {
      return { status: 'denied' };
    }
    return { status: 'ok', entries: await this.#ports.store.list(state) };
  }

  async setState(
    operator: OperatorContext,
    id: string,
    state: FeedbackState,
  ): Promise<FeedbackResult<{ entry: FeedbackEntry }>> {
    if (!await this.#allowed(operator, `feedback:${id}:${state}`)) {
      return { status: 'denied' };
    }
    const at = this.#ports.clock.now();
    const saved = await this.#ports.store.setState(id, state, operator.operatorId, at);
    return this.#found(id, saved);
  }

  async addNote(
    operator: OperatorContext,
    id: string,
    body: string,
  ): Promise<FeedbackResult<{ entry: FeedbackEntry }>> {
    if (!await this.#allowed(operator, `feedback:${id}:note`)) {
      return { status: 'denied' };
    }
    const text = body.trim();
    if (text.length === 0 || text.length > 1000) {
      return { status: 'invalid', fields: ['body'] };
    }
    if (!await this.#ports.store.find(id)) {
      return { status: 'not_found' };
    }
    await this.#ports.store.addNote({
      id: this.#ports.ids.next(),
      feedbackId: id,
      operatorId: operator.operatorId,
      body: text,
      at: this.#ports.clock.now(),
    });
    return this.#found(id, true);
  }

  static #validStars(stars: number): boolean {
    return Number.isInteger(stars) && stars >= 1 && stars <= 5;
  }

  async #found(id: string, saved: boolean): Promise<FeedbackResult<{ entry: FeedbackEntry }>> {
    const entry = saved ? await this.#ports.store.find(id) : null;
    return entry ? { status: 'ok', entry } : { status: 'not_found' };
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'feedback:write',
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
