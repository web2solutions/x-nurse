import { describe, expect, it } from 'bun:test';
import ApiClient from './api-client';
import ApiFailure from './api-failure';
import { catalogPath } from './catalog';

const category = {
  id: 'c1', slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: null,
};
const input = {
  slug: 'bpc-157',
  name: 'BPC-157',
  type: 'peptide' as const,
  categoryId: 'c1',
  facts: {
    evidenceGrade: 'B' as const,
    safetyGrade: null,
    regulatoryStatus: null,
    halfLife: '4 horas',
    vialSize: null,
    commonDose: null,
    primaryRoute: null,
    storageTemperature: null,
    needsRefrigeration: false,
    sealedShelfDays: 365,
    reconstitutedShelfDays: 60,
  },
  texts: { summary: { pt: 'Resumo', en: 'Summary' } },
};
const product = {
  ...input, id: 'p1', lifecycle: 'draft', updatedAt: '2026-12-07T10:00:00.000Z', publishedAt: null,
};

type Call = { url: string; method: string; auth: string | null; body: unknown };

/** A client whose fetch records each call and answers from the queue. */
function client(answers: [number, unknown][]) {
  const calls: Call[] = [];
  const api = new ApiClient('http://api.test', async (url, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      auth: headers.get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    const [status, body] = answers.shift()!;
    return new Response(JSON.stringify(body), { status });
  });
  return { api, calls };
}

describe('api client catalog calls (XNU-80)', () => {
  it('sends the operator token to every admin catalog route', async () => {
    const { api, calls } = client([
      [200, { categories: [category] }],
      [201, category],
      [200, { products: [product] }],
      [200, { products: [] }],
      [200, product],
      [201, product],
      [200, product],
      [200, {
        ...product, lifecycle: 'published', publishedAt: product.updatedAt, siteRefresh: 'confirmed',
      }],
      [200, { ...product, lifecycle: 'archived', siteRefresh: 'confirmed' }],
    ]);
    await expect(api.adminCategories('t')).resolves.toEqual([category]);
    await expect(api.adminCreateCategory('t', {
      slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: null,
    })).resolves.toEqual(category);
    await expect(api.adminProducts('t')).resolves.toHaveLength(1);
    await expect(api.adminProducts('t', { type: 'peptide', lifecycle: 'draft' })).resolves.toEqual([]);
    await expect(api.adminProduct('t', 'p1')).resolves.toMatchObject({ id: 'p1' });
    await expect(api.adminCreateProduct('t', input)).resolves.toMatchObject({ slug: 'bpc-157' });
    await expect(api.adminUpdateProduct('t', 'p1', input)).resolves.toMatchObject({ id: 'p1' });
    await expect(api.adminPublish('t', 'p1')).resolves.toMatchObject({ lifecycle: 'published' });
    await expect(api.adminArchive('t', 'p1')).resolves.toMatchObject({ lifecycle: 'archived' });

    expect(calls.map(({ url, method }) => `${method} ${url.replace('http://api.test', '')}`)).toEqual([
      'GET /v1/admin/catalog/categories',
      'POST /v1/admin/catalog/categories',
      'GET /v1/admin/catalog/products',
      'GET /v1/admin/catalog/products?type=peptide&lifecycle=draft',
      'GET /v1/admin/catalog/products/p1',
      'POST /v1/admin/catalog/products',
      'PUT /v1/admin/catalog/products/p1',
      'POST /v1/admin/catalog/products/p1/publish',
      'POST /v1/admin/catalog/products/p1/archive',
    ]);
    expect(calls.every((call) => call.auth === 'Bearer t')).toBe(true);
    expect(calls[6]!.body).toEqual(input);
  });

  it('reads the public catalog without a token, and maps an unknown slug to null', async () => {
    const published = { ...product, lifecycle: 'published', publishedAt: product.updatedAt };
    const { api, calls } = client([
      [200, { products: [published] }],
      [200, { products: [] }],
      [200, published],
      [404, { code: 'not_found' }],
      [500, { code: 'unexpected' }],
      [200, { categories: [category] }],
    ]);
    await expect(api.publicProducts()).resolves.toHaveLength(1);
    await expect(api.publicProducts('supplement')).resolves.toEqual([]);
    await expect(api.publicProduct('bpc-157')).resolves.toMatchObject({ slug: 'bpc-157' });
    await expect(api.publicProduct('nope')).resolves.toBeNull();
    await expect(api.publicProduct('broken')).rejects.toBeInstanceOf(ApiFailure);
    await expect(api.publicCategories()).resolves.toEqual([category]);
    expect(calls.map((call) => call.url.replace('http://api.test', ''))).toEqual([
      '/v1/public/catalog/products',
      '/v1/public/catalog/products?type=supplement',
      '/v1/public/catalog/products/bpc-157',
      '/v1/public/catalog/products/nope',
      '/v1/public/catalog/products/broken',
      '/v1/public/catalog/categories',
    ]);
    expect(calls.every((call) => call.auth === null)).toBe(true);
  });

  it('encodes path parameters and leaves unknown ones empty', () => {
    expect(catalogPath('/a/:id/b', { id: 'x/y' })).toBe('/a/x%2Fy/b');
    expect(catalogPath('/a/:id', {})).toBe('/a/');
  });

  it('reads public stacks and maps an unknown slug to null', async () => {
    const summary = {
      slug: 'recomp',
      name: 'Recomp',
      categories: ['muscle-gain'],
      risk: 'Moderate',
      summary: 'Short.',
      weekFrom: 1,
      weekTo: 8,
      span: 'week' as const,
      compounds: 1,
      memberSlugs: ['ostarine'],
      controlStack: false,
    };
    const detail = {
      ...summary,
      phases: [{
        label: 'Semanas 1–8', weekFrom: 1, weekTo: 8, span: 'week',
      }],
      members: [{
        slug: 'ostarine',
        name: 'Ostarine',
        weekFrom: 1,
        weekTo: 8,
        span: 'week' as const,
        doseMin: 20,
        doseMax: 25,
        unit: 'mg',
        frequency: 'Once daily (AM)',
        note: null,
        productType: 'SARM',
      }],
    };
    const { api, calls } = client([
      [200, { stacks: [summary] }],
      [200, detail],
      [404, { code: 'not_found' }],
    ]);
    await expect(api.publicStacks()).resolves.toEqual([summary]);
    await expect(api.publicStack('recomp')).resolves.toMatchObject({
      members: [{ doseMin: 20, doseMax: 25 }],
    });
    await expect(api.publicStack('missing')).resolves.toBeNull();
    expect(calls.map((call) => call.url.replace('http://api.test', ''))).toEqual([
      '/v1/public/stacks',
      '/v1/public/stacks/recomp',
      '/v1/public/stacks/missing',
    ]);
  });

  it('marks a control stack and reads stored harm-control contexts', async () => {
    const context = {
      id: '11111111-1111-4111-8111-111111111111',
      productSlug: 'testosterona',
      collateral: 'Acne',
      cycle: null,
      complaint: null,
      sex: null,
      mitigation: null,
    };
    const { api, calls } = client([
      [200, { contexts: [context] }],
      [200, { controlStack: true }],
      [200, { contexts: [context] }],
      [201, context],
    ]);
    await expect(api.publicHarmControl()).resolves.toEqual([context]);
    await expect(api.adminMarkStackControl('t', 'recomp', true))
      .resolves.toEqual({ controlStack: true });
    await expect(api.adminHarmControl('t')).resolves.toEqual([context]);
    await expect(api.adminAddHarmControl('t', {
      productSlug: 'testosterona',
      collateral: 'Acne',
      cycle: null,
      complaint: null,
      sex: null,
      mitigation: null,
    })).resolves.toEqual(context);
    expect(calls.map((call) => call.url.replace('http://api.test', ''))).toEqual([
      '/v1/public/harm-control',
      '/v1/admin/stacks/recomp/control',
      '/v1/admin/harm-control',
      '/v1/admin/harm-control',
    ]);
  });
});

it('002/FR-023 public views only treat a missing resource as absent', async () => {
  const unavailable = { code: 'unavailable', fields: [] };
  const { api } = client([[503, unavailable], [503, unavailable], [404, { code: 'not_found', fields: [] }]]);
  await expect(api.publicStack('temporarily-unavailable')).rejects.toMatchObject({ status: 503, code: 'unavailable' });
  await expect(api.publicProtocolLink('unavailable')).rejects.toMatchObject({ status: 503, code: 'unavailable' });
  expect(await api.publicProtocolLink('missing')).toBeNull();
});
