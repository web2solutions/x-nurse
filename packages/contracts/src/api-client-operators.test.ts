import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';
import ApiFailure from './api-failure';

const operator = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'op@example.com',
  roles: ['support' as const],
  status: 'invited' as const,
  secondFactor: false,
  createdAt: '2026-12-11T10:00:00.000Z',
  inviteExpiresAt: '2026-12-18T10:00:00.000Z',
};

type Call = { url: string; method: string; auth: string | null; body: string | null };

/** A client whose fetch records each call and answers from the queue. */
function client(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const api = new ApiClient('http://api.test', async (url, init) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: new Headers(init?.headers).get('authorization'),
      body: typeof init?.body === 'string' ? init.body : null,
    });
    const [status, body] = answers.shift()!;
    return new Response(status === 204 ? null : JSON.stringify(body), { status });
  });
  return { api, calls };
}

describe('api client operator calls (003/FR-004)', () => {
  it('lists, invites, resends, regrants and deactivates with the operator token', async () => {
    const { api, calls } = client([
      [200, { operators: [operator] }],
      [201, { operator, mailSent: true }],
      [200, { operator, mailSent: false }],
      [200, { ...operator, roles: ['catalog editor', 'support'], status: 'active' }],
      [200, { ...operator, status: 'disabled' }],
      [204, null],
    ]);
    await expect(api.adminOperators('t')).resolves.toEqual([operator]);
    await expect(api.adminInviteOperator('t', { email: 'op@example.com', roles: ['support'] }))
      .resolves.toEqual({ operator, mailSent: true });
    await expect(api.adminResendOperatorInvite('t', operator.id))
      .resolves.toMatchObject({ mailSent: false });
    await expect(api.adminSetOperatorRoles('t', operator.id, ['catalog editor', 'support']))
      .resolves.toMatchObject({ roles: ['catalog editor', 'support'] });
    await expect(api.adminSetOperatorActive('t', operator.id, false))
      .resolves.toMatchObject({ status: 'disabled' });
    await expect(api.acceptOperatorInvite('tok', 'a long passphrase')).resolves.toBeUndefined();

    expect(calls.map((call) => [call.method, call.url.replace('http://api.test', '')])).toEqual([
      ['GET', '/v1/admin/operators'],
      ['POST', '/v1/admin/operators'],
      ['POST', `/v1/admin/operators/${operator.id}/invite`],
      ['PUT', `/v1/admin/operators/${operator.id}/roles`],
      ['PUT', `/v1/admin/operators/${operator.id}/active`],
      ['POST', '/v1/admin/auth/invite/accept'],
    ]);
    expect(calls.slice(0, 5).every((call) => call.auth === 'Bearer t')).toBe(true);
    expect(calls[5]!.auth).toBeNull();
    expect(JSON.parse(calls[4]!.body!)).toEqual({ active: false });
    expect(JSON.parse(calls[5]!.body!)).toEqual({ token: 'tok', password: 'a long passphrase' });
  });

  it('surfaces the last-super-admin refusal and rejects an unknown role in an answer', async () => {
    const { api } = client([
      [409, { code: 'last_super_admin', fields: [] }],
      [200, { operators: [{ ...operator, roles: ['owner'] }] }],
    ]);
    await expect(api.adminSetOperatorRoles('t', operator.id, ['support']))
      .rejects.toEqual(new ApiFailure(409, 'last_super_admin', []));
    await expect(api.adminOperators('t')).rejects.toThrow();
  });
});
