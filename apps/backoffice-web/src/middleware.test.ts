import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import middleware from '../middleware.js';

// Decision 0034: the API answers without a Vercel login, so the backoffice proxy does
// not send a protection bypass even when a leftover env value is present.
describe('backoffice /v1 proxy', () => {
  const realFetch = globalThis.fetch;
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
    delete process.env.API_PROTECTION_BYPASS;
  });

  it('forwards /v1 to the API without a Vercel protection bypass', async () => {
    process.env.API_PROTECTION_BYPASS = 'unused-wall-secret';
    const response = await middleware(new Request('https://x-coach-backoffice.vercel.app/v1/health'));
    expect(response?.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.input)).toBe('https://x-coach-api.vercel.app/v1/health');
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.has('x-vercel-protection-bypass')).toBe(false);
  });
});
