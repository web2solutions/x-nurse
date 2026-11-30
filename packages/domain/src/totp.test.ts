import { describe, expect, it } from 'vitest';
import { encodeBase32, totpCode } from './totp';

describe('totp encoding', () => {
  it('pads a leftover group and skips a character outside the alphabet', () => {
    expect(encodeBase32(Buffer.from([0xff]))).toBe('74');
    expect(totpCode('1', new Date('2026-11-29T12:00:00.000Z'))).toMatch(/^\d{6}$/u);
  });
});
