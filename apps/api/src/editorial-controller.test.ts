import { describe, expect, it } from 'bun:test';
import type { EditorialDesk, EditorialEntry, OperatorSignIn } from '@x-nurse/application';
import EditorialController from './editorial-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'editor@example.com', roles: ['catalog editor'] }
    : null),
} as unknown as OperatorSignIn;
const id = '00000000-0000-4000-8000-000000000001';
const at = new Date('2026-12-11T10:00:00Z');
const entry: EditorialEntry = {
  id,
  kind: 'term',
  slug: 'meia-vida',
  state: 'draft',
  fields: { termPt: 'Meia-vida' },
  origin: 'operator',
  updatedAt: at,
  publishedAt: null,
  withdrawnAt: null,
  version: 0,
  changed: false,
};
const call = (params: Record<string, string>, body: unknown = undefined, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});

describe('editorial controller (003/FR-009, FR-010, FR-025, FR-026)', () => {
  it('validates each kind and serializes entries, history and the public view', async () => {
    const ok = { status: 'ok', entry: { ...entry, publishedAt: at } };
    const desk = {
      list: async () => ({ status: 'ok', entries: [entry] }),
      create: async () => ({ status: 'ok', entry }),
      save: async () => ({ status: 'conflict', code: 'slug_taken' }),
      publish: async () => ({ status: 'incomplete', missing: ['definitionEn'] }),
      withdraw: async () => ok,
      restore: async () => ok,
      history: async () => ({
        status: 'ok',
        publications: [{
          version: 1, slug: 'meia-vida', fields: {}, publishedAt: at, publishedByEmail: null, visibleFrom: at,
        }],
      }),
      visible: async () => [{
        slug: 'meia-vida', version: 1, visibleFrom: at, fields: {},
      }],
    } as unknown as EditorialDesk;
    const controller = new EditorialController(desk, operators);
    const term = { kind: 'term' };
    const target = { kind: 'term', id };
    expect(await controller.list(call(term))).toMatchObject({
      status: 200, body: { entries: [{ updatedAt: '2026-12-11T10:00:00.000Z', publishedAt: null }] },
    });
    expect((await controller.list(call({ kind: 'x' }))).status).toBe(404);
    expect((await controller.list(call(term, undefined, 'nope'))).status).toBe(401);
    const draft = { slug: 'meia-vida', fields: { termPt: 'Meia-vida', definitionEn: undefined } };
    expect((await controller.create(call(term, draft))).status).toBe(201);
    expect((await controller.create(call({ kind: 'x' }, draft))).status).toBe(404);
    expect(await controller.create(call(term, { slug: 'A' })))
      .toMatchObject({ status: 400, body: { fields: ['slug', 'fields'] } });
    expect(await controller.create(call({ kind: 'news' }, { slug: 'a', fields: { destination: 'http://x' } })))
      .toMatchObject({ status: 400, body: { fields: ['destination'] } });
    expect(await controller.save(call(target, draft))).toMatchObject({ status: 409, body: { code: 'slug_taken' } });
    expect((await controller.save(call({ kind: 'term', id: 'x' }, draft))).status).toBe(404);
    expect(await controller.publish(call(target)))
      .toEqual({ status: 422, body: { code: 'translation_missing', fields: ['definitionEn'] } });
    expect((await controller.publish(call({ kind: 'term', id: 'x' }))).status).toBe(404);
    expect(await controller.withdraw(call(target))).toMatchObject({
      status: 200, body: { publishedAt: '2026-12-11T10:00:00.000Z' },
    });
    expect((await controller.restore(call(target, { version: 1 }))).status).toBe(200);
    expect((await controller.restore(call(target, { version: 0 }))).status).toBe(400);
    expect(await controller.history(call(target))).toMatchObject({
      status: 200, body: { publications: [{ publishedAt: '2026-12-11T10:00:00.000Z' }] },
    });
    expect((await controller.history(call({ kind: 'term', id: 'x' }))).status).toBe(404);
    expect(await controller.visible(call(term))).toEqual({
      status: 200,
      body: {
        entries: [{
          slug: 'meia-vida', version: 1, visibleFrom: '2026-12-11T10:00:00.000Z', fields: {},
        }],
      },
    });
    expect((await controller.visible(call({ kind: 'x' }))).status).toBe(404);
  });
});
