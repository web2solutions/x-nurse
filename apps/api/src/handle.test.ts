import { adminRoutes } from '@x-nurse/contracts';
import { describe, expect, it } from 'vitest';
import { ApiRouter } from './handle';

const now = new Date('2026-11-29T12:00:00.000Z');
const canned = ['account-1', 'audit-1', '"accounts":0', '"groups":0'];

const idle = {
  register: async () => ({ status: 500, body: { code: 'unused', message: 'unused', fields: [] } }),
  signIn: async () => ({ status: 500, body: { code: 'unused', message: 'unused', fields: [] } }),
};

describe('api layer', () => {
  it('does not answer admin routes with canned ids', async () => {
    const router = new ApiRouter(idle);
    const calls = [
      { method: 'get', path: '/v1/admin/accounts', body: {} },
      { method: 'post', path: '/v1/admin/catalog', body: { productId: 'sema' } },
      { method: 'get', path: '/v1/admin/audit', body: {} },
      { method: 'post', path: '/v1/admin/payouts', body: { payoutId: 'p1', decision: 'rejected' } },
      { method: 'get', path: '/v1/admin/dashboard', body: {} },
    ];
    await Promise.all(calls.map(async (call) => {
      const response = await router.handle({
        method: call.method,
        path: call.path,
        body: call.body,
        audience: 'admin',
        locale: 'en',
        now,
      }, 'test');
      const route = adminRoutes.find((item) => item.path === call.path);
      expect(route).toBeDefined();
      expect(response.status).toBe(501);
      expect(response.body).toEqual({
        code: 'not_implemented',
        message: 'not implemented',
        fields: [],
      });
      canned.forEach((token) => {
        expect(JSON.stringify(response.body)).not.toContain(token);
      });
    }));

    const customer = await router.handle({
      method: 'get',
      path: '/v1/admin/dashboard',
      body: {},
      audience: 'app',
      locale: 'en',
      now,
    }, 'test');
    expect(customer.status).toBe(403);
    expect(customer.body).toMatchObject({ code: 'role_denied' });

    const portuguese = await router.handle({
      method: 'post',
      path: '/v1/admin/catalog',
      body: {},
      audience: 'admin',
      locale: 'pt',
      now,
    }, 'test');
    expect(portuguese.status).toBe(400);
    expect(portuguese.body).toMatchObject({
      code: 'validation_failed',
      message: 'Confira os campos destacados.',
      fields: ['productId'],
    });

    const missing = await router.handle({
      method: 'get',
      path: '/v1/missing',
      body: {},
      audience: 'admin',
      locale: 'en',
      now,
    }, 'test');
    expect(missing.status).toBe(404);

    const anonymous = await router.handle({
      method: 'get',
      path: '/v1/admin/dashboard',
      body: {},
      audience: null,
      locale: 'en',
      now,
    }, 'test');
    expect(anonymous.status).toBe(403);
  });

  it('returns the customer action body for register and sign-in', async () => {
    const accountId = '33333333-3333-4333-8333-333333333333';
    const router = new ApiRouter({
      register: async () => ({
        status: 201,
        body: {
          accountId,
          email: 'ana@example.com',
          displayName: 'Ana',
          status: 'confirmation_required',
        },
      }),
      signIn: async () => ({
        status: 200,
        body: {
          accountId,
          email: 'ana@example.com',
          displayName: 'Ana',
          status: 'confirmation_required',
        },
      }),
    });
    const registered = await router.handle({
      method: 'POST',
      path: '/v1/customer/register',
      body: {},
      audience: null,
      locale: 'pt',
      now,
    }, 'test');
    expect(registered.status).toBe(201);
    expect(registered.body).toMatchObject({ accountId });
    expect(JSON.stringify(registered.body)).not.toContain('account-1');
    const signed = await router.handle({
      method: 'POST',
      path: '/v1/customer/sign-in',
      body: {},
      audience: null,
      locale: 'pt',
      now,
    }, 'test');
    expect(signed.status).toBe(200);
    expect(signed.body).toMatchObject({ accountId });
  });
});
