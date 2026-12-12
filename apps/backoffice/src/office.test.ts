import { describe, expect, it } from 'bun:test';
import { openOffice } from './office';
import { renderBackoffice } from './index';

describe('backoffice desk', () => {
  it('signs in and runs the desk', async () => {
    expect(renderBackoffice()).toContain('Sign in');
    const office = openOffice();
    expect(office.html()).toContain('Sign in');
    expect(office.html()).toContain('data-screen="sign-in"');
    await office.act('sign-in');
    expect(office.html()).toContain('data-screen="home"');
    await office.act('sign-in');
    expect(office.html()).toContain('Home');
    await office.act('run');
    expect(office.html()).toContain('last_super_admin');
    expect(office.html()).toContain('Início');
    await office.act('ignored');
    expect(office.html()).toContain('ignored');
  });
});
