import { describe, expect, it } from 'bun:test';
import { askOf, type Ask } from '../../../infra/server/panel/asks.ts';

describe('investigation boundary (040/FR-016, AC-009.2, AC-016.3)', () => {
  it('retains an exact path, bounded interval, country and opaque snapshot', () => {
    const ask = {
      kind: 'requests',
      host: 'api.example.test',
      cause: 'failed',
      origin: null,
      network: null,
      text: '',
      path: '/v1/entries',
      country: 'BR',
      from: 100,
      to: 200,
      before: null,
      snapshot: 'opaque-query-snapshot',
      extra: 'not forwarded',
    };
    const result = askOf(ask);
    expect(result).toEqual({
      kind: 'requests',
      host: 'api.example.test',
      cause: 'failed',
      origin: null,
      network: null,
      text: '',
      path: '/v1/entries',
      country: 'BR',
      from: 100,
      to: 200,
      before: null,
      snapshot: 'opaque-query-snapshot',
    });
    expect(result).not.toHaveProperty('extra');
  });

  it('rejects malformed interval, path, country and cursor', () => {
    const base = {
      kind: 'requests',
      host: null,
      cause: null,
      origin: null,
      network: null,
      text: '',
      from: 100,
      before: null,
    };
    expect(askOf({ ...base, to: 100 })).toBeNull();
    expect(askOf({ ...base, path: '/v1?password=secret' })).toBeNull();
    expect(askOf({ ...base, country: '../BR' })).toBeNull();
    expect(askOf({ ...base, snapshot: 'x'.repeat(2001) })).toBeNull();
  });

  it('normalizes a bare external IPv6 only for the retained HTTP request lookup', () => {
    const ask: Extract<Ask, { kind: 'requests' }> = {
      kind: 'requests',
      host: null,
      cause: null,
      origin: null,
      network: '2001:db8::1',
      text: '',
      from: 100,
      before: null,
    };
    expect(askOf(ask)).toEqual({ ...ask, network: '2001:db8:0:0::/64' });
    expect(askOf({ ...ask, network: '2001:db8::not-an-ip' })).toBeNull();
  });

  it('accepts read-only detail queries and checks every identifier', () => {
    const accepted: Ask[] = [
      { kind: 'request', id: 12 },
      { kind: 'origin-events', network: '203.0.113.1', before: null },
      { kind: 'origin', network: '2001:db8::1' },
      { kind: 'origin-events', network: '2001:db8::1', before: null },
      { kind: 'origin-list', mode: 'attacks', before: null },
      { kind: 'query', id: '-123' },
      {
        kind: 'ticket-history', from: 100, to: 200, before: null,
      },
      { kind: 'load-run', at: 1234 },
      { kind: 'release-run', at: 1234, commit: 'a'.repeat(40) },
      { kind: 'process', pid: 12, startedAt: 1234 },
    ];
    accepted.forEach((ask) => expect(askOf(ask)).toEqual(ask));
    expect(askOf({ kind: 'request', id: -1 })).toBeNull();
    expect(askOf({ kind: 'query', id: '123;SELECT' })).toBeNull();
    expect(askOf({ kind: 'origin-list', mode: 'delete', before: null })).toBeNull();
    expect(askOf({ kind: 'release-run', at: 1, commit: '../../file' })).toBeNull();
    expect(askOf({ kind: 'process', pid: 12, startedAt: -1 })).toBeNull();
    expect(askOf({
      kind: 'ticket-history', from: 200, to: 100, before: null,
    })).toBeNull();
    expect(askOf({
      kind: 'ticket-history', from: 0, to: 181 * 86_400_000, before: null,
    })).toBeNull();
  });
});
