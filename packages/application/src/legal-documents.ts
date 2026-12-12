import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

export const legalKinds = ['terms', 'privacy'] as const;
export type LegalKind = (typeof legalKinds)[number];

export type LegalDocument = {
  kind: LegalKind;
  version: number;
  bodyPt: string;
  bodyEn: string;
  changeNote: string | null;
  publishedAt: Date;
  publishedByEmail: string | null;
  /** Accounts that accepted this version (backoffice only; 0 elsewhere). */
  acceptances: number;
};

export type LegalText = Pick<LegalDocument, 'bodyPt' | 'bodyEn' | 'changeNote'>;

export interface LegalDocumentStore {
  /** Every version of both documents, newest first, with acceptance counts. */
  history(): Promise<LegalDocument[]>;
  /** Publishes the next version of a kind under a lock; returns its number. */
  publish(kind: LegalKind, text: LegalText, by: string, at: Date): Promise<number>;
  /** The newest version of each kind that exists. */
  current(): Promise<LegalDocument[]>;
  /** The current versions this account has not accepted yet. */
  pending(accountId: string): Promise<LegalDocument[]>;
  /** Records the acceptance; false when that version is not the current one of its kind. */
  accept(accountId: string, kind: LegalKind, version: number, at: Date): Promise<boolean>;
}

export type LegalResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'conflict'; code: 'version_outdated' };

/**
 * Terms of use and privacy policy (003/FR-024; 001 "Legal acceptance"). A super admin publishes
 * a new version in Portuguese and English; every account then has to accept it before using
 * the app again. Each acceptance is kept as history (decision 0019 item 4).
 */
export default class LegalDocuments {
  readonly #store: LegalDocumentStore;

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  constructor(ports: {
    store: LegalDocumentStore;
    clock: { now(): Date };
    saveAudit: (row: AuditRow) => Promise<void>;
  }) {
    this.#store = ports.store;
    this.#clock = ports.clock;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async history(operator: OperatorContext): Promise<LegalResult<{ documents: LegalDocument[] }>> {
    if (!await this.#allowed(operator, 'legal:history')) {
      return { status: 'denied' };
    }
    return { status: 'ok', documents: await this.#store.history() };
  }

  async publish(
    operator: OperatorContext,
    kind: LegalKind,
    text: LegalText,
  ): Promise<LegalResult<{ documents: LegalDocument[] }>> {
    if (!await this.#allowed(operator, `legal:${kind}:publish`)) {
      return { status: 'denied' };
    }
    await this.#store.publish(kind, {
      bodyPt: text.bodyPt.trim(),
      bodyEn: text.bodyEn.trim(),
      changeNote: text.changeNote?.trim() || null,
    }, operator.operatorId, this.#clock.now());
    return { status: 'ok', documents: await this.#store.history() };
  }

  current(): Promise<LegalDocument[]> {
    return this.#store.current();
  }

  pending(accountId: string): Promise<LegalDocument[]> {
    return this.#store.pending(accountId);
  }

  /** Accepts one version; a version that is no longer current is refused. */
  async accept(
    accountId: string,
    kind: LegalKind,
    version: number,
  ): Promise<LegalResult<{ pending: LegalDocument[] }>> {
    if (!await this.#store.accept(accountId, kind, version, this.#clock.now())) {
      return { status: 'conflict', code: 'version_outdated' };
    }
    return { status: 'ok', pending: await this.#store.pending(accountId) };
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'terms:write',
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
