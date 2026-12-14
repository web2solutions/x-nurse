import type { AuditRow } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import type { OperatorContext } from './catalog-editor';
import DeletionRequests, {
  type DeletionRequest, type DeletionStore, type NewDeletionRequest,
} from './deletion-requests';

const now = new Date('2026-12-14T12:00:00Z');

const support: OperatorContext = { operatorId: 'op-1', roles: ['support'], origin: 'test' };

function request(overrides: Partial<DeletionRequest> = {}): DeletionRequest {
  return {
    id: 'request-1',
    accountId: 'account-1',
    accountEmail: 'ana@example.com',
    memberId: null,
    memberName: null,
    state: 'confirmed',
    reason: 'motivo bem longo',
    requestedVia: 'support',
    requestedByOperator: 'op-1',
    requestedByOperatorEmail: 'agent@example.com',
    requestedAt: now,
    expiresAt: new Date('2026-12-21T12:00:00Z'),
    confirmedAt: now,
    closedAt: null,
    ...overrides,
  };
}

/** An in-memory store that serves the one request under test. */
class FakeStore implements DeletionStore {
  served: DeletionRequest | null = request();

  previewAnswer: {
    memberName: string | null;
    accountEmail: string | null;
  } | null = { memberName: null, accountEmail: 'ana@example.com' };

  closed: { id: string; state: 'completed' | 'cancelled'; operatorId: string }[] = [];

  readonly accountEmailCalls: string[] = [];

  readonly memberCalls: [string, string][] = [];

  readonly listCalls: Date[] = [];

  readonly createCalls: NewDeletionRequest[] = [];

  readonly confirmCalls: string[] = [];

  async accountEmail(accountId: string) {
    this.accountEmailCalls.push(accountId);
    return 'ana@example.com';
  }

  async member(accountId: string, memberId: string) {
    this.memberCalls.push([accountId, memberId]);
    return null;
  }

  async list(at: Date) {
    this.listCalls.push(at);
    return [];
  }

  async find() {
    return this.served;
  }

  async create(input: NewDeletionRequest) {
    this.createCalls.push(input);
    return 'created' as const;
  }

  async confirm(tokenHash: string) {
    this.confirmCalls.push(tokenHash);
    return false;
  }

  async preview() {
    return this.previewAnswer;
  }

  async close(id: string, state: 'completed' | 'cancelled', operatorId: string) {
    this.closed.push({ id, state, operatorId });
    if (this.served) {
      this.served = { ...this.served, state, closedAt: now };
    }
    return true;
  }
}

function subject(store: FakeStore) {
  const audited: AuditRow[] = [];
  const closer = {
    outcome: {
      status: 'ok', deletedGroup: false, ownerAccountId: null,
    } as
    | { status: 'ok'; deletedGroup: boolean; ownerAccountId: string | null }
    | { status: 'not_found' }
    | { status: 'refused'; reason: 'conflict' },
    calls: [] as string[],
    async close(accountId: string) {
      this.calls.push(accountId);
      return this.outcome;
    },
  };
  const memberCloser = {
    outcome: { status: 'ok' } as
    | { status: 'ok' }
    | { status: 'not_found' }
    | { status: 'refused'; reason: 'member_has_account' | 'conflict' },
    calls: [] as string[],
    async close(memberId: string) {
      this.calls.push(memberId);
      return this.outcome;
    },
  };
  const deletions = new DeletionRequests({
    store,
    closer,
    memberCloser,
    mailer: { sendDeletionConfirmation: async () => {} },
    link: (token) => `http://app.test/confirmar-exclusao#${token}`,
    tokens: {
      newToken: () => 't'.repeat(32),
      hash: (token) => `hash(${token})`,
    },
    ids: { next: () => 'request-1' },
    clock: { now: () => now },
    logs: { write: () => {} },
    saveAudit: async (row) => { audited.push(row); },
  });
  return {
    deletions, closer, memberCloser, audited,
  };
}

// XNU-153 (003/FR-013): the mailed token opens a screen that names the account or the member,
// and completion closes the member through CloseMember, never the whole account.
describe('deletion requests preview and member completion (003/FR-013, XNU-153)', () => {
  it('rejects a preview token outside the length window before any lookup', async () => {
    const store = new FakeStore();
    const { deletions } = subject(store);
    await expect(deletions.preview('short')).resolves.toEqual({ status: 'rejected' });
  });

  it('rejects a preview when no open request carries the token', async () => {
    const store = new FakeStore();
    store.previewAnswer = null;
    const { deletions } = subject(store);
    await expect(deletions.preview('t'.repeat(32))).resolves.toEqual({ status: 'rejected' });
  });

  it('rejects a preview when the open request names neither account nor member', async () => {
    const store = new FakeStore();
    store.previewAnswer = { memberName: null, accountEmail: null };
    const { deletions } = subject(store);
    await expect(deletions.preview('t'.repeat(32))).resolves.toEqual({ status: 'rejected' });
  });

  it('previews an account request by its e-mail', async () => {
    const store = new FakeStore();
    const { deletions } = subject(store);
    await expect(deletions.preview('t'.repeat(32)))
      .resolves.toEqual({ kind: 'account', target: 'ana@example.com' });
  });

  it('refuses to complete a member whose closer reports an account appeared', async () => {
    const store = new FakeStore();
    store.served = request({ memberId: 'member-1', memberName: 'Bia' });
    const { deletions, memberCloser, closer } = subject(store);
    memberCloser.outcome = { status: 'refused', reason: 'member_has_account' };
    await expect(deletions.complete(support, 'request-1', ' Bia '))
      .resolves.toEqual({ status: 'conflict', code: 'member_has_account' });
    expect(memberCloser.calls).toEqual(['member-1']);
    expect(closer.calls).toEqual([]);
  });

  it('maps a member removal conflict without touching the account', async () => {
    const store = new FakeStore();
    store.served = request({ memberId: 'member-1', memberName: 'Bia' });
    const { deletions, memberCloser } = subject(store);
    memberCloser.outcome = { status: 'refused', reason: 'conflict' };
    await expect(deletions.complete(support, 'request-1', 'Bia'))
      .resolves.toEqual({ status: 'conflict', code: 'close_conflict' });
    expect(memberCloser.calls).toEqual(['member-1']);
  });

  it('maps an account close refusal and never reaches the member closer', async () => {
    const store = new FakeStore();
    const { deletions, closer, memberCloser } = subject(store);
    closer.outcome = { status: 'refused', reason: 'conflict' };
    await expect(deletions.complete(support, 'request-1', 'ana@example.com'))
      .resolves.toEqual({ status: 'conflict', code: 'close_conflict' });
    expect(closer.calls).toEqual(['account-1']);
    expect(memberCloser.calls).toEqual([]);
  });
});
