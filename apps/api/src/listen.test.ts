import { describe, expect, it } from 'vitest';
import { createApiServer } from './listen';

function listen(server: ReturnType<typeof createApiServer>): Promise<number> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });
}

describe('api server', () => {
  it('serves the household view and the admin contract', async () => {
    const server = createApiServer();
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
      expect(dashboard.status).toBe(200);
      const counts = await dashboard.json() as { accounts: number };
      expect(counts.accounts).toBe(0);
    } finally {
      await new Promise((resolve) => {
        server.close(() => resolve(undefined));
      });
    }
  });
});
