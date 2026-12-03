import { describe, expect, it } from 'vitest';
import { openHousehold } from './household';
import { appRoutes } from './routes';
import { renderShell } from './shell';

describe('household screens', () => {
  it('signs in and runs every route', async () => {
    expect(renderShell('/home')).toContain('data-screen="/home"');
    const session = openHousehold('/checkout');
    expect(session.html().includes('checkout')).toBe(false);
    expect(session.html()).toContain('data-screen="/sign-in"');
    await session.act('name');
    expect(session.html()).toContain('Ana');
    await session.act('locale');
    expect(session.html()).toContain('Entrar');
    await session.act('locale');
    expect(session.html()).toContain('Sign in');
    await session.act('register');
    expect(session.html()).toContain('Confirm your email');
    await session.act('confirm');
    await session.act('sign-in');
    expect(session.html()).toContain('Home');
    await session.act('sign-out');
    expect(session.html()).toContain('Sign in');
    await session.act('google');
    expect(session.html()).toContain('Home');
    await session.act('ignored');
    expect(session.html()).toContain('ignored');

    await appRoutes.reduce(async (previous, route) => {
      await previous;
      await session.act(`go:${route}`);
      expect(session.html()).toContain(`data-screen="${route}"`);
      await session.act('run');
    }, Promise.resolve());

    expect(session.html()).toContain('revoked');
  });
});
