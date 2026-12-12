import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { ApiClient } from '@x-nurse/contracts';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('inventory routes (XNU-81, 001/FR-007..FR-009, FR-020, FR-046)', () => {
  it('scopes every call to the signed-in customer and maps refusals to status codes', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // A published product, written by the migration owner as test setup.
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const api = new ApiClient(base, fetch);
    const call = (method: string, path: string, token?: string, body?: unknown) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const customer = async (email: string) => {
      const credentials = { email, password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      return (await signed.json() as { accessToken: string }).accessToken;
    };
    try {
      const ana = await customer('ana@example.com');
      const bia = await customer('bia@example.com');
      expect((await call('GET', '/v1/app/inventory')).status).toBe(401);
      expect((await call('GET', '/v1/app/inventory', 'forged')).status).toBe(401);
      expect((await call('POST', '/v1/app/inventory', ana, { productSlug: '' })).status).toBe(400);
      expect(await (await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'nope', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      })).json()).toEqual({ code: 'product_missing', fields: [] });

      const added = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      expect(added.status).toBe(201);
      const { id } = await added.json() as { id: string };
      const item = `/v1/app/inventory/${id}`;

      expect((await call('POST', `${item}/reconstitute`, ana, { volumeMl: -1 })).status).toBe(400);
      expect(await (await call('POST', `${item}/reconstitute`, ana, { volumeMl: 2, day: '2026-12-01' })).json())
        .toMatchObject({ state: 'in_use', concentrationMgPerMl: 5, expiresOn: '2027-01-30' });
      expect((await call('POST', `${item}/open`, ana)).status).toBe(409);
      expect((await call('POST', `${item}/use`, ana, {})).status).toBe(400);
      expect(await (await call('POST', `${item}/use`, ana, { amountMg: 0.5 })).json())
        .toMatchObject({ remainingMg: 9.5 });

      expect((await call('PATCH', item, ana, { batch: 'x'.repeat(81) })).status).toBe(400);
      expect(await api.editItem(ana, id, { nickname: 'Frasco A', batch: 'L1' }))
        .toMatchObject({ nickname: 'Frasco A', batch: 'L1', remainingMg: 9.5 });

      // Another group never sees or changes the item.
      expect((await call('PATCH', item, bia, { batch: 'L2' })).status).toBe(404);
      expect((await call('POST', `${item}/discard`, bia)).status).toBe(404);
      expect(await (await call('GET', '/v1/app/inventory', bia)).json()).toEqual({ items: [] });
      expect((await call('POST', `${item}/finish`, bia)).status).toBe(404);

      expect(await (await call('POST', `${item}/finish`, ana)).json()).toMatchObject({ state: 'empty' });
      expect(await (await call('GET', '/v1/app/inventory', ana)).json()).toEqual({ items: [] });
      expect(await (await call('GET', '/v1/app/inventory/archive', ana)).json())
        .toMatchObject({ items: [{ id, remainingMg: 9.5, finishedAt: expect.any(String) }] });
      await expect(api.discardItem(ana, id)).rejects.toMatchObject({ code: 'already_finished' });
      expect((await call('PATCH', item, ana, { batch: 'L3' })).status).toBe(409);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
