import { describe, expect, it } from 'bun:test';
import type { AffiliateDesk, OperatorSignIn } from '@x-nurse/application';
import AffiliateController from './affiliate-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'finance@example.com', roles: ['affiliate finance'] }
    : null),
} as unknown as OperatorSignIn;
const id = '00000000-0000-4000-8000-000000000001';
const at = new Date('2026-12-11T10:00:00Z');
const affiliate = {
  id,
  code: 'parceira',
  accountEmail: 'p@example.com',
  createdAt: at,
  clicks: 1,
  signUps: 1,
  pendingCents: 0,
  balanceCents: 0,
  paidCents: 0,
  openPayouts: 0,
  commissions: [{
    id, amountCents: 100, origin: 'sign_up', createdAt: at, state: 'paid', rejectionReason: null, decidedAt: at, decidedByEmail: null, paidAt: at,
  }],
  payouts: [{
    id, amountCents: 100, requestedAt: at, state: 'requested', rejectionReason: null, decidedAt: null, decidedByEmail: null, paidAt: null, externalReference: null,
  }],
};
const call = (params: Record<string, string>, body: unknown = undefined, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});

describe('affiliate controller (003/FR-016, FR-017)', () => {
  it('serializes the list and detail with the link, and validates ids and decisions', async () => {
    const seen: unknown[] = [];
    const desk = {
      list: async () => ({ status: 'ok', affiliates: [affiliate], commissionCents: 2000 }),
      detail: async () => ({ status: 'ok', affiliate }),
      setCommission: async (_o: unknown, cents: number) => {
        seen.push(cents);
        return { status: 'ok', affiliates: [affiliate], commissionCents: cents };
      },
      decideCommission: async (_o: unknown, _a: string, _i: string, decision: unknown) => {
        seen.push(decision);
        return { status: 'ok', affiliate };
      },
      decidePayout: async (_o: unknown, _a: string, _i: string, decision: unknown) => {
        seen.push(decision);
        return { status: 'invalid', fields: ['reason'] };
      },
    } as unknown as AffiliateDesk;
    const controller = new AffiliateController(desk, operators, (code) => `https://app.test/criar-conta?ref=${code}`);
    expect(await controller.list(call({}))).toMatchObject({
      status: 200, body: { affiliates: [{ link: 'https://app.test/criar-conta?ref=parceira', createdAt: at.toISOString() }] },
    });
    expect((await controller.detail(call({ id: 'x' }))).status).toBe(404);
    expect(await controller.detail(call({ id }))).toMatchObject({
      status: 200,
      body: { commissions: [{ paidAt: at.toISOString() }], payouts: [{ paidAt: null }] },
    });
    const target = { id, item: id };
    expect((await controller.commission(call({ id, item: 'x' }, { action: 'approve' }))).status).toBe(404);
    expect((await controller.commission(call(target, { action: 'nope' }))).status).toBe(400);
    expect((await controller.commission(call(target, { action: 'pay', paidAt: '2026-12-10' }))).status).toBe(200);
    expect((await controller.commission(call(target, { action: 'approve' }))).status).toBe(200);
    expect((await controller.payout(call({ id: 'x', item: id }, { action: 'approve' }))).status).toBe(404);
    expect((await controller.payout(call(target, { action: 'pay', paidAt: 'ontem' }))).status).toBe(400);
    expect(await controller.payout(call(target, {
      action: 'pay', paidAt: '2026-12-10', externalReference: 'PIX-1',
    }))).toMatchObject({ status: 400, body: { fields: ['reason'] } });
    expect((await controller.payout(call(target, { action: 'reject', reason: 'motivo' }))).status).toBe(400);
    expect(seen).toEqual([
      { action: 'pay', paidAt: new Date('2026-12-10T12:00:00Z') },
      { action: 'approve' },
      { action: 'pay', paidAt: new Date('2026-12-10T12:00:00Z'), externalReference: 'PIX-1' },
      { action: 'reject', reason: 'motivo' },
    ]);
    // 002/FR-020: the commission per sign-up setting, validated and serialized.
    expect((await controller.setCommission(call({}, { commissionCents: -1 }))).status).toBe(400);
    expect((await controller.setCommission(call({}, { commissionCents: 'vinte' }))).status).toBe(400);
    expect(await controller.setCommission(call({}, { commissionCents: 3000 }))).toMatchObject({
      status: 200, body: { commissionCents: 3000, affiliates: [{ code: 'parceira' }] },
    });
    expect((await controller.setCommission(call({}, { commissionCents: 3000 }, 'bad'))).status).toBe(401);
    expect((await controller.list(call({}, undefined, 'bad'))).status).toBe(401);
  });
});
