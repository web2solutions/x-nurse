import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('schedule routes (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019)', () => {
  it('scopes protocols and doses to the signed-in customer and maps refusals', async () => {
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
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    const customer = async (email: string) => {
      const credentials = { email, password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      return signed.body.accessToken as string;
    };
    try {
      const ana = await customer('ana@example.com');
      const bia = await customer('bia@example.com');
      const added = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      const daily = {
        itemId, doseMg: 0.25, frequency: 'daily', times: ['08:00'],
      };
      expect((await call('GET', '/v1/app/protocols')).status).toBe(401);
      expect((await call('POST', '/v1/app/protocols', ana, { itemId })).status).toBe(400);
      expect(await call('POST', '/v1/app/protocols', ana, daily))
        .toEqual({ status: 409, body: { code: 'item_not_linkable', fields: [] } });

      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
      const created = await call('POST', '/v1/app/protocols', ana, daily);
      expect(created).toMatchObject({ status: 201, body: { state: 'active', times: ['08:00'] } });
      const protocol = `/v1/app/protocols/${created.body.id as string}`;
      expect((await call('POST', '/v1/app/protocols', ana, daily)).body.code).toBe('cycle_open');

      const today = await call('GET', '/v1/app/today', ana);
      const [dose] = today.body.doses as { id: string }[];
      const doseUrl = `/v1/app/doses/${dose!.id}`;
      expect((await call('POST', `${doseUrl}/confirm`, ana)).body).toMatchObject({ state: 'taken' });
      expect((await call('POST', `${doseUrl}/confirm`, ana)).body.code).toBe('not_pending');
      expect((await call('POST', `${doseUrl}/undo`, ana)).body).toMatchObject({ state: 'pending' });
      expect((await call('POST', `${doseUrl}/undo`, ana)).body.code).toBe('not_decided');
      expect((await call('POST', `${doseUrl}/reject`, ana)).body).toMatchObject({ state: 'rejected' });

      // Another group never sees or changes the protocol or the dose.
      expect((await call('GET', '/v1/app/protocols', bia)).body).toEqual({ protocols: [] });
      expect((await call('GET', '/v1/app/today', bia)).body.doses).toEqual([]);
      expect((await call('POST', `${doseUrl}/undo`, bia)).status).toBe(404);
      expect((await call('POST', `${protocol}/pause`, bia)).status).toBe(404);

      expect((await call('POST', `${protocol}/resume`, ana)).body.code).toBe('state_unchanged');
      expect((await call('POST', `${protocol}/pause`, ana)).body).toMatchObject({ state: 'paused' });
      expect((await call('POST', `${protocol}/resume`, ana)).body).toMatchObject({ state: 'active' });
      expect((await call('POST', `${protocol}/complete`, ana)).body)
        .toMatchObject({ state: 'completed', endedOn: expect.any(String) });
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
