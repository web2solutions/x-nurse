import { describe, expect, it } from 'bun:test';
import type { ComparisonPairs, OperatorSignIn } from '@x-nurse/application';
import PairsController from './pairs-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'editor@example.com', roles: ['catalog editor'] }
    : null),
} as unknown as OperatorSignIn;
const id = '00000000-0000-4000-8000-000000000001';
const product = { id, slug: 'bpc-157', name: 'BPC-157' };
const pair = {
  id, categoryId: id, first: product, second: product, createdAt: new Date('2026-12-11T10:00:00Z'),
};
const call = (params: Record<string, string>, body: unknown = undefined, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});

describe('pairs controller (003/FR-028)', () => {
  it('validates ids and input, maps outcomes, and serializes pairs', async () => {
    const pairs = {
      list: async () => ({ status: 'ok', pairs: [pair] }),
      add: async () => ({ status: 'conflict', code: 'pair_limit' }),
      remove: async () => ({ status: 'not_found' }),
      visible: async () => [pair],
    } as unknown as ComparisonPairs;
    const controller = new PairsController(pairs, operators);
    expect(await controller.list(call({ category: id }))).toMatchObject({
      status: 200, body: { pairs: [{ createdAt: '2026-12-11T10:00:00.000Z' }] },
    });
    expect((await controller.list(call({ category: 'x' }))).status).toBe(404);
    expect((await controller.list(call({ category: id }, undefined, 'bad'))).status).toBe(401);
    expect((await controller.add(call({ category: 'x' }, { products: [id, id] }))).status).toBe(404);
    expect((await controller.add(call({ category: id }, { products: [id] }))).status).toBe(400);
    expect(await controller.add(call({ category: id }, { products: [id, id] }))).toMatchObject({
      status: 409, body: { code: 'pair_limit' },
    });
    expect((await controller.remove(call({ category: id, id: 'x' }))).status).toBe(404);
    expect((await controller.remove(call({ category: id, id }))).status).toBe(404);
    expect(await controller.visible(call({ slug: 'peptideos' }))).toMatchObject({
      status: 200, body: { pairs: [{ id }] },
    });
    expect(await controller.visible(call({}))).toMatchObject({ status: 200 });
  });

  it('answers 201 with the pairs after an add, and 200 after a remove', async () => {
    const ok = async () => ({ status: 'ok', pairs: [pair] });
    const pairs = {
      list: ok, add: ok, remove: ok, visible: async () => [],
    } as unknown as ComparisonPairs;
    const controller = new PairsController(pairs, operators);
    expect((await controller.add(call({ category: id }, { products: [id, id] }))).status).toBe(201);
    expect((await controller.remove(call({ category: id, id }))).status).toBe(200);
  });
});
