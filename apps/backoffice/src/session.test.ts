import { TotpVerifier } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';
import { createOperatorDesk, idleLimitMs } from './session';

describe('operator session', () => {
  it('signs in, asks for an optional code, and returns after 30 idle minutes', async () => {
    let now = new Date('2026-11-29T12:00:00.000Z');
    const desk = createOperatorDesk({ now: () => now });
    desk.act();
    expect(desk.screen()).toBe('sign-in');
    await desk.add({
      id: 'operator-1',
      email: 'ops@example.com',
      passwordHash: 'hash:secret',
      totpSecret: null,
    });

    await desk.signIn('ops@example.com', 'secret');
    expect(desk.screen()).toBe('home');
    now = new Date(now.getTime() + idleLimitMs - 1);
    desk.act();
    expect(desk.screen()).toBe('home');
    now = new Date(now.getTime() + idleLimitMs);
    desk.act();
    expect(desk.screen()).toBe('sign-in');

    await desk.signIn('ops@example.com', 'secret');
    const enabled = await desk.enableTotp('operator-1');
    expect(enabled.status).toBe('enabled');
    await desk.signIn('ops@example.com', 'secret');
    expect(desk.screen()).toBe('totp');
    if (enabled.status !== 'enabled') {
      throw new Error('expected the second factor to turn on');
    }

    // The code is checked with Web Crypto HMAC-SHA-1, not hand-written crypto (XNU-76).
    const webHmac = async (key: Uint8Array<ArrayBuffer>, message: Uint8Array<ArrayBuffer>) => {
      const { subtle } = globalThis.crypto;
      const imported = await subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
      return new Uint8Array(await subtle.sign('HMAC', imported, message));
    };
    const code = await new TotpVerifier(webHmac).code(enabled.secret, now);
    await desk.signIn('ops@example.com', 'secret', code === '000000' ? '000001' : '000000');
    expect(desk.screen()).toBe('sign-in');
    await desk.signIn('ops@example.com', 'secret', code);
    expect(desk.screen()).toBe('home');
  });
});
