import { describe, expect, it } from 'bun:test';
import LocaleNegotiator from './locale-negotiator';

describe('LocaleNegotiator (005/FR-016)', () => {
  const negotiator = new LocaleNegotiator();

  it('follows the browser language for Portuguese', () => {
    expect(negotiator.negotiate('pt-BR,pt;q=0.9,en;q=0.8')).toBe('pt');
    expect(negotiator.negotiate('PT-br')).toBe('pt');
  });

  it('follows the browser language for English', () => {
    expect(negotiator.negotiate('en-US,en;q=0.5')).toBe('en');
    expect(negotiator.negotiate('EN')).toBe('en');
  });

  it('prefers the first supported language in header order', () => {
    expect(negotiator.negotiate('en;q=0.8,pt;q=0.9')).toBe('en');
    expect(negotiator.negotiate('fr,pt;q=0.7')).toBe('pt');
  });

  it('falls back to English when no listed language is supported', () => {
    expect(negotiator.negotiate('fr-FR,fr;q=0.9')).toBe('en');
    expect(negotiator.negotiate('*')).toBe('en');
  });

  it('falls back to English when the header is absent or empty', () => {
    expect(negotiator.negotiate(null)).toBe('en');
    expect(negotiator.negotiate('')).toBe('en');
  });
});
