import { describe, expect, it } from 'bun:test';
import TotpVerifier, { type HmacSha1 } from './totp';

/** Web Crypto HMAC-SHA-1: a vetted implementation for the tests; the API passes node:crypto. */
const hmacSha1: HmacSha1 = async (key, message) => {
  const { subtle } = globalThis.crypto;
  const imported = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', imported, message));
};

describe('totp encoding', () => {
  it('pads a leftover group and skips a character outside the alphabet', async () => {
    expect(TotpVerifier.encodeBase32(Uint8Array.from([0xff]))).toBe('74');
    const verifier = new TotpVerifier(hmacSha1);
    // RFC 6238 appendix B, SHA-1 (eight digits there; the last six here).
    const rfcKey = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    await expect(verifier.code(rfcKey, new Date(59_000))).resolves.toBe('287082');
    await expect(verifier.code(rfcKey, new Date(1_111_111_109_000))).resolves.toBe('081804');
  });

  it('accepts one step of clock skew and refuses two', async () => {
    const verifier = new TotpVerifier(hmacSha1);
    const secret = TotpVerifier.generateSecret({
      getRandomValues: (bytes) => bytes.fill(7),
    });
    const now = new Date('2026-11-29T12:00:00.000Z');
    const previous = await verifier.code(secret, new Date(now.getTime() - 30_000));
    const twoBack = await verifier.code(secret, new Date(now.getTime() - 60_000));
    await expect(verifier.matches(secret, previous, now)).resolves.toBe(true);
    await expect(verifier.matches(secret, twoBack, now)).resolves.toBe(false);
  });
});
