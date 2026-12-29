import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { harmControlPaths, nutritionPaths, trainingPaths } from '@x-nurse/contracts';
import {
  cacheTagsFor, catalog, forBrowser, SELF_REVALIDATE_SECONDS, type Product,
} from './catalog';

// 005/T-026: every cached public read carries the refresh scope its backoffice write
// revalidates through POST /internal/refresh, so a publish or archive reaches the next page
// load; the self-revalidate bound is FR-019's "at most 60 seconds" for a missed refresh.
describe('cacheTagsFor', () => {
  it('tags catalog reads with the catalog scope a product publish confirms', () => {
    expect(cacheTagsFor('http://api.test/v1/public/catalog/products')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/catalog/products?type=peptide')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/catalog/products/algum-peptideo')).toEqual(['catalog']);
    expect(cacheTagsFor('http://api.test/v1/public/catalog/categories')).toEqual(['catalog']);
  });

  it('AC-008.1 — tags each other kind of content with its own group, and no other read', () => {
    expect(cacheTagsFor('http://api.test/v1/public/stacks')).toEqual(['stacks', 'catalog']);
    expect(cacheTagsFor(`http://api.test${trainingPaths.publicPrograms}`)).toEqual(['training']);
    expect(cacheTagsFor(`http://api.test${nutritionPaths.publicDiets}`)).toEqual(['nutrition']);
    expect(cacheTagsFor(`http://api.test${nutritionPaths.publicFoods}`))
      .toEqual(['nutrition', 'catalog']);
    expect(cacheTagsFor(`http://api.test${harmControlPaths.publicContexts}`))
      .toEqual(['harm', 'catalog']);
  });

  it('tags editorial reads with the kind scope an editorial publish confirms', () => {
    expect(cacheTagsFor('http://api.test/v1/public/editorial/term')).toEqual(['editorial:term']);
    expect(cacheTagsFor('http://api.test/v1/public/editorial/article')).toEqual(['editorial:article']);
    expect(cacheTagsFor('http://api.test/v1/public/editorial/news')).toEqual(['editorial:news']);
  });

  it('tags legal reads with both kind scopes a legal publish confirms', () => {
    expect(cacheTagsFor('http://api.test/v1/public/legal')).toEqual(['legal:terms', 'legal:privacy']);
  });

  it('keeps the self-refresh bound at the 60 seconds FR-019 allows', () => {
    expect(SELF_REVALIDATE_SECONDS).toBe(60);
  });
});

// 005/T-026 (XNU-165): the tagged cache is the production read path; the e2e harness turns it
// off with SITE_PUBLIC_READS_CACHE=off because those suites write beside the publish flow. The
// wiring both sides rely on is proven here: cached reads carry the refresh tags and the
// self-revalidate bound (AC-019.2); uncached reads stay plain no-store with no cache options.
describe('public read cache gate', () => {
  const realFetch = globalThis.fetch;
  const calls: { input: unknown; init?: RequestInit }[] = [];

  beforeEach(() => {
    calls.length = 0;
    delete process.env.SITE_PUBLIC_READS_CACHE;
    globalThis.fetch = ((input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return Promise.resolve(new Response(JSON.stringify({ products: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.SITE_PUBLIC_READS_CACHE;
    delete process.env.API_PROTECTION_BYPASS;
  });

  it('serves public reads through the tagged cache with the 60-second self-revalidate bound', async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'on';
    await catalog.publicProducts();
    expect(calls).toHaveLength(1);
    const init = (calls[0]?.init ?? {}) as RequestInit & {
      next: { tags: string[]; revalidate: number };
    };
    expect(init.cache).toBe('force-cache');
    expect(init.next.tags).toEqual(['catalog']);
    expect(init.next.revalidate).toBe(60);
    expect(SELF_REVALIDATE_SECONDS).toBe(60);
  });

  it('reads no-store without cache options when the e2e harness turns the cache off', async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    await catalog.publicProducts();
    expect(calls).toHaveLength(1);
    const init = calls[0]?.init ?? {};
    expect(init.cache).toBe('no-store');
    expect('next' in init).toBe(false);
  });

  it('does not send a Vercel protection bypass on a public catalog read (decision 0034)', async () => {
    process.env.API_PROTECTION_BYPASS = 'unused-wall-secret';
    await catalog.publicProducts();
    expect(calls).toHaveLength(1);
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.has('x-vercel-protection-bypass')).toBe(false);
  });
});

describe('forBrowser (023/FR-008)', () => {
  it('leaves the field of the private notes on the server, and keeps the rest', () => {
    const product = {
      slug: 'tudca', name: 'TUDCA', profile: { productClass: 'bile acid', sourceNotes: null },
    } as unknown as Product;
    const [shown] = forBrowser([product]);
    expect(JSON.stringify(shown)).toBe(
      '{"slug":"tudca","name":"TUDCA","profile":{"productClass":"bile acid"}}',
    );
    expect(product.profile).toHaveProperty('sourceNotes');
  });
});
