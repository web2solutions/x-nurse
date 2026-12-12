import { describe, expect, it } from 'bun:test';
import PasswordPolicy from './password-policy';
import SessionPolicy from './session-policy';

const day = 24 * 60 * 60 * 1000;
const start = new Date('2026-12-07T10:00:00Z');
const at = (days: number) => new Date(start.getTime() + days * day);
const session = (lastUsedDays: number) => ({
  signedInAt: start,
  lastUsedAt: at(lastUsedDays),
  replacedAt: null,
  revokedAt: null,
});

describe('session policy (002/FR-026, FR-030, decision 0006)', () => {
  const policy = new SessionPolicy();

  it('renews inside both limits', () => {
    expect(policy.verdict(session(0), at(6.9))).toBe('renew');
    expect(policy.verdict(session(25), at(29.9))).toBe('renew');
  });

  it('ends after 7 days without use and 30 days after sign-in', () => {
    expect(policy.verdict(session(0), at(7))).toBe('expired');
    expect(policy.verdict(session(29), at(30))).toBe('expired');
  });

  it('treats a replaced credential as reuse and a revoked one as ended', () => {
    expect(policy.verdict({ ...session(0), replacedAt: at(0.1) }, at(0.2))).toBe('reused');
    expect(policy.verdict({ ...session(0), revokedAt: at(0.1) }, at(0.2))).toBe('expired');
  });

  it('expires the cookie at the earlier limit', () => {
    expect(policy.cookieExpiry(session(0), at(1))).toEqual(at(8));
    expect(policy.cookieExpiry(session(0), at(28))).toEqual(at(30));
  });
});

describe('password policy (002/FR-027)', () => {
  const policy = new PasswordPolicy();

  it('accepts 12 to 128 code points of any character', () => {
    expect(policy.accepts('a'.repeat(11))).toBe(false);
    expect(policy.accepts('🙂'.repeat(12))).toBe(true);
    expect(policy.accepts('x'.repeat(128))).toBe(true);
    expect(policy.accepts('x'.repeat(129))).toBe(false);
  });
});
