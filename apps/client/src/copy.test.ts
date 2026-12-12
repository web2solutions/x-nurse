import { describe, expect, it } from 'bun:test';
import { locales } from '@x-nurse/i18n';
import { renderFlow } from './copy';

describe('languages', () => {
  it('walks the same sign-in flow in English and Portuguese', () => {
    const typed = 'Ana';
    const english = renderFlow('en', 'sign-in', typed);
    const portuguese = renderFlow('pt', 'sign-in', typed);

    expect(locales).toEqual(['en', 'pt']);
    expect(english).toContain('Sign in');
    expect(portuguese).toContain('Entrar');
    expect(english).not.toBe(portuguese);
    expect(english.endsWith(typed)).toBe(true);
    expect(portuguese.endsWith(typed)).toBe(true);
    expect(renderFlow('pt', 'confirm-email', typed)).toContain('Confirme seu e-mail');
    expect(renderFlow('en', 'home', typed)).toContain('Home');
    expect(renderFlow('pt', 'home', typed)).toContain('Início');
  });
});
