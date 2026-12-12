import { describe, expect, it } from 'bun:test';
import type {
  AffiliateProgram, AttemptLimits, ProgramResult, ProgramView,
} from '@x-nurse/application';
import AffiliateProgramController from './affiliate-program-controller';
import type CustomerGate from './customer-gate';
import type { ApiRequest } from './router';

const at = new Date('2026-12-12T10:00:00Z');
const view: ProgramView = {
  code: 'parceira',
  createdAt: at,
  clicks: 2,
  signUps: 1,
  pendingCents: 2000,
  availableCents: 500,
  paidCents: 0,
  commissions: [{
    id: 'c1', amountCents: 2000, createdAt: at, state: 'pending', rejectionReason: null,
  }],
  payouts: [{
    id: 'p1',
    amountCents: 1500,
    requestedAt: at,
    state: 'requested',
    rejectionReason: null,
    paidAt: null,
  }],
};

type Outcome = ProgramResult<{ affiliate: ProgramView | null }>;

/** A program fake whose queued outcomes answer the calls in order. */
function program(outcomes: Outcome[], seen: unknown[] = []) {
  return {
    view: async () => outcomes.shift() ?? { status: 'ok', affiliate: view },
    activate: async (_account: string, code: string) => {
      seen.push(code);
      return outcomes.shift() ?? { status: 'ok', affiliate: view };
    },
    requestPayout: async (_account: string, amountCents: number) => {
      seen.push(amountCents);
      return outcomes.shift() ?? { status: 'ok', affiliate: view };
    },
    recordClick: async (code: string) => {
      seen.push(code);
    },
  } as unknown as AffiliateProgram;
}

const ownerGate = {
  run: async (_request: ApiRequest, work: (customer: { accountId: string }) => unknown) => work({
    accountId: '00000000-0000-4000-8000-0000000000a1',
  }),
} as unknown as CustomerGate;

const limits = (answer: boolean) => ({ allow: async () => answer }) as unknown as AttemptLimits;

const link = (code: string) => `https://app.test/criar-conta?ref=${code}`;

const call = (body: unknown = undefined, params?: Record<string, string>): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: {},
  body,
  remoteAddress: '127.0.0.1',
  ...(params === undefined ? {} : { params }),
});

describe('affiliate program controller (001/FR-037, 002/FR-020)', () => {
  it('serializes the view with the link and ISO dates, and null before activation', async () => {
    const controller = new AffiliateProgramController(
      program([{ status: 'ok', affiliate: view }, { status: 'ok', affiliate: null }]),
      ownerGate,
      limits(true),
      link,
    );
    expect(await controller.view(call())).toMatchObject({
      status: 200,
      body: {
        affiliate: {
          link: 'https://app.test/criar-conta?ref=parceira',
          createdAt: at.toISOString(),
          commissions: [{ createdAt: at.toISOString() }],
          payouts: [{ requestedAt: at.toISOString(), paidAt: null }],
        },
      },
    });
    expect(await controller.view(call())).toMatchObject({ status: 200, body: { affiliate: null } });
  });

  it('validates the activation body and maps the outcomes', async () => {
    const seen: unknown[] = [];
    const controller = new AffiliateProgramController(
      program([{ status: 'conflict', code: 'code_taken' }, { status: 'invalid', fields: ['code'] }], seen),
      ownerGate,
      limits(true),
      link,
    );
    expect(await controller.activate(call({}))).toMatchObject({
      status: 400, body: { code: 'validation_failed', fields: ['code'] },
    });
    expect(await controller.activate(call({ code: 'parceira' }))).toMatchObject({
      status: 409, body: { code: 'code_taken' },
    });
    expect((await controller.activate(call({ code: 'x' }))).status).toBe(400);
    expect(seen).toEqual(['parceira', 'x']);
  });

  it('validates the payout body and maps not_found and over_balance', async () => {
    const controller = new AffiliateProgramController(
      program([{ status: 'not_found' }, { status: 'conflict', code: 'over_balance' }]),
      ownerGate,
      limits(true),
      link,
    );
    expect(await controller.requestPayout(call({}))).toMatchObject({
      status: 400, body: { code: 'validation_failed', fields: ['amountCents'] },
    });
    expect((await controller.requestPayout(call({ amountCents: 100 }))).status).toBe(404);
    expect(await controller.requestPayout(call({ amountCents: 9999 }))).toMatchObject({
      status: 409, body: { code: 'over_balance' },
    });
    expect(await controller.requestPayout(call({ amountCents: 500 }))).toMatchObject({
      status: 200, body: { affiliate: { availableCents: 500 } },
    });
  });

  it('records a click under the address limit and answers the same either way', async () => {
    const seen: unknown[] = [];
    const open = new AffiliateProgramController(program([], seen), ownerGate, limits(true), link);
    expect(await open.click(call(undefined, { code: 'Parceira' })))
      .toEqual({ status: 204, body: null });
    expect(seen).toEqual(['Parceira']);
    const closed = new AffiliateProgramController(
      program([], seen),
      ownerGate,
      limits(false),
      link,
    );
    const refused = await closed.click(call(undefined, { code: 'parceira' }));
    expect(refused).toMatchObject({ status: 429, body: { code: 'rate_limited' } });
    expect(seen).toEqual(['Parceira']);
    expect(await open.click(call())).toEqual({ status: 204, body: null });
    expect(seen).toEqual(['Parceira', '']);
  });
});
