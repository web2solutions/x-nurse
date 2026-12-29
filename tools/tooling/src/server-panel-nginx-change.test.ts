import { describe, expect, it } from 'bun:test';
import NginxChange from '../../../infra/server/panel/nginx-change.ts';

describe('040/FR-007, T-022: nginx compare-and-swap inside the apply lock', () => {
  it('accepts an unchanged complete base regardless of property order', () => {
    const read = NginxChange.read({
      expected: { 'general.keepalive': 30, 'site.maintenance': false },
      next: { 'general.keepalive': 45, 'site.maintenance': false },
    });
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error(read.message);
    expect(NginxChange.conflict(read.value, { 'site.maintenance': false, 'general.keepalive': 30 })).toBeNull();
    expect(read.value.next['general.keepalive']).toBe(45);
  });

  it('refuses a stale or partial base instead of overwriting a concurrent change', () => {
    const read = NginxChange.read({
      expected: { 'general.keepalive': 30 }, next: { 'general.keepalive': 45 },
    });
    if (!read.ok) throw new Error(read.message);
    expect(NginxChange.conflict(read.value, { 'general.keepalive': 60 })).toContain('mudaram');
    expect(NginxChange.conflict(read.value, {
      'general.keepalive': 30, 'general.answer': 15,
    })).toContain('mudaram');
  });

  it('treats omitted maintenance as false without hiding a changed maintenance flag', () => {
    const read = NginxChange.read({ expected: {}, next: { 'site.maintenance': true } });
    if (!read.ok) throw new Error(read.message);
    expect(NginxChange.conflict(read.value, { 'site.maintenance': false })).toBeNull();
    expect(NginxChange.conflict(read.value, { 'site.maintenance': true })).toContain('mudaram');
  });

  it('requires the typed envelope and refuses invalid values on either side', () => {
    [null, [], {}, { 'general.keepalive': 45 },
      { expected: {}, next: { 'general.keepalive': -1 } },
      { expected: { secret: 1 }, next: {} },
      { expected: {}, next: {}, bypass: true },
    ].forEach((input) => expect(NginxChange.read(input).ok).toBe(false));
  });
});
