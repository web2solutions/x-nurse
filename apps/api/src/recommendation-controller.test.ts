import { describe, expect, it } from 'bun:test';
import type { GuideRecommendations, StoredRecommendation } from '@x-nurse/application';
import RecommendationController from './recommendation-controller';
import type { ApiRequest } from './router';

const id = '00000000-0000-4000-8000-000000000001';
const citationId = '00000000-0000-4000-8000-000000000002';
const row: StoredRecommendation = {
  published: false,
  id,
  textPt: 'O estudo relata menor tempo até o sono.',
  textEn: 'The study reports a shorter time to sleep.',
  populationPt: 'Adultos em um ensaio.',
  populationEn: 'Adults in one trial.',
  evidenceKindPt: 'Ensaio clínico.',
  evidenceKindEn: 'Clinical trial.',
  citationId,
  citation: {
    id: citationId,
    citationClass: 'publication',
    title: 'Sleep trial',
    journal: 'Journal of Sleep',
    year: 2024,
    publicId: '10.0000/sleep',
  },
};

const input = {
  textPt: row.textPt,
  textEn: row.textEn,
  populationPt: row.populationPt,
  populationEn: row.populationEn,
  evidenceKindPt: row.evidenceKindPt,
  evidenceKindEn: row.evidenceKindEn,
  citationId,
};

const operators = {
  session: async (token: string) => {
    if (token === 'editor') {
      return { id: 'op-1', roles: ['catalog editor'] };
    }
    if (token === 'support') {
      return { id: 'op-2', roles: ['support'] };
    }
    if (token === 'finance') {
      return { id: 'op-3', roles: ['affiliate finance'] };
    }
    return null;
  },
};

const call = (
  params: Record<string, string>,
  body: unknown = undefined,
  token?: string,
): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: token ? { authorization: `Bearer ${token}` } : {},
  body,
  params,
});

describe('recommendation controller (005/FR-026)', () => {
  it('lists, saves, and reads public recommendations', async () => {
    const desk = {
      list: async () => [row],
      citations: async () => [{
        id: citationId,
        productId: id,
        citationClass: 'publication',
        title: 'Sleep trial',
        journal: 'Journal of Sleep',
        year: 2024,
        publicId: '10.0000/sleep',
      }],
      save: async () => ({ status: 'ok' as const, value: row }),
      remove: async (_owner: unknown, recommendationId: string) => (
        recommendationId === id ? { status: 'ok' as const } : { status: 'not_found' as const }
      ),
      publicForProduct: async () => [row],
      publicForArticle: async () => [{ ...row, citation: null }],
    } as unknown as GuideRecommendations;
    const controller = new RecommendationController(desk, operators);

    expect((await controller.listProduct(call({ id }))).status).toBe(401);
    expect((await controller.listProduct(call({ id }, undefined, 'finance'))).status).toBe(403);
    expect((await controller.saveProduct(call({ id }, input, 'support'))).status).toBe(403);
    expect(await controller.listProduct(call({ id }, undefined, 'editor'))).toMatchObject({
      status: 200,
      body: { recommendations: [{ id, citation: { title: 'Sleep trial' } }] },
    });
    expect((await controller.listArticle(call({ id }, undefined, 'editor'))).status).toBe(200);
    expect((await controller.saveProduct(call({ id }, {}, 'editor'))).status).toBe(400);
    expect(await controller.saveProduct(call({ id }, input, 'editor'))).toMatchObject({
      status: 201, body: { id },
    });
    expect((await controller.saveArticle(call({ id }, input, 'editor'))).status).toBe(201);
    expect(await controller.publicProduct(call({ id }))).toMatchObject({
      status: 200, body: { recommendations: [{ citation: { publicId: '10.0000/sleep' } }] },
    });
    expect(await controller.publicArticle(call({ slug: 'sono' }))).toMatchObject({
      status: 200, body: { recommendations: [{ citation: null }] },
    });
    const supportRemove = call({ id, recommendation: id }, undefined, 'support');
    expect((await controller.removeProduct(supportRemove)).status).toBe(403);
    expect(await controller.removeProduct(call({ id, recommendation: id }, undefined, 'editor')))
      .toEqual({ status: 204, body: null });
    const missing = call({ id, recommendation: 'missing' }, undefined, 'editor');
    expect((await controller.removeArticle(missing)).status).toBe(404);
  });

  it('maps a missing owner and a refused draft', async () => {
    const desk = {
      save: async (_owner: unknown, draft: { textPt: string }) => (
        draft.textPt === 'missing'
          ? { status: 'not_found' as const }
          : { status: 'refused' as const, reason: 'incomplete' }
      ),
    } as unknown as GuideRecommendations;
    const controller = new RecommendationController(desk, operators);
    expect((await controller.saveProduct(call({ id }, { ...input, textPt: 'missing' }, 'editor'))).status)
      .toBe(404);
    expect((await controller.saveArticle(call({ id }, input, 'editor'))).status).toBe(400);
  });
});
