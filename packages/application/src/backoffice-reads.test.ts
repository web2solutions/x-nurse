import type { AuditRow } from '@x-nurse/domain';
import {
  describe, expect, it,
} from 'bun:test';
import AccountSearch, { accountQueryMaxLength } from './account-search';
import DashboardSummary from './dashboard-summary';
import type {
  AccountSummary, BackofficeReadStore, DashboardNumbers, DayCount,
} from './backoffice-reads';
import type { OperatorContext } from './catalog-editor';

const account: AccountSummary = {
  id: '00000000-0000-4000-8000-0000000000a1',
  email: 'ana@example.com',
  groupId: '00000000-0000-4000-8000-0000000000f1',
  groupTimeZone: 'America/Sao_Paulo',
  members: 2,
  items: 3,
  protocols: 1,
  status: 'active',
  createdAt: new Date('2026-12-07T10:00:00Z'),
  lastAccess: new Date('2026-12-07T11:00:00Z'),
};

const numbers: DashboardNumbers = {
  accounts: 40,
  groups: 12,
  activeAccounts: 30,
  items: 60,
  activeProtocols: 9,
  publishedProducts: 302,
  failedRuns: 1,
  signUpsPerDay: [{ day: '2026-12-07', count: 2 } satisfies DayCount],
  confirmedDosesPerDay: [{ day: '2026-12-07', count: 5 } satisfies DayCount],
};

/** An in-memory store that records what the use case asked for. */
class FakeReadStore implements BackofficeReadStore {
  readonly searches: { query: string; limit: number }[] = [];

  readonly audited: AuditRow[] = [];

  dashboardCalls = 0;

  async searchAccounts(query: string, limit: number) {
    this.searches.push({ query, limit });
    return { accounts: [account], total: 1 };
  }

  async dashboard() {
    this.dashboardCalls += 1;
    return numbers;
  }

  async audit(row: AuditRow) {
    this.audited.push(row);
  }

  readonly memberCalls: string[] = [];

  async groupMembers(accountId: string) {
    this.memberCalls.push(accountId);
    return [{ memberId: 'member-1', name: 'Ana', accountId: null }];
  }
}

const now = new Date('2026-12-07T12:00:00Z');
const clock = { now: () => now };

const support: OperatorContext = { operatorId: 'op-1', roles: ['support'], origin: 'test' };
const editor: OperatorContext = { operatorId: 'op-2', roles: ['catalog editor'], origin: 'test' };
/** A deactivated operator: the session still resolves, but the roles row is empty. */
const deactivated: OperatorContext = { operatorId: 'op-3', roles: [], origin: 'test' };

function audited() {
  const store = new FakeReadStore();
  return {
    store,
    search: new AccountSearch(store, (row) => store.audit(row), clock),
    dashboard: new DashboardSummary(store, (row) => store.audit(row), clock),
  };
}

describe('account search (003/FR-011)', () => {
  it('answers support with identifiers and counts, health data absent', async () => {
    const { search, store } = audited();
    const result = await search.search(support, '  ana@example.com  ');
    expect(result).toEqual({ status: 'ok', value: { accounts: [account], total: 1 } });
    expect(store.searches).toEqual([{ query: 'ana@example.com', limit: 25 }]);
  });

  it('clamps a search text past the maximum before it reaches the store', async () => {
    const { search, store } = audited();
    await search.search(support, 'x'.repeat(accountQueryMaxLength + 20));
    expect(store.searches[0]!.query).toHaveLength(accountQueryMaxLength);
  });

  it('denies a catalog editor before any account is read, and audits the attempt', async () => {
    const { search, store } = audited();
    const result = await search.search(editor, 'ana@example.com');
    expect(result).toEqual({ status: 'denied' });
    expect(store.searches).toEqual([]);
    expect(store.audited).toMatchObject([
      {
        action: 'accounts:read', target: 'accounts', result: 'rejected', operatorId: 'op-2',
      },
    ]);
  });
});

describe('dashboard summary (003/FR-021)', () => {
  it('answers every operator role with aggregates only', async () => {
    const { dashboard } = audited();
    const result = await dashboard.summarize(editor);
    expect(result).toEqual({ status: 'ok', value: numbers });
  });

  it('denies a deactivated operator before any aggregate is read, and audits the attempt', async () => {
    const { dashboard, store } = audited();
    const result = await dashboard.summarize(deactivated);
    expect(result).toEqual({ status: 'denied' });
    expect(store.dashboardCalls).toBe(0);
    expect(store.audited).toMatchObject([
      {
        action: 'dashboard:read', target: 'dashboard', result: 'rejected', operatorId: 'op-3',
      },
    ]);
  });
});
