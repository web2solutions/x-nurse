import { describe, expect, it } from 'bun:test';
import { ZodError } from 'zod';
import ApiClient from './api-client';
import ApiFailure from './api-failure';

const account = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'ana@example.com',
  groupId: '00000000-0000-4000-8000-000000000002',
  groupTimeZone: 'America/Sao_Paulo',
  members: 2,
  items: 3,
  protocols: 1,
  status: 'active' as const,
  createdAt: '2026-12-07T10:00:00.000Z',
  lastAccess: '2026-12-07T11:00:00.000Z',
};

const search = { accounts: [account], total: 1 };

const dashboard = {
  accounts: 40,
  groups: 12,
  activeAccounts: 30,
  items: 60,
  activeProtocols: 9,
  publishedProducts: 302,
  failedRuns: 1,
  signUpsPerDay: [{ day: '2026-12-07', count: 2 }],
  confirmedDosesPerDay: [{ day: '2026-12-07', count: 5 }],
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

describe('api client backoffice reads (003/FR-011, FR-021)', () => {
  it('sends the operator token and the search text to the accounts route', async () => {
    const { api, calls } = client([
      [200, search],
      [200, { accounts: [], total: 0 }],
    ]);
    await expect(api.adminAccounts('t', ' ana@example.com ')).resolves.toEqual(search);
    await expect(api.adminAccounts('t')).resolves.toMatchObject({ total: 0 });
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/admin/accounts?q=ana%40example.com',
      'http://api.test/v1/admin/accounts',
    ]);
    expect(calls.every((call) => call.auth === 'Bearer t')).toBe(true);
  });

  it('returns the dashboard aggregates and maps failures', async () => {
    const { api, calls } = client([
      [200, dashboard],
      [403, { code: 'role_denied' }],
    ]);
    await expect(api.adminDashboard('t')).resolves.toEqual(dashboard);
    await expect(api.adminDashboard('t')).rejects.toBeInstanceOf(ApiFailure);
    expect(calls[0]!.url).toBe('http://api.test/v1/admin/dashboard');
  });
});

it('003/FR-029 reads the pending site refresh queue with the operator token', async () => {
  const status = { pending: 1, scopes: ['catalog'], lastSucceededAt: null };
  const { api, calls } = client([[200, status], [200, { ...status, pending: '1' }]]);
  expect(await api.adminSiteRefresh('op')).toEqual(status);
  expect(calls).toEqual([{ url: 'http://api.test/v1/admin/site-refresh', auth: 'Bearer op' }]);
  await expect(api.adminSiteRefresh('op')).rejects.toThrow(ZodError);
});
