import { adminRoutes } from '@x-nurse/contracts';
import { describe, expect, it } from 'vitest';
import { handleApi } from './handle';

const now = new Date('2026-11-29T12:00:00.000Z');

describe('api layer', () => {
  it('answers every published admin route and rejects the other audience', () => {
    const calls = [
      { method: 'get', path: '/v1/admin/accounts', body: {} },
      { method: 'post', path: '/v1/admin/catalog', body: { productId: 'sema' } },
      { method: 'get', path: '/v1/admin/audit', body: {} },
      { method: 'post', path: '/v1/admin/payouts', body: { payoutId: 'p1', decision: 'rejected' } },
      { method: 'get', path: '/v1/admin/dashboard', body: {} },
    ];
    calls.forEach((call) => {
      const response = handleApi({
        method: call.method,
        path: call.path,
        body: call.body,
        audience: 'admin',
        locale: 'en',
        now,
      });
      const route = adminRoutes.find((item) => item.path === call.path);
      expect(response.status).toBe(200);
      expect(route?.output.safeParse(response.body).success).toBe(true);
    });

    const customer = handleApi({
      method: 'get',
      path: '/v1/admin/dashboard',
      body: {},
      audience: 'app',
      locale: 'en',
      now,
    });
    expect(customer.status).toBe(403);
    expect(customer.body).toMatchObject({ code: 'role_denied' });

    const portuguese = handleApi({
      method: 'post',
      path: '/v1/admin/catalog',
      body: {},
      audience: 'admin',
      locale: 'pt',
      now,
    });
    expect(portuguese.status).toBe(400);
    expect(portuguese.body).toMatchObject({
      code: 'validation_failed',
      message: 'Confira os campos destacados.',
      fields: ['productId'],
    });

    const missing = handleApi({
      method: 'get',
      path: '/v1/missing',
      body: {},
      audience: 'admin',
      locale: 'en',
      now,
    });
    expect(missing.status).toBe(404);

    const anonymous = handleApi({
      method: 'get',
      path: '/v1/admin/dashboard',
      body: {},
      audience: null,
      locale: 'en',
      now,
    });
    expect(anonymous.status).toBe(403);
  });
});
