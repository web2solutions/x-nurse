import { describe, expect, it } from 'bun:test';
import OperatorPolicy from './operator-policy';
import TotpVerifier, { type HmacSha1 } from './totp';

/** Web Crypto HMAC-SHA-1: a vetted implementation for the tests; the API passes node:crypto. */
const hmacSha1: HmacSha1 = async (key, message) => {
  const { subtle } = globalThis.crypto;
  const imported = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', imported, message));
};

describe('operator policy (003/FR-002)', () => {
  it('asks super admins and support for a second factor', () => {
    const policy = new OperatorPolicy();
    expect(policy.requiresSecondFactor(['super admin'])).toBe(true);
    expect(policy.requiresSecondFactor(['catalog editor', 'support'])).toBe(true);
    expect(policy.requiresSecondFactor(['catalog editor', 'affiliate finance'])).toBe(false);
    expect(new OperatorPolicy(false).requiresSecondFactor(['super admin', 'support'])).toBe(false);
  });

  it('ends a session after 30 minutes without action', () => {
    const policy = new OperatorPolicy();
    const last = new Date('2026-12-07T10:00:00Z');
    expect(policy.idle(last, new Date(last.getTime() + OperatorPolicy.idleMs - 1))).toBe(false);
    expect(policy.idle(last, new Date(last.getTime() + OperatorPolicy.idleMs))).toBe(true);
  });

  it('names the matching time step within one step of skew', async () => {
    const verifier = new TotpVerifier(hmacSha1);
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const now = new Date('2026-12-07T10:00:15Z');
    const current = Math.floor(now.getTime() / 30_000);
    const nowCode = await verifier.code(secret, now);
    await expect(verifier.matchingStep(secret, nowCode, now)).resolves.toBe(current);
    const before = new Date(now.getTime() - 30_000);
    const beforeCode = await verifier.code(secret, before);
    await expect(verifier.matchingStep(secret, beforeCode, now)).resolves.toBe(current - 1);
    const far = new Date(now.getTime() - 90_000);
    const farCode = await verifier.code(secret, far);
    await expect(verifier.matchingStep(secret, farCode, now)).resolves.toBeNull();
  });
});
