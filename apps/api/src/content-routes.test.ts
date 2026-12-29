import { describe, expect, it } from 'bun:test';
import { ReadCache, type CacheStore } from '@x-nurse/application';
import { contentGroups, contentReadOf, contentReads } from '@x-nurse/contracts';
import type { Sequelize } from 'sequelize';
import Application from './application';
import ContentRoutes from './content-routes';
import { contentWrites, draftWrites, selfConfirmedWrites } from './content-writes';
import type { ApiRequest, ApiResponse, Handler } from './router';

const env = {
  DATABASE_URL: 'postgres://unused',
  API_PORT: '0',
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

const { routes } = new Application(env, { open: () => ({}) as unknown as Sequelize });

/** The areas of the backoffice that write nothing public. A new area must be placed on purpose. */
const privateAreas = [
  'accounts', 'affiliate-commission', 'affiliates', 'attendances', 'audit', 'auth', 'deletions',
  'exchange-rates', 'feedback', 'group-products', 'jobs', 'operators', 'orders', 'reveals',
  'professional-invitations', 'professionals', 'settings', 'site-pages',
];

/** Public reads of one person, one link, or one click. They never enter the cache (NFR-002). */
const uncachedReads = [
  '/v1/public/protocol-links/:token', '/v1/public/calendar/:token', '/v1/public/editorial/:kind',
];

function storeInMemory(): CacheStore & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  const versions = new Map<string, number>();
  let next = 0;
  const renew = async (groups: readonly string[]) => {
    groups.forEach((group) => { next += 1; versions.set(group, next); });
  };
  return {
    entries,
    renew,
    versions: async (groups) => {
      await renew(groups.filter((group) => !versions.has(group)));
      return groups.map((group) => String(versions.get(group)));
    },
    get: async (key) => entries.get(key) ?? null,
    set: async (key, value) => { entries.set(key, value); },
  };
}

function request(target: string, method = 'GET'): ApiRequest {
  const url = new URL(target, 'http://api.test');
  return {
    method, path: url.pathname, query: url.searchParams, headers: {}, body: undefined,
  };
}

const textOf = (answer: ApiResponse) => (
  Buffer.isBuffer(answer.body) ? answer.body.toString() : JSON.stringify(answer.body)
);

describe('the content every route changes (039/AC-007.3, T-002)', () => {
  it('places every write of the backoffice', () => {
    const placed = new Set([
      ...contentWrites.map(({ method, path }) => `${method} ${path}`),
      ...selfConfirmedWrites,
      ...draftWrites,
    ]);
    const unplaced = routes
      .filter(({ method, path }) => method !== 'GET' && path.startsWith('/v1/admin/'))
      .filter(({ path }) => !privateAreas.includes(path.split('/')[3]!))
      .map(({ method, path }) => `${method} ${path}`)
      .filter((route) => !placed.has(route));
    expect(unplaced).toEqual([]);
  });

  it('names only routes that exist', () => {
    const known = new Set(routes.map(({ method, path }) => `${method} ${path}`));
    const named = [
      ...contentWrites.map(({ method, path }) => `${method} ${path}`),
      ...selfConfirmedWrites,
      ...draftWrites,
      ...contentReads.map(({ path }) => (
        `GET ${path.replace(/^(\/v1\/public\/editorial)\/(term|article|news)$/u, '$1/:kind')}`)),
    ];
    expect(named.filter((route) => !known.has(route))).toEqual([]);
  });

  it('gives every group a write that clears it', () => {
    const cleared = new Set<string>(contentWrites.flatMap(({ groups }) => groups));
    const ownScopes = ['editorial:term', 'editorial:article', 'editorial:news', 'legal:terms', 'legal:privacy'];
    expect(contentGroups.filter((group) => !cleared.has(group) && !ownScopes.includes(group)))
      .toEqual([]);
  });

  it('NFR-002 — keeps only public reads, and every public read is placed', () => {
    const reads = contentReads.map(({ path }) => path);
    expect(reads.filter((path) => !path.startsWith('/v1/public/') || path.includes(':token')))
      .toEqual([]);
    const unplaced = routes
      .filter(({ method, path }) => method === 'GET' && path.startsWith('/v1/public/'))
      .map(({ path }) => path)
      .filter((path) => !reads.includes(path) && !uncachedReads.includes(path));
    expect(unplaced).toEqual([]);
  });

  it('finds the read of an address, and none for a private link', () => {
    expect(contentReadOf('/v1/public/dietas')?.groups).toEqual(['nutrition']);
    expect(contentReadOf('/v1/public/editorial/news')?.groups).toEqual(['editorial:news']);
    expect(contentReadOf('/v1/public/editorial/other')).toBeNull();
    expect(contentReadOf('/v1/public/catalog/products/bpc-157')?.groups).toEqual(['catalog']);
    expect(contentReadOf('/v1/public/catalog/products/')).toBeNull();
    expect(contentReadOf('/v1/public/protocol-links/abc')).toBeNull();
  });
});

describe('ContentRoutes (039/FR-006, FR-007)', () => {
  const confirmed: string[] = [];
  const refresh = {
    confirm: async (scope: string) => { confirmed.push(scope); return 'confirmed' as const; },
  };

  function wrapped(path: string, handler: Handler, method = 'GET') {
    const store = storeInMemory();
    const cache = new ReadCache(store, { seconds: 300 });
    const [route] = new ContentRoutes(cache, refresh).wrap([{ method, path, handler }]);
    return { store, handler: route!.handler };
  }

  it('AC-006.1 — answers the second request with the same bytes and without the handler', async () => {
    let runs = 0;
    const { handler } = wrapped('/v1/public/catalog/products', async () => {
      runs += 1;
      return { status: 200, body: { products: ['é "}'] } };
    });
    const answers = [
      await handler(request('/v1/public/catalog/products?type=peptide')),
      await handler(request('/v1/public/catalog/products?type=peptide')),
    ];
    expect(answers.map(textOf)).toEqual(Array(2).fill('{"products":["é \\"}"]}'));
    expect(runs).toBe(1);
  });

  it('039/AC-006.1, AC-007.3 public diets reuse nutrition cache until its group changes', async () => {
    let runs = 0;
    const { handler, store } = wrapped('/v1/public/dietas', async () => {
      runs += 1;
      return { status: 200, body: { diets: [{ name: `Review ${runs}` }] } };
    });
    const first = await handler(request('/v1/public/dietas'));
    expect(await handler(request('/v1/public/dietas'))).toEqual(first);
    expect(runs).toBe(1);
    await store.renew(['nutrition']);
    expect(await handler(request('/v1/public/dietas'))).not.toEqual(first);
    expect(runs).toBe(2);
  });

  it('AC-006.2 — makes one entry whatever unknown parameter comes', async () => {
    const { handler, store } = wrapped('/v1/public/catalog/products', async () => ({
      status: 200, body: {},
    }));
    await handler(request('/v1/public/catalog/products'));
    await handler(request('/v1/public/catalog/products?utm=1'));
    await handler(request('/v1/public/catalog/products?type=nothing'));
    expect(store.entries.size).toBe(1);
  });

  it('keeps no search by text, no error, and no answer with headers', async () => {
    const foods = wrapped('/v1/public/alimentos', async () => ({ status: 200, body: {} }));
    await foods.handler(request('/v1/public/alimentos?q=arroz'));
    expect(foods.store.entries.size).toBe(0);
    const missing = wrapped('/v1/public/stacks/:slug', async () => ({ status: 404, body: { code: 'x' } }));
    expect(await missing.handler(request('/v1/public/stacks/no'))).toEqual({ status: 404, body: { code: 'x' } });
    expect(missing.store.entries.size).toBe(0);
    const cookie = wrapped('/v1/public/legal', async () => ({
      status: 200, body: {}, headers: { 'set-cookie': 'a' },
    }));
    expect((await cookie.handler(request('/v1/public/legal'))).headers).toEqual({ 'set-cookie': 'a' });
    expect(cookie.store.entries.size).toBe(0);
  });

  it('leaves a private link and a host without a cache as they are', async () => {
    const handler: Handler = async () => ({ status: 200, body: {} });
    const token = { method: 'GET', path: '/v1/public/calendar/:token', handler };
    const list = { method: 'GET', path: '/v1/public/stacks', handler };
    const cache = new ReadCache(storeInMemory(), { seconds: 300 });
    expect(new ContentRoutes(cache, refresh).wrap([token])).toEqual([token]);
    expect(new ContentRoutes(null, refresh).wrap([list])).toEqual([list]);
  });

  it('AC-007.3 — fires the event of each group after a success, and none after a refusal', async () => {
    confirmed.length = 0;
    const launch = wrapped('/v1/admin/training/launch', async () => ({ status: 200, body: {} }), 'PUT');
    await launch.handler(request('/v1/admin/training/launch', 'PUT'));
    expect(confirmed).toEqual(['training', 'nutrition']);
    const refused = wrapped('/v1/admin/harm-control', async () => ({ status: 403, body: {} }), 'POST');
    await refused.handler(request('/v1/admin/harm-control', 'POST'));
    expect(confirmed).toEqual(['training', 'nutrition']);
  });
});
