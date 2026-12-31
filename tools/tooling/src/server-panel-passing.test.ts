import { describe, expect, it } from 'bun:test';
import { siteNames } from '../../../infra/server/panel/nginx-settings.ts';
import Passing, { partOf, type PassingRequest } from '../../../infra/server/panel/passing.ts';

const now = Date.parse('2026-12-29T12:00:00Z');
const asked = (more: Partial<PassingRequest> = {}): PassingRequest => ({
  at: now - 1000, address: '192.0.2.1', host: siteNames.site, path: '/pt', status: 200, ms: 4, serviceMs: null, ...more,
});

describe('who answered each request (040/FR-025)', () => {
  it('tells a file, a program, and nginx itself apart, by what nginx wrote', () => {
    ([
      [{}, 'pages'],
      [{ status: 304 }, 'pages'],
      [{ path: '/app/' }, 'app'],
      [{ path: '/apple' }, 'pages'],
      [{ host: siteNames.office }, 'office'],
      [{ host: siteNames.office, status: 500 }, 'office'],
      [{ serviceMs: 0, path: '/v1/health' }, 'api'],
      [{ host: siteNames.api, serviceMs: 3 }, 'api'],
      [{ host: siteNames.api, status: 429 }, 'nginx'],
      [{ status: 404, path: '/wp-login.php' }, 'nginx'],
      [{ status: 307, path: '/' }, 'nginx'],
      [{ host: `www.${siteNames.site}`, status: 301 }, 'nginx'],
    ] as const).forEach(([more, part]) => {
      expect([more, partOf(asked(more))]).toEqual([more, part]);
    });
  });

  it('adds up to every request of the last five minutes, and counts each address once', () => {
    const passing = new Passing();
    passing.take([
      asked(), asked(), asked({ address: '192.0.2.2', serviceMs: 10, ms: 12 }),
      asked({
        host: siteNames.api, serviceMs: 9, status: 503, ms: 9,
      }),
      asked({
        host: siteNames.api, serviceMs: 60_000, status: 101, ms: 60_000,
      }),
      asked({ host: 'another.example' }),
      asked({ at: now - 301_000 }),
    ], now);
    const view = passing.view(now);
    expect(view.visitors).toBe(2);
    expect(view.parts.pages).toEqual({ requests: 2, failed: 0, averageMs: 4 });
    // A live connection is a request, and its length is not a time of answer.
    expect(view.parts.api).toEqual({ requests: 3, failed: 1, averageMs: 10.5 });
    expect(view.hosts[siteNames.site]).toEqual({ files: 2, program: 1, alone: 0 });
    expect(view.hosts[siteNames.api]).toEqual({ files: 0, program: 2, alone: 0 });
    expect(view.hosts[siteNames.office]).toEqual({ files: 0, program: 0, alone: 0 });
    expect(Object.values(view.parts).reduce((sum, { requests }) => sum + requests, 0)).toBe(5);
  });

  it('forgets what is older than its window', () => {
    const passing = new Passing();
    passing.take([asked()], now);
    expect(passing.view(now + 200_000).parts.pages.requests).toBe(1);
    expect(passing.view(now + 310_000))
      .toMatchObject({ visitors: 0, parts: { pages: { requests: 0, averageMs: 0 } } });
  });
});
