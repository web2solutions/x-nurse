import { describe, expect, it } from 'bun:test';
import { renderDesk } from './copy';

describe('backoffice copy', () => {
  it('renders one flow in English and Portuguese and keeps typed text', () => {
    expect(renderDesk('en', 'signIn', 'Ana')).toBe('Sign in Ana');
    expect(renderDesk('pt', 'signIn', 'Ana')).toBe('Entrar Ana');
    expect(renderDesk('pt', 'home', '')).toBe('Início');
  });
});
