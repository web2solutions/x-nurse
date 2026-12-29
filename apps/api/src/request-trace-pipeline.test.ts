import { describe, expect, it } from 'bun:test';
import { RequestTrace } from '@x-nurse/adapters';
import { BackendError, errorKinds, type LogLine } from '@x-nurse/domain';
import RequestPipeline from './request-pipeline';
import Router from './router';

const kinds = Object.keys(errorKinds) as (keyof typeof errorKinds)[];

function make() {
  const lines: string[] = [];
  const pipeline = new RequestPipeline({
    router: new Router(),
    allowedOrigins: ['https://app.test'],
    trace: new RequestTrace({ version: 'v1', write: (line) => { lines.push(line); } }),
  });
  pipeline.add([
    { method: 'GET', path: '/exams/:id', handler: async () => ({ status: 200, body: {} }) },
    { method: 'POST', path: '/exams', handler: async () => ({ status: 201, body: {} }) },
    { method: 'GET', path: '/broken/:id', handler: async () => { throw new Error('ana@example.test'); } },
    ...kinds.map((kind) => ({
      method: 'GET',
      path: `/kind/${kind}`,
      handler: async () => { throw new BackendError(kind, `the.${kind}`, 'words for the owner'); },
    })),
  ]);
  const ask = (path: string, init?: RequestInit) => (
    pipeline.respond(new Request(`http://api.test${path}`, init), '203.0.113.7'));
  return { ask, records: () => lines.map((line) => JSON.parse(line) as LogLine) };
}

describe('the requests that the API follows (038)', () => {
  it('gives a code of its own to every request, also a refused one (AC-010.1, AC-010.2)', async () => {
    const { ask, records } = make();
    const forged = 'f'.repeat(32);
    const answers = [
      await ask('/exams/77', { headers: { 'x-request-code': forged } }),
      await ask('/exams', { method: 'OPTIONS', headers: { origin: 'https://other.test' } }),
      await ask('/exams', { method: 'POST', body: `"${'x'.repeat(3_000_000)}"`, headers: { 'content-type': 'application/json' } }),
      await ask('/nothing/ana@example.test'),
    ];
    const codes = answers.map(({ headers }) => headers.get('x-request-code'));
    expect(new Set([...codes, forged, null]).size).toBe(6);
    expect(answers.map(({ status }) => status)).toEqual([200, 204, 413, 404]);
    expect(records().map(({ request }) => request)).toEqual(codes);
    // The pattern of the route, and never a value of it (NFR-002).
    expect(records().map(({ route }) => route)).toEqual([
      'GET /exams/:id', 'OPTIONS /exams', 'POST /exams', 'GET (no route)',
    ]);
  });

  it('keeps a failure without its words, and answers with none of them (AC-002.1, AC-013.1)', async () => {
    const { ask, records } = make();
    const answer = await ask('/broken/77');
    expect(answer.status).toBe(500);
    expect(await answer.json()).toEqual({ code: 'internal', fields: [] });
    expect(records()).toMatchObject([
      {
        v: 1, kind: 'error', route: 'GET /broken/:id', message: '[hidden]',
      },
      {
        v: 1, kind: 'trace', status: 500, steps: [{ what: 'case', code: 'none' }],
      },
    ]);
    expect(JSON.stringify(records())).not.toMatch(/ana@example|\/77/u);
  });

  it('lets the page of the product read a failure and its code (AC-015.1)', async () => {
    const { ask } = make();
    const read = async (path: string, origin: string) => (
      await ask(path, { headers: { origin } })).headers;
    await Promise.all(['/broken/77', '/kind/validation'].map(async (path) => {
      const headers = await read(path, 'https://app.test');
      expect(headers.get('access-control-allow-origin')).toBe('https://app.test');
      expect(headers.get('access-control-expose-headers')).toBe('x-request-code');
      expect((await read(path, 'https://other.test')).has('access-control-allow-origin')).toBe(false);
    }));
  });

  it('answers each kind with its status and code, and keeps no refusal (AC-002.1, AC-003.2)', async () => {
    const { ask, records } = make();
    const answers = await Promise.all(kinds.map((kind) => ask(`/kind/${kind}`)));
    expect(answers.map(({ status }) => status)).toEqual(Object.values(errorKinds));
    const bodies = await Promise.all(answers.map((answer) => answer.json()));
    // The code of a defect stays in the log: the answer is the one of today (AC-002.2).
    expect(bodies).toEqual(kinds.map((kind) => ({ code: kind === 'internal' ? 'internal' : `the.${kind}`, fields: [] })));
    expect(answers.every(({ headers }) => headers.has('x-correlation-id'))).toBe(true);
    const kept = records().filter(({ kind }) => kind === 'error');
    expect(kept).toHaveLength(Object.values(errorKinds).filter((status) => status >= 500).length);
  });
});
