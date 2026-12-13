import { describe, expect, it } from 'bun:test';
import { enrollmentQr } from './enrollment-qr';

const uri = 'otpauth://totp/x-nurse%20backoffice%3Aadmin%40x-nurse.test?secret=ZJXHT455GMFZYBRL5GPD6PXGNTQYLEHJ&issuer=x-nurse&algorithm=SHA1&digits=6&period=30';

describe('enrollment qr', () => {
  it('draws the authenticator URI as an SVG with no remote address', () => {
    const svg = enrollmentQr(uri, 'QR code para o app autenticador');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="QR code para o app autenticador"');
    expect(svg).toContain('<rect');
    expect(svg.includes('http://')).toBe(false);
    expect(svg.includes('https://')).toBe(false);
    expect(svg.includes('src=')).toBe(false);
    expect(svg.includes(uri)).toBe(false);
  });
});
