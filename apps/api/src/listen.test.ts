import { AttemptLimit, type AccountResult } from '@x-nurse/application';
import { describe, expect, it } from 'vitest';
import { CustomerHttp } from './customer-http';
import { createApiServer } from './listen';

const accountId = '33333333-3333-4333-8333-333333333333';
const ready: AccountResult = {
  status: 'ready',
  account: {
    accountId,
    email: 'ana@example.com',
    displayName: 'Ana',
    status: 'confirmation_required',
  },
};

const registration = {
  async execute(): Promise<AccountResult> {
    return ready;
  },
};

const signingIn = {
  async execute(): Promise<AccountResult> {
    return { status: 'rejected', code: 'rejected', fields: [] };
  },
};

function listen(server: ReturnType<typeof createApiServer>): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });
}

describe('api server', () => {
  it('serves the household view and a stored customer id, not a canned admin body', async () => {
    const server = createApiServer(new CustomerHttp(
      registration,
      signingIn,
      new AttemptLimit(10),
    ));
    const port = await listen(server);
    try {
      const view = await fetch(`http://127.0.0.1:${port}/v1/app/view`);
      const first = await view.json() as { html: string };
      expect(first.html).toContain('Sign in');

      const acted = await fetch(`http://127.0.0.1:${port}/v1/app/act`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'register',
          fields: { email: 'person@example.com', password: 'correct horse battery', display: 'Ana' },
        }),
      });
      const next = await acted.json() as { html: string };
      expect(next.html).toContain('Confirm your email');

      const options = await fetch(`http://127.0.0.1:${port}/v1/app/view`, { method: 'OPTIONS' });
      expect(options.status).toBe(204);

      const dashboard = await fetch(`http://127.0.0.1:${port}/v1/admin/dashboard`, {
        headers: { 'x-audience': 'admin' },
      });
      expect(dashboard.status).toBe(501);
      const counts = await dashboard.json() as { accounts?: number; code?: string };
      expect(counts.accounts).toBeUndefined();
      expect(counts.code).toBe('not_implemented');

      const registered = await fetch(`http://127.0.0.1:${port}/v1/customer/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'ana@example.com',
          password: 'correct horse battery',
          displayName: 'Ana',
          timeZone: 'America/Sao_Paulo',
        }),
      });
      expect(registered.status).toBe(201);
      const body = await registered.json() as { accountId?: string };
      expect(body.accountId).toBe(accountId);
      expect(body.accountId).not.toBe('account-1');
    } finally {
      await new Promise((resolve) => {
        server.close(() => resolve(undefined));
      });
    }
  });
});
