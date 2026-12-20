import { describe, expect, it } from 'bun:test';
import Barcode from './barcode';

describe('Barcode (021/FR-001)', () => {
  it('accepts EAN-13 and EAN-8, with spaces or hyphens', () => {
    expect(Barcode.parse('7891000315507')?.code).toBe('7891000315507');
    expect(Barcode.parse(' 789-1000 315507 ')?.code).toBe('7891000315507');
    expect(Barcode.parse('96385074')?.code).toBe('96385074');
  });

  it('keeps UPC-A in its EAN-13 form', () => {
    expect(Barcode.parse('036000291452')?.code).toBe('0036000291452');
    expect(Barcode.parse('0036000291452')?.code).toBe('0036000291452');
  });

  it('refuses a wrong check digit, another length, and anything that is not digits (AC-001.2)', () => {
    ['7891000315508', '96385075', '036000291453', '', '789', '78910003155071', '789100031550A']
      .forEach((text) => expect(Barcode.parse(text)).toBeNull());
  });
});
