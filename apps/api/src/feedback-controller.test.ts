import { describe, expect, it } from 'bun:test';
import type { FeedbackDesk, FeedbackEntry, OperatorSignIn } from '@x-nurse/application';
import type CustomerGate from './customer-gate';
import FeedbackController from './feedback-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'agent@example.com', roles: ['support'] }
    : null),
} as unknown as OperatorSignIn;
const id = '00000000-0000-4000-8000-000000000001';
type Work = (customer: { accountId: string }) => Promise<unknown>;
const customers = {
  run: async (_request: ApiRequest, work: Work) => work({ accountId: id }),
} as unknown as CustomerGate;
const at = new Date('2026-12-11T10:00:00Z');
const entry: FeedbackEntry = {
  id,
  stars: 4,
  category: 'bug',
  message: 'O lembrete não tocou',
  allowContact: true,
  contactEmail: 'ana@example.com',
  state: 'new',
  sentAt: at,
  updatedAt: at,
  notes: [{
    id, operatorEmail: 'agent@example.com', body: 'nota', createdAt: at,
  }],
};
const call = (
  body: unknown = undefined,
  params: Record<string, string> = { id },
  token = 't',
  query = '',
): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(query),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});

describe('feedback controller (003/FR-015)', () => {
  it('serializes send, list, state and note answers', async () => {
    const desk = {
      send: async () => ({ status: 'ok', id }),
      list: async () => ({ status: 'ok', entries: [entry] }),
      setState: async () => ({ status: 'ok', entry: { ...entry, state: 'resolved' } }),
      addNote: async () => ({ status: 'ok', entry }),
    } as unknown as FeedbackDesk;
    const controller = new FeedbackController(desk, operators, customers);
    expect(await controller.send(call({ message: 'oi' }))).toEqual({ status: 201, body: { id } });
    expect(await controller.send(call({ message: '', stars: 9 })))
      .toMatchObject({ status: 400, body: { fields: ['stars', 'message'] } });
    expect(await controller.list(call(undefined, {}, 't', 'state=new'))).toMatchObject({
      status: 200,
      body: { entries: [{ sentAt: '2026-12-11T10:00:00.000Z', notes: [{ createdAt: '2026-12-11T10:00:00.000Z' }] }] },
    });
    expect((await controller.list(call(undefined, {}, 't', 'state=x'))).status).toBe(400);
    expect((await controller.list(call(undefined, {}, 'nope'))).status).toBe(401);
    expect(await controller.setState(call({ state: 'resolved' })))
      .toMatchObject({ status: 200, body: { state: 'resolved' } });
    expect((await controller.setState(call({ state: 'x' }))).status).toBe(400);
    expect((await controller.setState(call({ state: 'read' }, { id: 'x' }))).status).toBe(404);
    expect((await controller.addNote(call({ body: 'nota' }))).status).toBe(200);
    expect((await controller.addNote(call({ body: ' ' }))).status).toBe(400);
    expect((await controller.addNote(call({ body: 'nota' }, { id: 'x' }))).status).toBe(404);
  });

  it('maps denied, not found and invalid results', async () => {
    const results = [{ status: 'denied' }, { status: 'not_found' }, { status: 'invalid', fields: ['body'] }];
    const desk = {
      list: async () => results.shift(),
      send: async () => ({ status: 'invalid', fields: ['message'] }),
    } as unknown as FeedbackDesk;
    const controller = new FeedbackController(desk, operators, customers);
    expect((await controller.list(call())).status).toBe(403);
    expect((await controller.list(call())).status).toBe(404);
    expect(await controller.list(call())).toMatchObject({ status: 400, body: { fields: ['body'] } });
    expect((await controller.send(call({ message: 'oi' }))).status).toBe(400);
  });
});
