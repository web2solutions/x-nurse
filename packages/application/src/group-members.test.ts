import type { AuditRow } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import type {
  BackofficeReadStore, DashboardNumbers, GroupMemberSummary,
} from './backoffice-reads';
import type { OperatorContext } from './catalog-editor';
import GroupMembers from './group-members';

const now = new Date('2026-12-14T12:00:00Z');
const clock = { now: () => now };

const support: OperatorContext = { operatorId: 'op-1', roles: ['support'], origin: 'test' };
const editor: OperatorContext = { operatorId: 'op-2', roles: ['catalog editor'], origin: 'test' };

const ana: GroupMemberSummary = {
  memberId: 'member-1', name: 'Ana', accountId: 'account-1',
};
const bia: GroupMemberSummary = { memberId: 'member-2', name: 'Bia', accountId: null };

/** An in-memory store that records what the use case asked for. */
class FakeReadStore implements BackofficeReadStore {
  readonly calls: string[] = [];

  readonly audited: AuditRow[] = [];

  readonly searchCalls: [string, number][] = [];

  dashboardCalls = 0;

  missing = false;

  async groupMembers(accountId: string) {
    this.calls.push(accountId);
    return this.missing ? null : [ana, bia];
  }

  async searchAccounts(query: string, limit: number) {
    this.searchCalls.push([query, limit]);
    return { accounts: [], total: 0 };
  }

  async dashboard() {
    this.dashboardCalls += 1;
    return {} as DashboardNumbers;
  }

  async audit(row: AuditRow) {
    this.audited.push(row);
  }
}

function subject() {
  const store = new FakeReadStore();
  return {
    store,
    members: new GroupMembers(store, (row) => store.audit(row), clock),
  };
}

// XNU-153 (003/FR-013): support reads the group's members to record a member deletion; the
// read passes the role gate and is audited against the account.
describe('group members for support (003/FR-013, XNU-153)', () => {
  it('answers support with names and which member holds an account', async () => {
    const { members, store } = subject();
    const result = await members.list(support, 'account-1');
    expect(result).toEqual({ status: 'ok', value: { members: [ana, bia] } });
    expect(store.calls).toEqual(['account-1']);
  });

  it('answers not found when the account does not exist', async () => {
    const { members, store } = subject();
    store.missing = true;
    const result = await members.list(support, 'account-x');
    expect(result).toEqual({ status: 'not_found' });
  });

  it('denies a catalog editor before any member is read, and audits the attempt', async () => {
    const { members, store } = subject();
    const result = await members.list(editor, 'account-1');
    expect(result).toEqual({ status: 'denied' });
    expect(store.calls).toEqual([]);
    expect(store.audited).toMatchObject([
      {
        action: 'accounts:read', target: 'account:account-1', result: 'rejected', operatorId: 'op-2',
      },
    ]);
  });
});
