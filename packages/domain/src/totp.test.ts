import { describe, expect, it } from 'vitest';
import { encodeBase32, totpCode } from './totp';

describe('totp encoding', () => {
  it('pads a leftover group and skips a character outside the alphabet', () => {
    expect(encodeBase32(Uint8Array.from([0xff]))).toBe('74');
    expect(totpCode('1', new Date('2026-11-29T12:00:00.000Z'))).toBe('294705');
    expect(totpCode(
      'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
      new Date(59_000),
    )).toBe('287082');
  });
});
