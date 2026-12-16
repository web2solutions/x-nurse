import type { AuditRow } from '@x-nurse/domain';
import {
  describe, expect, it,
} from 'bun:test';
import AuditQuery, {
  type AuditEntryRecord, type AuditSearch, type AuditStore,
} from './audit-query';
import type { OperatorContext } from './catalog-editor';

const entry: AuditEntryRecord = {
  id: 'e1',
  operatorId: 'op-1',
  operatorEmail: 'editor@example.com',
  roles: ['catalog editor'],
  action: 'catalog:read',
  target: 'products',
  result: 'allowed',
  at: new Date('2026-12-07T10:00:00Z'),
  origin: 'test',
  correlationId: 'c-1',
  before: null,
  after: null,
  justification: null,
};

/** An in-memory store that records what the use case asked for. */
class FakeAuditStore implements AuditStore {
  readonly searches: AuditSearch[] = [];

  readonly audited: AuditRow[] = [];

  total = 41;

  async search(query: AuditSearch) {
    this.searches.push(query);
    return { entries: [entry], total: this.total };
  }

  async audit(row: AuditRow) {
    this.audited.push(row);
  }
}

const now = new Date('2026-12-07T12:00:00Z');
const clock = { now: () => now };

const admin: OperatorContext = { operatorId: 'op-admin', roles: ['super admin'], origin: 'test' };
const editor: OperatorContext = { operatorId: 'op-1', roles: ['catalog editor'], origin: 'test' };

const filter = {
  page: 3, pageSize: 20,
};

describe('audit query (003/FR-018)', () => {
  it('lets a super admin filter by operator, action, target, and period, and paginates', async () => {
    const store = new FakeAuditStore();
    const query = new AuditQuery(store, clock);
    const result = await query.entries(admin, {
      ...filter,
      operator: ' editor@example.com ',
      action: 'catalog',
      target: 'product',
      from: new Date('2026-12-01T00:00:00Z'),
      to: new Date('2026-12-08T00:00:00Z'),
    });
    expect(result).toEqual({
      status: 'ok',
      value: {
        entries: [entry], total: 41, page: 3, pageSize: 20,
      },
    });
    expect(store.searches).toEqual([{
      operatorEmail: 'editor@example.com',
      action: 'catalog',
      target: 'product',
      from: new Date('2026-12-01T00:00:00Z'),
      to: new Date('2026-12-08T00:00:00Z'),
      limit: 20,
      offset: 40,
    }]);
    expect(store.audited).toHaveLength(1);
    expect(store.audited[0]).toMatchObject({
      operatorId: 'op-admin', action: 'audit:read-all', result: 'allowed', target: 'audit',
    });
  });

  it('forces any other role to its own rows and ignores the operator filter (§6.1)', async () => {
    const store = new FakeAuditStore();
    const query = new AuditQuery(store, clock);
    const result = await query.entries(editor, { page: 1, pageSize: 25, operator: 'someone-else@example.com' });
    expect(result.status).toBe('ok');
    expect(store.searches).toEqual([{ operatorId: 'op-1', limit: 25, offset: 0 }]);
    expect(store.audited[0]).toMatchObject({ action: 'audit:read-own', result: 'allowed' });
  });

  it('clamps the page and the page size', async () => {
    const store = new FakeAuditStore();
    const query = new AuditQuery(store, clock);
    await query.entries(admin, { page: 0, pageSize: 999_999 });
    expect(store.searches[0]).toMatchObject({ limit: 10_000, offset: 0 });
    await query.entries(admin, { page: -4, pageSize: 0 });
    expect(store.searches[1]).toMatchObject({ limit: 1, offset: 0 });
  });

  it('denies an operator with no role and audits the refusal', async () => {
    const store = new FakeAuditStore();
    const query = new AuditQuery(store, clock);
    const result = await query.entries({ operatorId: 'op-x', roles: [], origin: 'test' }, filter);
    expect(result).toEqual({ status: 'denied' });
    expect(store.searches).toHaveLength(0);
    expect(store.audited[0]).toMatchObject({ action: 'audit:read-own', result: 'rejected' });
  });
});
