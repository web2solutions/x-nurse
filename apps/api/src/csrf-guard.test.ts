import { describe, expect, it } from 'bun:test';
import CsrfGuard from './csrf-guard';

const jar = '__Host-xn_renew=refresh-1; __Host-xn_csrf=marker-1';

describe('csrf guard (XNU-42)', () => {
  it('lets every non-cookie route through, with or without cookies', () => {
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sign-in', {})).toBe(true);
    expect(CsrfGuard.allows('GET', '/v1/app/me', { cookie: jar })).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/app/schedule/confirm', { cookie: jar })).toBe(true);
  });

  it('ignores the cookie routes when the renewal credential is absent', () => {
    expect(CsrfGuard.allows('POST', '/v1/app/auth/renew', {})).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sign-out', {})).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/renew', { cookie: 'other=x' })).toBe(true);
  });

  it('demands the double-submit marker when the renewal credential rides along', () => {
    expect(CsrfGuard.allows('POST', '/v1/app/auth/renew', { cookie: '__Host-xn_renew=refresh-1' }))
      .toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sign-out', { cookie: '__Host-xn_renew=refresh-1' }))
      .toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/renew', { cookie: jar })).toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/renew', {
      cookie: jar,
      'x-csrf-token': 'wrong',
    })).toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/renew', {
      cookie: jar,
      'x-csrf-token': 'marker-1',
    })).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sign-out', {
      cookie: jar,
      'x-csrf-token': 'marker-1',
    })).toBe(true);
  });

  it('demands the marker on the session-end cookie routes (018/FR-003)', () => {
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sessions/end-all', {
      cookie: '__Host-xn_renew=refresh-1',
    })).toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sessions/session-1/end', {
      cookie: jar,
    })).toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sessions/end-all', {
      cookie: jar,
      'x-csrf-token': 'marker-1',
    })).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/app/auth/sessions/session-1/end', {
      cookie: jar,
      'x-csrf-token': 'marker-1',
    })).toBe(true);
    expect(CsrfGuard.allows('GET', '/v1/app/auth/sessions', { cookie: jar })).toBe(true);
  });

  it('demands the operator marker on the backoffice cookie routes (003/FR-033)', () => {
    const operator = '__Host-xn_op_renew=renew-1; __Host-xn_op_csrf=marker-op';
    expect(CsrfGuard.allows('POST', '/v1/admin/auth/renew', {
      cookie: '__Host-xn_op_renew=renew-1',
    })).toBe(false);
    expect(CsrfGuard.allows('POST', '/v1/admin/auth/renew', {
      cookie: operator,
      'x-csrf-token': 'marker-op',
    })).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/admin/auth/sign-out', {
      cookie: operator,
      'x-csrf-token': 'marker-op',
    })).toBe(true);
    expect(CsrfGuard.allows('POST', '/v1/admin/auth/renew', {})).toBe(true);
  });
});
