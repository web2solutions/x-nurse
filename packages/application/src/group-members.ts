import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';
import type { BackofficeReadStore, GroupMemberSummary } from './backoffice-reads';

export type GroupMembersResult =
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'ok'; value: { members: GroupMemberSummary[] } };

/**
 * The members of the account's group for support (003/FR-013; XNU-153): names and which member
 * holds an account, so support can record a member deletion and the API refuses a member with
 * an account — that person closes the account instead. Identity columns only; health data
 * never lives on members and does not travel here. Every call passes the role gate, which
 * audits the read against the account.
 */
export default class GroupMembers {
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

  async list(operator: OperatorContext, accountId: string): Promise<GroupMembersResult> {
    const accepted = await this.#allowed(operator, accountId);
    if (!accepted) {
      return { status: 'denied' };
    }
    const found = await this.#store.groupMembers(accountId);
    if (found === null) {
      return { status: 'not_found' };
    }
    return { status: 'ok', value: { members: found } };
  }

  async #allowed(operator: OperatorContext, accountId: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'accounts:read',
      target: `account:${accountId}`,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
