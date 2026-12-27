import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { createHmac } from 'node:crypto';
import handleRefresh, { type RefreshPages } from './refresh-handler';

const secrets = ['site-refresh-secret-0000000000000001', 'site-refresh-secret-0000000000000002'];

const sign = (secret: string, timestamp: string, body: string) => (
  createHmac('sha256', secret).update(timestamp + body).digest('hex')
);

const call = (body: string, signature: string, timestamp: string, revalidated: string[]) => (
  handleRefresh(new Request('http://site.test/internal/refresh', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-timestamp': timestamp,
      'x-signature': signature,
    },
    body,
  }), { revalidate: (tag) => { revalidated.push(tag); }, pages: null })
);

const now = () => Math.floor(Date.now() / 1000).toString();

// 005/FR-019, T-025: only a fresh, correctly signed call revalidates the tags; everything else
// is refused before touching the cache.
describe('POST /internal/refresh', () => {
  let revalidated: string[];

  beforeEach(() => {
    process.env.SITE_REFRESH_SECRET = secrets.join(',');
    revalidated = [];
  });

  afterEach(() => {
    delete process.env.SITE_REFRESH_SECRET;
  });

  it('revalidates every tag and answers 204 on a valid call', async () => {
    const body = JSON.stringify({ tags: ['catalog', 'editorial:term'] });
    const at = now();
    const answer = await call(body, sign(secrets[0] ?? '', at, body), at, revalidated);
    expect(answer.status).toBe(204);
    expect(revalidated).toEqual(['catalog', 'editorial:term']);
  });

  it('makes the pages only in a call of its own (039/AC-002.1)', async () => {
    const made: (readonly string[])[] = [];
    const pages = { changed: async (groups: readonly string[]) => { made.push(groups); } };
    const send = (body: string) => {
      const at = now();
      return handleRefresh(new Request('http://site.test/internal/refresh', {
        method: 'POST',
        headers: { 'x-timestamp': at, 'x-signature': sign(secrets[0]!, at, body) },
        body,
      }), {
        revalidate: (tag) => { revalidated.push(tag); },
        pages: pages as unknown as RefreshPages,
      });
    };
    expect((await send('{"tags":["catalog"]}')).status).toBe(204);
    expect(made).toEqual([]);
    expect((await send('{"changed":["catalog"]}')).status).toBe(204);
    expect(made).toEqual([['catalog']]);
    expect(revalidated).toEqual(['catalog']);
  });

  it('accepts the previous rotation secret and refuses a foreign one', async () => {
    const body = JSON.stringify({ tags: ['catalog'] });
    const old = now();
    expect((await call(body, sign(secrets[1] ?? '', old, body), old, revalidated)).status).toBe(204);
    expect((await call(
      body,
      sign('site-refresh-secret-0000000000000009', old, body),
      old,
      revalidated,
    )).status).toBe(401);
    expect(revalidated).toEqual(['catalog']);
  });

  it('refuses a stale timestamp and a malformed signature', async () => {
    const body = JSON.stringify({ tags: ['catalog'] });
    const stale = (Math.floor(Date.now() / 1000) - 61).toString();
    expect((await call(body, sign(secrets[0] ?? '', stale, body), stale, revalidated)).status)
      .toBe(401);
    expect((await call(body, 'not-hex', now(), revalidated)).status).toBe(401);
    expect(revalidated).toEqual([]);
  });

  it('refuses a signed but invalid body without touching the cache', async () => {
    const at = now();
    expect((await call('not json', sign(secrets[0] ?? '', at, 'not json'), at, revalidated)).status)
      .toBe(400);
    const wrong = JSON.stringify({ tags: 'catalog' });
    expect((await call(wrong, sign(secrets[0] ?? '', at, wrong), at, revalidated)).status).toBe(400);
    expect(revalidated).toEqual([]);
  });

  it('answers 500 when no secret is configured', async () => {
    delete process.env.SITE_REFRESH_SECRET;
    const body = JSON.stringify({ tags: ['catalog'] });
    const at = now();
    expect((await call(body, sign(secrets[0] ?? '', at, body), at, revalidated)).status).toBe(500);
  });
});
