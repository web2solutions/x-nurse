import { describe, expect, it } from 'vitest';
import OperatorPolicy from './operator-policy';
import TotpVerifier from './totp';

describe('operator policy (003/FR-002)', () => {
  it('asks super admins and support for a second factor', () => {
    const policy = new OperatorPolicy();
    expect(policy.requiresSecondFactor(['super admin'])).toBe(true);
    expect(policy.requiresSecondFactor(['catalog editor', 'support'])).toBe(true);
    expect(policy.requiresSecondFactor(['catalog editor', 'affiliate finance'])).toBe(false);
  });

  it('ends a session after 30 minutes without action', () => {
    const policy = new OperatorPolicy();
    const last = new Date('2026-12-07T10:00:00Z');
    expect(policy.idle(last, new Date(last.getTime() + OperatorPolicy.idleMs - 1))).toBe(false);
    expect(policy.idle(last, new Date(last.getTime() + OperatorPolicy.idleMs))).toBe(true);
  });

  it('names the matching time step within one step of skew', () => {
    const verifier = new TotpVerifier();
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const now = new Date('2026-12-07T10:00:15Z');
    const current = Math.floor(now.getTime() / 30_000);
    expect(verifier.matchingStep(secret, verifier.code(secret, now), now)).toBe(current);
    const before = new Date(now.getTime() - 30_000);
    expect(verifier.matchingStep(secret, verifier.code(secret, before), now)).toBe(current - 1);
    const far = new Date(now.getTime() - 90_000);
    expect(verifier.matchingStep(secret, verifier.code(secret, far), now)).toBeNull();
  });
});
