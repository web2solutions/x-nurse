import { describe, expect, it } from 'bun:test';

import Portion, { OUNCE_GRAMS, POUND_GRAMS } from './portion';

describe('Portion (008/FR-002, T-003)', () => {
  const measured = { sizeGrams: 30, markedDefault: false };
  const missing = { sizeGrams: null, markedDefault: false };
  const defaulted = { sizeGrams: 100, markedDefault: true };

  it('AC-002.1: converts 2 oz to 56.699 g', () => {
    expect(OUNCE_GRAMS).toBe(28.349523125);
    expect(POUND_GRAMS).toBe(453.59237);
    const result = Portion.toGrams(2, 'oz', missing);
    expect(result).toEqual({ ok: true, grams: 56.699 });
  });

  it('converts pounds and keeps grams at three decimal places', () => {
    const result = Portion.toGrams(0.5, 'lb', missing);
    expect(result).toEqual({ ok: true, grams: 226.796 });
    expect(Portion.toGrams(50, 'g', missing)).toEqual({ ok: true, grams: 50 });
  });

  it('AC-002.2: refuses a scoop while the serving is the marked default', () => {
    const result = Portion.toGrams(1, 'scoop', defaulted);
    expect(result).toEqual({ ok: false, reason: 'serving-default' });
  });

  it('AC-002.2: allows a mass entry while the serving is the marked default', () => {
    expect(Portion.toGrams(50, 'g', defaulted)).toEqual({ ok: true, grams: 50 });
  });

  it('refuses a scoop or a unit while the serving size is missing', () => {
    expect(Portion.toGrams(1, 'scoop', missing)).toEqual({ ok: false, reason: 'serving-missing' });
    expect(Portion.toGrams(2, 'unit', missing)).toEqual({ ok: false, reason: 'serving-missing' });
  });

  it('converts a measured scoop or unit through the serving size', () => {
    expect(Portion.toGrams(2, 'scoop', measured)).toEqual({ ok: true, grams: 60 });
    expect(Portion.toGrams(3, 'unit', measured)).toEqual({ ok: true, grams: 90 });
  });

  it('refuses a quantity that is not positive', () => {
    expect(Portion.toGrams(0, 'g', missing)).toEqual({ ok: false, reason: 'invalid-quantity' });
    expect(Portion.toGrams(-1, 'oz', missing)).toEqual({ ok: false, reason: 'invalid-quantity' });
  });
});
