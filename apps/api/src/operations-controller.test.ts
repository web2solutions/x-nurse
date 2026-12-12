import { describe, expect, it } from 'bun:test';
import type { OperationsDesk, OperatorSignIn } from '@x-nurse/application';
import OperationsController from './operations-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'root@example.com', roles: ['super admin'] }
    : null),
} as unknown as OperatorSignIn;
const at = new Date('2026-12-11T10:00:00Z');
const run = {
  id: 'r1',
  job: 'training-drafts',
  status: 'running' as const,
  startedAt: at,
  finishedAt: null,
  affected: 0,
  failures: 0,
  error: null,
  triggeredByEmail: null,
};
const rate = {
  effectiveHour: at, source: 'manual' as const, rate: 5.2, reason: 'Fonte fora do ar', recordedAt: at,
};
const call = (params: Record<string, string>, body: unknown = undefined, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});

describe('operations controller (003/FR-019, FR-020)', () => {
  it('serializes jobs and rates, and validates the job name and the manual rate', async () => {
    const seen: unknown[] = [];
    const desk = {
      jobs: async () => ({ status: 'ok', jobs: [{ job: 'training-drafts', last: null, recent: [run] }] }),
      rerun: async (_operator: unknown, name: string) => {
        seen.push(name);
        return {
          status: 'ok',
          jobs: [{ job: name, last: { ...run, finishedAt: at }, recent: [] }],
          run: { ...run, finishedAt: at },
        };
      },
      rates: async () => ({ status: 'ok', current: null, history: [rate] }),
      setManualRate: async (_operator: unknown, input: unknown) => {
        seen.push(input);
        return { status: 'ok', current: rate, history: [rate] };
      },
    } as unknown as OperationsDesk;
    const controller = new OperationsController(desk, operators);
    expect(await controller.jobs(call({}))).toEqual({
      status: 200,
      body: {
        jobs: [{
          job: 'training-drafts',
          last: null,
          recent: [{ ...run, startedAt: at.toISOString(), finishedAt: null }],
        }],
      },
    });
    expect((await controller.rerun(call({ job: 'Bad Name' }))).status).toBe(404);
    expect(await controller.rerun(call({ job: 'training-drafts' }))).toMatchObject({
      status: 200,
      body: {
        run: { finishedAt: at.toISOString() },
        jobs: [{ last: { finishedAt: at.toISOString() } }],
      },
    });
    expect(await controller.rates(call({}))).toMatchObject({
      status: 200, body: { current: null, history: [{ effectiveHour: at.toISOString() }] },
    });
    expect((await controller.setManualRate(call({}, { rate: 0, reason: 'Fonte fora do ar' }))).status)
      .toBe(400);
    expect((await controller.setManualRate(call({}, { rate: 5.2, reason: 'curto' }))).status).toBe(400);
    expect(await controller.setManualRate(call({}, { rate: 5.2, reason: 'Fonte fora do ar' })))
      .toMatchObject({ status: 200, body: { current: { recordedAt: at.toISOString() } } });
    expect(seen).toEqual(['training-drafts', { rate: 5.2, reason: 'Fonte fora do ar' }]);
    expect((await controller.jobs(call({}, undefined, 'bad'))).status).toBe(401);
  });
});
