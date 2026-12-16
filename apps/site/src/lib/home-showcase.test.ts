import { describe, expect, it } from 'bun:test';
import type { Product } from '@x-nurse/contracts';
import HomeShowcase from './home-showcase';

const product = (name: string, over: {
  type?: string; facts?: object; index?: object | null;
} = {}) => ({
  id: name, name, type: over.type ?? 'peptide', facts: over.facts ?? {}, profile: {}, index: over.index,
} as Product);

const names = (products: Product[]) => products.map(({ name }) => name);

describe('HomeShowcase (005/FR-027)', () => {
  it('puts the most complete record first and breaks a tie by name', () => {
    const showcase = new HomeShowcase([
      product('Beta'), product('Alfa'), product('Cheia', { facts: { halfLife: '2 h', primaryRoute: 'oral' } }),
    ]);
    expect(names(showcase.top(3))).toEqual(['Cheia', 'Alfa', 'Beta']);
    expect(names(showcase.top(1))).toEqual(['Cheia']);
  });

  it('keeps to the asked catalog', () => {
    const showcase = new HomeShowcase([product('P'), product('S', { type: 'steroid' })]);
    expect(names(showcase.top(5, 'steroid'))).toEqual(['S']);
    expect(showcase.top(5, 'SARM')).toEqual([]);
  });

  it('opens the longest drawable sequence among the most complete records', () => {
    const showcase = new HomeShowcase([
      product('Curta', { index: { sequence: 'GHK' } }),
      product('Longa', { index: { sequence: 'GHKGHKGHK' } }),
      product('Imensa', { index: { sequence: 'G'.repeat(41) } }),
      product('Sem', { index: null }),
    ]);
    expect(showcase.sheet()?.name).toBe('Longa');
  });

  it('opens no sheet when no published entry has a sequence', () => {
    expect(new HomeShowcase([product('Sem')]).sheet()).toBeUndefined();
    expect(new HomeShowcase([]).sheet()).toBeUndefined();
  });
});
