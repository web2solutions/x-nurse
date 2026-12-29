import { describe, expect, it } from 'bun:test';
import ComparisonPair from './comparison-pair';

describe('ComparisonPair (005/FR-007)', () => {
  it('builds the canonical alphabetical order from a reversed input', () => {
    expect(new ComparisonPair('beta', 'alpha').slugs()).toEqual(['alpha', 'beta']);
  });

  it('keeps an already canonical order', () => {
    expect(new ComparisonPair('alpha', 'beta').slugs()).toEqual(['alpha', 'beta']);
  });

  it('tells canonical order from reversed order', () => {
    expect(ComparisonPair.isCanonical('alpha', 'beta')).toBe(true);
    expect(ComparisonPair.isCanonical('beta', 'alpha')).toBe(false);
    expect(ComparisonPair.isCanonical('same', 'same')).toBe(true);
  });

  it('builds the shareable comparison address in canonical order', () => {
    expect(new ComparisonPair('beta', 'alpha').route()).toBe('alpha-vs-beta');
    expect(new ComparisonPair('alpha', 'beta').route()).toBe('alpha-vs-beta');
  });

  it('rejects comparing a product with itself (005 §10: same product shows not-found)', () => {
    expect(() => new ComparisonPair('same', 'same')).toThrow('a product cannot be compared with itself');
  });
});
