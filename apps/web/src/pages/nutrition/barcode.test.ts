import { describe, expect, test } from 'bun:test';
import { barcodeOf, SteadyCode } from './barcode';

describe('barcodeOf (021/FR-001)', () => {
  test('keeps the same form as the server', () => {
    expect(barcodeOf(' 789-1000 315507 ')).toBe('7891000315507');
    expect(barcodeOf('96385074')).toBe('96385074');
    expect(barcodeOf('036000291452')).toBe('0036000291452');
    ['7891000315508', '036000291453', '', '123', '78910003155O7'].forEach((text) => (
      expect(barcodeOf(text)).toBeNull()
    ));
  });
});

describe('SteadyCode (021/FR-004)', () => {
  test('accepts a code after two equal readings, and an empty frame between them is ignored', () => {
    const steady = new SteadyCode();
    expect(steady.accept('7891000315507')).toBeNull();
    expect(steady.accept('96385074')).toBeNull();
    expect(steady.accept(null)).toBeNull();
    expect(steady.accept('not a code')).toBeNull();
    expect(steady.accept('96385074')).toBe('96385074');
  });
});
