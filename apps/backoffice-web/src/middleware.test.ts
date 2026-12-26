import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import middleware from '../middleware.js';

// Decision 0034: browser calls stay on the backoffice host. 035/FR-010: the API address comes from
// the settings, never from the code.
describe('backoffice /v1 proxy', () => {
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

  it('forwards /v1 to the API of the settings', async () => {
    process.env.API_ORIGIN = 'http://127.0.0.1:9911';
    const response = await middleware(new Request('https://office.x-coach.app/v1/health'));
    expect(response?.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.input)).toBe('http://127.0.0.1:9911/v1/health');
  });

  it('answers 503 instead of guessing an address when the setting is missing', async () => {
    delete process.env.API_ORIGIN;
    const response = await middleware(new Request('https://office.x-coach.app/v1/health'));
    expect(response?.status).toBe(503);
    expect(calls).toHaveLength(0);
  });
});
