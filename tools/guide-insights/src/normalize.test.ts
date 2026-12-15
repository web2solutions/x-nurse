import { describe, expect, it } from 'bun:test';
import normalizeInsights from './normalize.ts';

describe('normalizeInsights', () => {
  it('strips null, undefined and empty strings, recursively', () => {
    expect(normalizeInsights({
      a: null,
      b: undefined,
      c: '',
      d: { e: null, f: 'kept' },
      g: [{ h: null }, { i: 1 }],
    })).toEqual({ d: { f: 'kept' }, g: [{ i: 1 }] });
  });

  it('drops empty arrays and empty objects, keeping zero and false', () => {
    expect(normalizeInsights({
      empty: [],
      nested: { also: { empty: [] } },
      zero: 0,
      off: false,
      half: 0.25,
    })).toEqual({ zero: 0, off: false, half: 0.25 });
  });

  it('returns undefined for a fully empty block', () => {
    expect(normalizeInsights({ a: null, b: [], c: { d: null } })).toBeUndefined();
    expect(normalizeInsights(null)).toBeUndefined();
    expect(normalizeInsights([])).toBeUndefined();
    expect(normalizeInsights('')).toBeUndefined();
  });

  it('keeps primitives as they are', () => {
    expect(normalizeInsights('texto')).toBe('texto');
    expect(normalizeInsights(4813)).toBe(4813);
    expect(normalizeInsights(true)).toBe(true);
  });
});
