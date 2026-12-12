import { describe, expect, it } from 'bun:test';
import type { LegalDocuments, OperatorSignIn } from '@x-nurse/application';
import LegalController from './legal-controller';
import type CustomerGate from './customer-gate';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'root@example.com', roles: ['super admin'] }
    : null),
} as unknown as OperatorSignIn;
const customers = {
  run: async (request: ApiRequest, work: (customer: { accountId: string }) => unknown) => (
    request.headers.authorization === 'Bearer c'
      ? work({ accountId: 'acc-1' })
      : { status: 401, body: { code: 'unauthorized', fields: [] } }),
} as unknown as CustomerGate;
const document = {
  kind: 'terms',
  version: 2,
  bodyPt: 'texto',
  bodyEn: 'text',
  changeNote: null,
  publishedAt: new Date('2026-12-11T10:00:00Z'),
  publishedByEmail: null,
  acceptances: 0,
};
const call = (params: Record<string, string>, body: unknown = undefined, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});
const text = { bodyPt: 'p'.repeat(25), bodyEn: 'e'.repeat(25) };

describe('legal controller (003/FR-024)', () => {
  it('serializes documents and validates kind, text and acceptance', async () => {
    const legal = {
      history: async () => ({ status: 'ok', documents: [document] }),
      publish: async () => ({ status: 'ok', documents: [document] }),
      current: async () => [document],
      pending: async () => [document],
      accept: async () => ({ status: 'conflict', code: 'version_outdated' }),
    } as unknown as LegalDocuments;
    const controller = new LegalController(legal, operators, customers);
    expect(await controller.history(call({}))).toMatchObject({
      status: 200, body: { documents: [{ publishedAt: '2026-12-11T10:00:00.000Z' }] },
    });
    expect((await controller.history(call({}, undefined, 'bad'))).status).toBe(401);
    expect((await controller.publish(call({ kind: 'cookies' }, text))).status).toBe(404);
    expect(await controller.publish(call({ kind: 'terms' }, { bodyPt: 'curto', bodyEn: 'x' })))
      .toMatchObject({ status: 400, body: { fields: ['bodyPt', 'bodyEn'] } });
    expect((await controller.publish(call({ kind: 'terms' }, { ...text, changeNote: 'nova' }))).status)
      .toBe(201);
    expect((await controller.publish(call({ kind: 'privacy' }, text))).status).toBe(201);
    expect(await controller.current()).toMatchObject({
      status: 200, body: { documents: [{ version: 2 }] },
    });
    expect(await controller.pending(call({}, undefined, 'c'))).toMatchObject({ status: 200 });
    expect((await controller.pending(call({}))).status).toBe(401);
    expect((await controller.accept(call({}, { kind: 'terms' }, 'c'))).status).toBe(400);
    expect(await controller.accept(call({}, { kind: 'terms', version: 1 }, 'c'))).toMatchObject({
      status: 409, body: { code: 'version_outdated' },
    });
  });

  it('answers the pending list after an acceptance', async () => {
    const legal = {
      accept: async () => ({ status: 'ok', pending: [] }),
    } as unknown as LegalDocuments;
    const controller = new LegalController(legal, operators, customers);
    expect(await controller.accept(call({}, { kind: 'terms', version: 2 }, 'c'))).toEqual({
      status: 200, body: { documents: [] },
    });
  });
});
