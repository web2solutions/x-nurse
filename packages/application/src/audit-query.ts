import {
  OperatorGate, RoleMatrix, type AuditRow, type OperatorRole,
} from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';

/** The filters of an audit query (003/FR-018); `to` is an exclusive upper bound. */
export type AuditFilter = {
  operator?: string;
  action?: string;
  target?: string;
  from?: Date;
  to?: Date;
  /** Leaves out the allowed reads, so the trail shows what changed and what was refused. */
  changesOnly?: boolean;
  page: number;
  pageSize: number;
};

export type AuditEntryRecord = {
  id: string;
  operatorId: string;
  operatorEmail: string | null;
  roles: string[];
  action: string;
  target: string;
  result: 'allowed' | 'rejected';
  at: Date;
  origin: string;
  correlationId: string;
  before: Record<string, string> | null;
  after: Record<string, string> | null;
  /** Why the action was taken (decision 0019 item 5); null for actions that need none. */
  justification: string | null;
};

/** The store-facing query: read-own is already resolved to an exact operator id. */
export type AuditSearch = {
  operatorId?: string;
  operatorEmail?: string;
  action?: string;
  target?: string;
  from?: Date;
  to?: Date;
  changesOnly?: boolean;
  limit: number;
  offset: number;
};

export interface AuditStore {
  search(query: AuditSearch): Promise<{ entries: AuditEntryRecord[]; total: number }>;
  audit(row: AuditRow): Promise<void>;
}

export type AuditEntriesPage = {
  entries: AuditEntryRecord[];
  total: number;
  page: number;
  pageSize: number;
};

export type AuditQueryResult = { status: 'ok'; value: AuditEntriesPage } | { status: 'denied' };

/** The largest page a caller may ask for; the export uses it as its row cap (003/FR-018). */
export const auditRowCap = 10_000;

/**
 * Audit queries (003/FR-018, role matrix §6.1): a super admin reads every row and filters by
 * operator, action, target, and period; every other role reads only its own rows, whatever
 * operator filter it sends. Every query passes the role gate, which audits the attempt.
 */
export default class AuditQuery {
  readonly #store: AuditStore;

  readonly #clock: Clock;

  readonly #gate: OperatorGate;

  readonly #matrix = new RoleMatrix();

  constructor(store: AuditStore, clock: Clock) {
    this.#store = store;
    this.#clock = clock;
    this.#gate = new OperatorGate((row) => store.audit(row));
  }

  async entries(operator: OperatorContext, filter: AuditFilter): Promise<AuditQueryResult> {
    const roles = operator.roles as OperatorRole[];
    const all = this.#matrix.allows(roles, 'audit:read-all');
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles,
      active: true,
      action: all ? 'audit:read-all' : 'audit:read-own',
      target: 'audit',
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    if (result.status !== 'accepted') {
      return { status: 'denied' };
    }
    const page = Math.max(1, Math.floor(filter.page));
    const pageSize = Math.min(auditRowCap, Math.max(1, Math.floor(filter.pageSize)));
    const search: AuditSearch = {
      ...(all && filter.operator?.trim() ? { operatorEmail: filter.operator.trim() } : {}),
      ...(all ? {} : { operatorId: operator.operatorId }),
      ...(filter.action?.trim() ? { action: filter.action.trim() } : {}),
      ...(filter.target?.trim() ? { target: filter.target.trim() } : {}),
      ...(filter.from ? { from: filter.from } : {}),
      ...(filter.to ? { to: filter.to } : {}),
      ...(filter.changesOnly ? { changesOnly: true } : {}),
      limit: pageSize,
      offset: (page - 1) * pageSize,
    };
    const found = await this.#store.search(search);
    return {
      status: 'ok',
      value: {
        entries: found.entries, total: found.total, page, pageSize,
      },
    };
  }
}
