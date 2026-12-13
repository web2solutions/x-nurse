import { describe, expect, it } from 'bun:test';
import type { JobRunRow } from '@x-nurse/adapters';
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
    const runs: JobRunRow[] = [];
    const site = {
      refresh: {
        overview: async () => ({
          pending: [{
            scope: 'catalog', status: 'pending', attempts: 1, lastError: 'down', updatedAt: at, succeededAt: null,
          }],
          latest: {
            scope: 'catalog', status: 'succeeded', attempts: 2, lastError: null, updatedAt: at, succeededAt: at,
          },
        }),
        sweep: async () => ({ affected: 1, failures: 1 }),
      },
      jobRuns: {
        record: async (row: JobRunRow) => { runs.push(row); },
      },
      jobSecret: 'test-only-job-secret-0123456789abcdef',
      clock: { now: () => at },
      ids: { next: () => '00000000-0000-4000-8000-0000000000bf' },
    };
    // 002/FR-012: the hourly PTAX refresh; the second run fails at the source and records
    // the run as partial, so the Rotinas screen shows the failed hour.
    const rateRuns = [{ affected: 1, failures: 0 }, { affected: 0, failures: 1 }];
    const rates = {
      run: async () => rateRuns.shift() ?? { affected: 0, failures: 0 },
    };
    const controller = new OperationsController(
      desk,
      operators,
      site as unknown as ConstructorParameters<typeof OperationsController>[2],
      rates as unknown as ConstructorParameters<typeof OperationsController>[3],
    );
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

    // 003/FR-029: the status read shows pending scopes and the last success; the sweep runs with
    // the job secret and records a partial run when a retry still fails.
    expect(await controller.siteRefreshStatus(call({}))).toEqual({
      status: 200,
      body: { pending: 1, scopes: ['catalog'], lastSucceededAt: at.toISOString() },
    });
    expect((await controller.siteRefreshStatus(call({}, undefined, 'bad'))).status).toBe(401);
    expect(await controller.sweepSiteRefresh(call({}, undefined, 'test-only-job-secret-0123456789abcdef')))
      .toEqual({
        status: 200, body: { affected: 1, failures: 1 },
      });
    expect(runs).toEqual([{
      id: '00000000-0000-4000-8000-0000000000bf',
      job: 'site-refresh',
      startedAt: at,
      finishedAt: at,
      affected: 1,
      failures: 1,
      status: 'partial',
    }]);
    expect((await controller.sweepSiteRefresh(call({}, undefined, 'bad'))).status).toBe(401);

    // 002/FR-012, AC-012.1: the hourly refresh runs through the job route with the job secret,
    // records the run, and a source failure reads as a partial run, never a silent skip.
    expect(await controller.refreshExchangeRate(call({}, undefined, 'test-only-job-secret-0123456789abcdef')))
      .toEqual({ status: 200, body: { affected: 1, failures: 0 } });
    expect(runs[1]).toEqual({
      id: '00000000-0000-4000-8000-0000000000bf',
      job: 'exchange-rate',
      startedAt: at,
      finishedAt: at,
      affected: 1,
      failures: 0,
      status: 'succeeded',
    });
    expect(await controller.refreshExchangeRate(call({}, undefined, 'test-only-job-secret-0123456789abcdef')))
      .toEqual({ status: 200, body: { affected: 0, failures: 1 } });
    expect(runs[2]).toMatchObject({ job: 'exchange-rate', failures: 1, status: 'partial' });
    expect((await controller.refreshExchangeRate(call({}, undefined, 'bad'))).status).toBe(401);
  });
});
