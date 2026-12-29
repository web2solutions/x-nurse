import { describe, expect, it } from 'bun:test';
import {
  BackendError, type LogError, type LogLine, type LogTrace, type LogWords,
} from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import RequestTrace from './request-trace';

function world() {
  const lines: LogLine[] = [];
  const trace = new RequestTrace({ version: 'abc', write: (line) => { lines.push(JSON.parse(line) as LogLine); } });
  const run = (work: () => Promise<unknown>, route = 'GET /v1/a') => trace.run(
    { method: 'GET', route, correlation: 'caller-01' },
    async () => { await work(); return new Response('ok'); },
  );
  return { lines, trace, run };
}

describe('RequestTrace (038/FR-010 to FR-013)', () => {
  it('says nothing of a check or a job that went well, and keeps others (AC-012.3)', async () => {
    const { lines, trace, run } = world();
    const nothing = async (): Promise<unknown> => null;
    const ask = (route: string, status: number, work = nothing) => trace.run(
      { method: route.split(' ')[0]!, route, correlation: 'caller-01' },
      async () => { await work(); return new Response(null, { status }); },
    );
    const quiet = [await ask('GET /v1/health', 200), await ask('POST /v1/jobs/site-refresh', 204)];
    expect(lines).toEqual([]);
    // The answer still has its code (FR-010).
    quiet.forEach(({ headers }) => expect(headers.get('x-request-code')).toHaveLength(32));
    await ask('GET /v1/health', 503);
    await ask('POST /v1/jobs/exchange-rate', 200, () => trace.step('call', 'rates', async () => { throw new Error('x'); }).catch(() => {}));
    await ask('POST /v1/jobs/training-drafts', 200, () => Bun.sleep(1050));
    await expect(ask('POST /v1/jobs/device-alerts', 200, async () => { throw new Error('x'); })).rejects.toThrow('x');
    await run(async () => {}, 'GET /v1/health/other');
    await run(async () => {}, 'POST /v1/jobs/:name/more');
    expect(lines.map(({ route }) => route)).toEqual([
      'GET /v1/health', 'POST /v1/jobs/exchange-rate', 'POST /v1/jobs/training-drafts',
      'POST /v1/jobs/device-alerts', 'GET /v1/health/other', 'POST /v1/jobs/:name/more',
    ]);
  });

  it('writes the steps in order, with the one that failed (AC-012.1, AC-012.2)', async () => {
    const { lines, trace, run } = world();
    const database = trace.database({
      query: async (sql: string | object) => {
        if (JSON.stringify(sql).includes('broken')) { throw Object.assign(new Error('x'), { original: { code: '42P01' } }); }
        return [];
      },
    } as unknown as Sequelize);
    const call = trace.fetch<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response('x'));
    const mailer = trace.service('mail', new (class {
      readonly #sent: string[] = [];

      readonly from = 'a';

      async sendAlert(to: string) { this.#sent.push(to); return this.#sent.length; }
    })());
    const answer = await run(async () => {
      await database.query("SELECT * FROM foods WHERE name = 'Ana' AND id = 7");
      await database.query({ query: 'SELECT $1', values: [] } as never);
      await call('https://rates.example.test/day?user=ana', { method: 'POST' });
      expect(await mailer.sendAlert('ana@example.test')).toBe(1);
      expect(mailer.from).toBe('a');
      await database.query('SELECT broken').catch(() => {});
    });
    const [line] = lines as LogTrace[];
    expect(answer.headers.get('x-request-code')).toBe(line!.request);
    expect(line).toMatchObject({
      v: 1, kind: 'trace', correlation: 'caller-01', route: 'GET /v1/a', version: 'abc', status: 200, more: 0,
    });
    expect(line!.steps.map(({ what, name, code }) => [what, name, code])).toEqual([
      ['query', 'SELECT * FROM foods WHERE name = $ AND id = $', null],
      ['query', 'SELECT $1', null],
      ['call', 'POST rates.example.test', null],
      ['mail', 'sendAlert', null],
      ['query', 'SELECT broken', '42P01'],
    ]);
    line!.steps.forEach(({ startMs, ms }) => {
      expect(startMs + ms).toBeLessThanOrEqual(line!.ms + 1);
    });
    expect(JSON.stringify(line)).not.toMatch(/ana|Ana/u);
  });

  it('never mixes two hundred requests at the same time (AC-011.1)', async () => {
    const { lines, trace, run } = world();
    await Promise.all(Array.from({ length: 200 }, (_, index) => run(async () => {
      await Bun.sleep(Math.random() * 5);
      await Promise.all([0, 1, 2].map((step) => trace.step('query', `${index}-${step}`, () => Bun.sleep(1))));
      trace.log(String(index));
    }, `GET /${index}`)));
    const traces = lines.filter((line): line is LogTrace => line.kind === 'trace');
    expect(new Set(traces.map(({ request }) => request)).size).toBe(200);
    traces.forEach(({ route, request, steps }) => {
      const index = route!.slice(5);
      expect(steps.map(({ name }) => name)).toEqual([0, 1, 2].map((step) => `${index}-${step}`));
      const words = lines.find((line): line is LogWords => line.kind === 'log' && line.request === request);
      expect(words!.text).toBe(index);
    });
    expect(trace.code).toBeNull();
  });

  it('keeps the first two hundred steps, and counts the others', async () => {
    const { lines, trace, run } = world();
    await run(async () => {
      for (let index = 0; index < 230; index += 1) {
        // eslint-disable-next-line no-await-in-loop
        await trace.step('case', 'x', async () => {});
      }
    });
    expect(lines[0]).toMatchObject({ more: 30 });
    expect((lines[0] as LogTrace).steps).toHaveLength(200);
  });

  it('keeps an error with its request, and one storm is not written whole', async () => {
    const { lines, trace, run } = world();
    const error = new BackendError('dependency', 'store.away', 'No answer', { cause: new Error('0.5 mg') });
    await run(async () => { trace.fail(error); });
    expect(lines[0]).toMatchObject({
      kind: 'error', name: 'BackendError', code: 'store.away', status: 503, route: 'GET /v1/a', origin: 'request', causes: [{ name: 'Error', message: '[hidden]' }],
    } satisfies Partial<Record<keyof LogError, unknown>>);
    expect((lines[0] as LogError).request).toBe((lines[1] as LogTrace).request);
    Array.from({ length: 200 }).forEach(() => trace.fail(error, 'work'));
    expect(lines.filter(({ kind }) => kind === 'error').length).toBeLessThanOrEqual(51);
  });

  it('keeps once the failure of a service that who asked goes on without (FR-009)', async () => {
    const { lines, trace, run } = world();
    const call = trace.fetch<(url: string, init: RequestInit) => Promise<Response>>(async () => { throw new Error('ana@example.test'); });
    const reader = trace.service('call', { read: async () => { await call('https://reader.example.test/x', {}); } });
    await run(async () => { await reader.read().catch(() => {}); });
    // The site is inside this server: its queue repeats the call, and the panel watches it.
    await run(async () => { await call('http://127.0.0.1:3100/internal/refresh', {}).catch(() => {}); });
    const kept = lines.filter((line): line is LogError => line.kind === 'error');
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ origin: 'request', route: 'GET /v1/a', message: '[hidden]' });
    // The same error, when it ends the request, is not kept twice.
    await run(async () => { try { await reader.read(); } catch (error) { trace.fail(error); } });
    expect(lines.filter(({ kind }) => kind === 'error')).toHaveLength(2);
    await expect(call('https://reader.example.test/x', {})).rejects.toThrow();
    expect(lines.at(-1)).toMatchObject({ kind: 'error', origin: 'work', request: null });
  });

  it('gives a code to the start, and counts what a storm did not write (AC-004.1, AC-010.1)', async () => {
    const { lines, trace } = world();
    await trace.start(async () => { trace.log('ready'); });
    expect(lines[0]).toMatchObject({ kind: 'log', route: 'start' });
    expect(lines[0]!.request).toHaveLength(32);
    Array.from({ length: 80 }).forEach(() => trace.fail(new BackendError('internal', 'a.b', 'x')));
    expect(lines).toHaveLength(51);
    trace.flush();
    trace.flush();
    expect(lines).toHaveLength(52);
    expect((lines.at(-1) as LogError).meta).toEqual({ hidden: 29 });
  });

  it('answers the same when the log cannot be written, and passes on a failure (FR-005)', async () => {
    const trace = new RequestTrace({ version: 'a', write: () => { throw new Error('disk full'); } });
    const asked = { method: 'GET', route: 'GET /', correlation: 'a' };
    expect((await trace.run(asked, async () => new Response('ok'))).status).toBe(200);
    await expect(trace.run(asked, () => Promise.reject(new Error('cut')))).rejects.toThrow('cut');
    expect(await trace.step('case', 'outside', async () => 5)).toBe(5);
  });

  it('keeps the failure of a route, a job, and a work without a request, with its origin (AC-003.1)', async () => {
    const { lines, trace, run } = world();
    const away = () => new BackendError('dependency', 'database.away', 'No answer');
    // The database is down: the log needs none (AC-005.1).
    await run(async () => trace.fail(away()));
    await run(async () => trace.fail(away()), 'POST /v1/jobs/site-refresh');
    trace.fail(away(), 'work');
    const errors = lines.filter((line): line is LogError => line.kind === 'error');
    expect(errors.map(({ route, origin }) => [route, origin])).toEqual([
      ['GET /v1/a', 'request'], ['POST /v1/jobs/site-refresh', 'request'], [null, 'work'],
    ]);
    expect(errors.map(({ request }) => request === null)).toEqual([false, false, true]);
  });

  it('keeps an error in less than five milliseconds, at two hundred each second (NFR-001)', async () => {
    const { lines, trace, run } = world();
    const spent: number[] = [];
    await Array.from({ length: 200 }).reduce<Promise<unknown>>((former, _, index) => former
      .then(() => run(async () => {
        const began = performance.now();
        trace.fail(new BackendError('dependency', `store.away${index % 40}`, 'No answer'));
        spent.push(performance.now() - began);
      })), Promise.resolve());
    expect(spent.sort((a, b) => a - b)[Math.floor(spent.length * 0.95)]!).toBeLessThan(5);
    expect(lines.filter(({ kind }) => kind === 'error')).toHaveLength(200);
  });

  it('takes every value out of a statement (NFR-002)', () => {
    expect(RequestTrace.shapeOf("INSERT INTO a VALUES ('it''s', 1.5, $1),\n ('x', -2, NULL)"))
      .toBe('INSERT INTO a VALUES ($, $, $1), ($, $, NULL)');
    expect(RequestTrace.shapeOf('SELECT id FROM a WHERE id IN (1, 2, 3) AND b = $$secret$$')).toBe('SELECT id FROM a WHERE id IN ($) AND b =');
    expect(RequestTrace.shapeOf(`SELECT '${'x'.repeat(5000)}`)).toBe('SELECT $');
    expect(RequestTrace.shapeOf('SELECT "2fa", t1.a FROM t1')).toBe('SELECT "2fa", t1.a FROM t1');
  });
});
