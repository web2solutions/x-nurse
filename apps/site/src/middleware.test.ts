import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { NextRequest } from 'next/server';
import { middleware } from './middleware';

// Decision 0034: browser calls stay on the site host. 035/FR-001: the API address comes from the
// settings of the server, never from the code.
describe('site /v1 proxy', () => {
  const realFetch = globalThis.fetch;
  const origin = process.env.API_ORIGIN;
  const calls: { input: unknown; init?: RequestInit }[] = [];

  beforeEach(() => {
    calls.length = 0;
    globalThis.fetch = ((input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    if (origin === undefined) delete process.env.API_ORIGIN;
    else process.env.API_ORIGIN = origin;
  });

  it('forwards /v1 to the API of the settings, with its query', async () => {
    process.env.API_ORIGIN = 'http://127.0.0.1:9911';
    const response = await middleware(new NextRequest('https://x-coach.app/v1/health?a=1'));
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.input)).toBe('http://127.0.0.1:9911/v1/health?a=1');
  });

  it('uses the local API when the setting is missing', async () => {
    delete process.env.API_ORIGIN;
    await middleware(new NextRequest('https://x-coach.app/v1/health'));
    expect(String(calls[0]?.input)).toBe('http://127.0.0.1:8788/v1/health');
  });
});
