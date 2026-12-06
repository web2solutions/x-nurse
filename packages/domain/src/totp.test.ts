import { describe, expect, it } from 'vitest';
import TotpVerifier from './totp';

describe('totp encoding', () => {
  it('pads a leftover group and skips a character outside the alphabet', () => {
    expect(TotpVerifier.encodeBase32(Uint8Array.from([0xff]))).toBe('74');
    expect(new TotpVerifier().code('1', new Date('2026-11-29T12:00:00.000Z'))).toBe('294705');
    expect(new TotpVerifier().code(
      'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
      new Date(59_000),
    )).toBe('287082');
  });

  it('accepts one step of clock skew and refuses two', () => {
    const verifier = new TotpVerifier();
    const secret = TotpVerifier.generateSecret({
      getRandomValues: (bytes) => bytes.fill(7),
    });
    const now = new Date('2026-11-29T12:00:00.000Z');
    const previous = verifier.code(secret, new Date(now.getTime() - 30_000));
    const twoBack = verifier.code(secret, new Date(now.getTime() - 60_000));
    expect(verifier.matches(secret, previous, now)).toBe(true);
    expect(verifier.matches(secret, twoBack, now)).toBe(false);
  });
});
