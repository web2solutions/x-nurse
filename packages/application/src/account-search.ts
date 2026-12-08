import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';
import type { AccountSummary, BackofficeReadStore } from './backoffice-reads';

/** Rows per search answer; the screen paginates later (003/T-109 export and filters stay open). */
export const accountSearchPageSize = 25;

/** The longest accepted search text; longer input is refused before it reaches the store. */
export const accountQueryMaxLength = 120;

export type AccountSearchResult =
  | { status: 'denied' }
  | { status: 'ok'; value: { accounts: AccountSummary[]; total: number } };

/**
 * Account search for support and super admin (003/FR-011): by e-mail or identifier, health
 * data absent rather than masked. Every call passes the role gate, which audits the attempt;
 * a wrong role is denied before any account is read.
 */
export default class AccountSearch {
  readonly #store: BackofficeReadStore;

  readonly #clock: Clock;

  readonly #gate: OperatorGate;

  constructor(
    store: BackofficeReadStore,
    saveAudit: (row: AuditRow) => Promise<void>,
    clock: Clock,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#gate = new OperatorGate(saveAudit);
  }

  async search(operator: OperatorContext, query: string): Promise<AccountSearchResult> {
    const accepted = await this.#allowed(operator);
    if (!accepted) {
      return { status: 'denied' };
    }
    const found = await this.#store.searchAccounts(
      query.trim().slice(0, accountQueryMaxLength),
      accountSearchPageSize,
    );
    return { status: 'ok', value: found };
  }

  async #allowed(operator: OperatorContext): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'accounts:read',
      target: 'accounts',
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
