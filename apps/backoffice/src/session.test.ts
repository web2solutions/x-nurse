import { describe, expect, it } from 'vitest';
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
  });
});
