import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';
import ApiFailure from './api-failure';

const entry = {
  id: 'e1',
  operatorId: 'op-1',
  operatorEmail: 'editor@example.com',
  roles: ['catalog editor'],
  action: 'catalog:read',
  target: 'products',
  result: 'allowed' as const,
  at: '2026-12-07T10:00:00.000Z',
  origin: '127.0.0.1 test',
  correlationId: 'c-1',
  before: null,
  after: null,
  justification: null,
};

const page = {
  entries: [entry], total: 1, page: 2, pageSize: 25,
};

type Call = { url: string; auth: string | null };

/** A client whose fetch records each call and answers from the queue. */
function client(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const api = new ApiClient('http://api.test', async (url, init) => {
    calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
    const [status, body] = answers.shift()!;
    return new Response(JSON.stringify(body), { status });
  });
  return { api, calls };
}

describe('api client audit calls (003/FR-018)', () => {
  it('sends the operator token and the filters to the audit route', async () => {
    const { api, calls } = client([
      [200, page],
      [200, {
        entries: [], total: 0, page: 1, pageSize: 25,
      }],
      [200, page],
    ]);
    await expect(api.adminAudit('t', {
      operator: 'editor@example.com', action: 'catalog', from: '2026-12-01', to: '2026-12-07', page: 2, pageSize: 25,
    })).resolves.toEqual(page);
    await expect(api.adminAudit('t')).resolves.toMatchObject({ total: 0 });
    await api.adminAudit('t', { changesOnly: true });
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/admin/audit?operator=editor%40example.com&action=catalog&from=2026-12-01&to=2026-12-07&page=2&pageSize=25',
      'http://api.test/v1/admin/audit',
      'http://api.test/v1/admin/audit?changes=1',
    ]);
    expect(calls.every((call) => call.auth === 'Bearer t')).toBe(true);
  });

  it('returns the export CSV and maps failures', async () => {
    const { api, calls } = client([
      [200, { csv: 'quando,operador\n2026-12-07,editor@example.com\n' }],
      [403, { code: 'role_denied' }],
    ]);
    await expect(api.adminAuditExport('t', { operator: 'editor@example.com' }))
      .resolves.toContain('editor@example.com');
    await expect(api.adminAuditExport('t')).rejects.toBeInstanceOf(ApiFailure);
    expect(calls[0]!.url).toBe('http://api.test/v1/admin/audit/export?operator=editor%40example.com');
  });
});
