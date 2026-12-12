import { describe, expect, it } from 'bun:test';
import type { ContentCategories, ContentCategory, OperatorSignIn } from '@x-nurse/application';
import ContentController from './content-controller';
import { answer } from './operator-call';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'editor@example.com', roles: ['catalog editor'] }
    : null),
} as unknown as OperatorSignIn;
const id = '00000000-0000-4000-8000-000000000001';
const category: ContentCategory = {
  id, kind: 'product', slug: 'hormonios', nameEn: 'Hormones', namePt: 'Hormônios', color: '#4265f9', usage: 0,
};
const call = (params: Record<string, string>, body: unknown = undefined, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}`, 'user-agent': 'vitest' },
  body,
  params,
});
const input = { slug: 'hormonios', nameEn: 'Hormones', namePt: 'Hormônios' };

describe('content controller (003/FR-027)', () => {
  it('parses kind, id and input before the use case', async () => {
    const categories = {
      list: async () => ({ status: 'ok', categories: [category] }),
      create: async () => ({ status: 'ok', category }),
      update: async () => ({ status: 'conflict', code: 'slug_taken' }),
      remove: async () => ({ status: 'conflict', code: 'category_in_use' }),
    } as unknown as ContentCategories;
    const controller = new ContentController(categories, operators);
    expect(await controller.categories(call({ kind: 'product' }))).toEqual({ status: 200, body: { categories: [category] } });
    expect((await controller.categories(call({ kind: 'x' }))).status).toBe(404);
    expect((await controller.categories(call({ kind: 'guide' }, undefined, 'nope'))).status).toBe(401);
    expect(await controller.createCategory(call({ kind: 'product' }, input))).toEqual({ status: 201, body: category });
    expect((await controller.createCategory(call({ kind: 'x' }, input))).status).toBe(404);
    expect(await controller.createCategory(call({ kind: 'guide' }, { slug: 'A B' })))
      .toMatchObject({ status: 400, body: { fields: ['slug', 'nameEn', 'namePt'] } });
    expect(await controller.updateCategory(call({ kind: 'product', id }, input)))
      .toMatchObject({ status: 409, body: { code: 'slug_taken' } });
    expect((await controller.updateCategory(call({ kind: 'product', id: 'x' }, input))).status).toBe(404);
    expect((await controller.updateCategory(call({ kind: 'product', id }, {}))).status).toBe(400);
    expect(await controller.deleteCategory(call({ kind: 'product', id })))
      .toMatchObject({ status: 409, body: { code: 'category_in_use' } });
    expect((await controller.deleteCategory(call({ kind: 'guide', id: 'x' }))).status).toBe(404);
  });

  it('maps every use-case outcome', () => {
    expect(answer({ status: 'ok' }, () => null, 204)).toEqual({ status: 204, body: null });
    expect(answer({ status: 'denied' }, () => null).status).toBe(403);
    expect(answer({ status: 'not_found' }, () => null).status).toBe(404);
    expect(answer({ status: 'invalid', fields: ['a'] }, () => null))
      .toEqual({ status: 400, body: { code: 'validation_failed', fields: ['a'] } });
    expect(answer({ status: 'incomplete', missing: ['body.en'] }, () => null))
      .toEqual({ status: 422, body: { code: 'translation_missing', fields: ['body.en'] } });
  });
});
