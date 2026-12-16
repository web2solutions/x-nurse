import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { hashPassword, migrateUp, migrationsDirectory } from '@x-nurse/adapters';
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

/**
 * The household catalog routes (XNU-174, 001/FR-006, AC-006.1, 002/AC-019.1; decision 0019
 * item 17): a group creates a compounded product, only that group sees it, the catalog editor
 * reviews it in the backoffice, and a public product reaches the public catalog after publish.
 */
describe('group product routes (XNU-174, 001/FR-006, decision 0019 item 17)', () => {
  it('runs create, review, and publish with every scope enforced', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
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

      // Authentication and validation come first.
      expect((await call('GET', '/v1/app/products')).status).toBe(401);
      expect((await call('GET', '/v1/app/products', 'forged')).status).toBe(401);
      expect((await call('POST', '/v1/app/products', ana, { name: '', components: [] })).status)
        .toBe(400);
      expect((await call('POST', '/v1/app/products', ana, { name: 'Mix', components: [] })).status)
        .toBe(400);

      // The person creates a compounded product with its composition (001/FR-006).
      const created = await api.createCompoundedProduct(ana, {
        name: 'Recovery Mix',
        components: [
          { name: 'BPC-157', quantity: 5, unit: 'mg' },
          { name: 'TB-500', quantity: 2, unit: 'mg' },
        ],
      });
      expect(created.compounded).toBe(true);
      expect(created.visibility).toBe('group');
      expect(created.reviewedBy).toBeNull();
      expect(created.slug).toMatch(/^recovery-mix-f[0-9a-f]{8}$/u);
      expect(created.components).toEqual([
        { name: 'BPC-157', quantity: 5, unit: 'mg' },
        { name: 'TB-500', quantity: 2, unit: 'mg' },
      ]);

      // It joins the household catalog of its group only (AC-006.1, 002/AC-019.1).
      expect((await api.appProducts(ana)).map((product) => product.id)).toContain(created.id);
      expect((await api.appProducts(bia)).map((product) => product.id))
        .not.toContain(created.id);
      expect((await api.publicProducts()).map((product) => product.id)).not.toContain(created.id);

      // The backoffice review queue needs an operator with the catalog role.
      const hash = await hashPassword('operator long password');
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES ('00000000-0000-4000-8000-0000000000e1', 'editor@example.com', :hash,
           ARRAY['catalog editor']),
                ('00000000-0000-4000-8000-0000000000f2', 'agent@example.com', :hash,
           ARRAY['affiliate finance'])`,
        { replacements: { hash } },
      );
      const signIn = async (email: string) => {
        const signed = await call('POST', '/v1/admin/auth/sign-in', undefined, {
          email, password: 'operator long password',
        });
        return (await signed.json() as { token?: string }).token ?? '';
      };
      const editor = await signIn('editor@example.com');
      const support = await signIn('agent@example.com');
      expect((await call('GET', '/v1/admin/catalog/group-products')).status).toBe(401);
      expect((await call('GET', '/v1/admin/catalog/group-products', support)).status).toBe(403);

      const queue = await api.adminGroupProducts(editor);
      expect(queue.map((product) => product.id)).toEqual([created.id]);
      expect((await call(
        'POST',
        `/v1/admin/catalog/products/${created.id}/review`,
        editor,
        { visibility: 'everywhere' },
      )).status).toBe(400);

      // The decision records who and when; a public product still waits for a publish.
      const reviewed = await api.reviewGroupProduct(editor, created.id, 'public');
      expect(reviewed.visibility).toBe('public');
      expect(reviewed.reviewedBy).toBe('00000000-0000-4000-8000-0000000000e1');
      expect(reviewed.reviewedAt).not.toBeNull();
      expect(await api.adminGroupProducts(editor)).toEqual([]);
      expect((await api.publicProducts()).map((product) => product.id)).not.toContain(created.id);

      // After the texts and the publish, the public catalog shows it (0019 item 17).
      await api.adminUpdateProduct(editor, created.id, {
        slug: created.slug,
        name: created.name,
        type: created.type,
        categoryId: created.categoryId ?? '',
        facts: created.facts,
        texts: { summary: { pt: 'Mistura da casa.', en: 'Household mix.' } },
      });
      const published = await api.adminPublish(editor, created.id);
      expect(published.lifecycle).toBe('published');
      expect((await api.publicProducts()).map((product) => product.slug))
        .toContain(created.slug);
      expect((await api.appProducts(bia)).map((product) => product.id)).toContain(created.id);
    } finally {
      server.close();
      await database.close();
    }
  }, 60_000);
});
