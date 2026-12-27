import { describe, expect, it } from 'bun:test';
import HttpSiteCaller from './http-site-caller';

const secrets = ['test-only-refresh-secret-000000000001', 'test-only-refresh-secret-000000000002'];

// 005/FR-019: the call to the site's /internal/refresh is HMAC-signed over timestamp + body
// and bounded by a 10-second abort; only a 204 confirms the refresh.
describe('http site caller', () => {
  it('posts the scope as a tag with a verifiable signature', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const caller = new HttpSiteCaller(async (url, init) => {
      seen.push({ url, init });
      return new Response(null, { status: 204 });
    }, ['http://site.test'], secrets);

    await caller.call('catalog');

    expect(seen).toHaveLength(1);
    const sent = seen[0];
    if (!sent) throw new Error('expected one call');
    expect(sent.url).toBe('http://site.test/internal/refresh');
    const headers = new Headers(sent.init.headers);
    expect(sent.init.method).toBe('POST');
    expect(sent.init.body).toBe(JSON.stringify({ tags: ['catalog'] }));
    const timestamp = headers.get('x-timestamp') ?? '';
    const signature = headers.get('x-signature') ?? '';
    expect(signature).toBe(HttpSiteCaller.sign(secrets[0] ?? '', timestamp, JSON.stringify({ tags: ['catalog'] })));
    // Every rotation secret verifies; a foreign secret does not.
    expect(HttpSiteCaller.verify(secrets, timestamp, JSON.stringify({ tags: ['catalog'] }), signature)).toBe(true);
    expect(HttpSiteCaller.verify(['test-only-refresh-secret-000000000009'], timestamp, JSON.stringify({ tags: ['catalog'] }), signature)).toBe(false);
  });

  it('confirms only a 204 and throws otherwise', async () => {
    const caller = new HttpSiteCaller(async () => new Response('boom', { status: 502 }), ['http://site.test'], secrets);
    await expect(caller.call('catalog')).rejects.toThrow('site refresh answered 502');
  });

  it('throws on a network failure so the queue arms', async () => {
    const caller = new HttpSiteCaller(async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:3100');
    }, ['http://site.test'], secrets);
    await expect(caller.call('catalog')).rejects.toThrow('ECONNREFUSED');
  });

  it('reaches every instance of the site with one signature (035/AC-016.3, T-036)', async () => {
    const seen: { url: string; signature: string | null }[] = [];
    const caller = new HttpSiteCaller(async (url, init) => {
      seen.push({ url, signature: new Headers(init.headers).get('x-signature') });
      return new Response(null, { status: 204 });
    }, ['http://127.0.0.1:3100', 'http://127.0.0.1:3101'], secrets);
    await caller.call('catalog');
    expect(seen.map(({ url }) => url)).toEqual([
      'http://127.0.0.1:3100/internal/refresh', 'http://127.0.0.1:3101/internal/refresh',
    ]);
    expect(new Set(seen.map(({ signature }) => signature)).size).toBe(1);
  });

  it('refreshes the other instances when some fail, and names each failure (T-036)', async () => {
    const reached: string[] = [];
    const caller = new HttpSiteCaller(async (url) => {
      reached.push(url);
      if (url.includes(':3100')) throw new Error('connect ECONNREFUSED');
      await Promise.resolve();
      return new Response(null, { status: url.includes(':3101') ? 503 : 204 });
    }, ['http://127.0.0.1:3100', 'http://127.0.0.1:3101', 'http://127.0.0.1:3102'], secrets);
    await expect(caller.call('catalog')).rejects.toThrow(
      'http://127.0.0.1:3100: connect ECONNREFUSED; '
      + 'http://127.0.0.1:3101: site refresh answered 503',
    );
    expect(reached).toHaveLength(3);
  });

  it('refuses to exist without an address, which would confirm a refresh nobody received', () => {
    expect(() => new HttpSiteCaller(async () => new Response(null), [], secrets))
      .toThrow('at least one site address');
  });

  it('refuses to exist without a secret', () => {
    expect(() => new HttpSiteCaller(async () => new Response(null), ['http://site.test'], []))
      .toThrow('at least one refresh secret');
  });
});
