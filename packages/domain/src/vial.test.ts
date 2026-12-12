import { describe, expect, it } from 'bun:test';
import {
  liquidTotal,
  openReadyItem,
  productShelf,
  reconstituteVial,
  remainingFromEntries,
} from './vial';

describe('vial math', () => {
  it('reconstitutes 10 mg in 2 ml and keeps a zero-quantity history entry', () => {
    expect(reconstituteVial({
      totalMg: 10,
      volumeMl: 2,
      reconstitutedShelfDays: 60,
      localDay: '2026-11-29',
    })).toEqual({
      state: 'in use',
      concentration: '5 mg/ml',
      expiry: '2027-01-28',
      history: [{ quantity: 0 }],
    });
    expect(reconstituteVial({
      totalMg: 10,
      volumeMl: 0,
      reconstitutedShelfDays: 60,
      localDay: '2026-11-29',
    }).state).toBe('sealed');
  });

  it('uses the reconstituted shelf for a ready item and multiplies a liquid', () => {
    const sealed = openReadyItem({
      reconstitutedShelfDays: 60,
      localDay: '2026-11-29',
      opened: false,
    });
    expect(sealed).toEqual({
      expiry: '2027-01-28',
      state: 'sealed',
      asksReconstitution: false,
    });
    expect(openReadyItem({
      reconstitutedShelfDays: 60,
      localDay: '2026-11-29',
      opened: true,
    }).state).toBe('in use');
    expect(liquidTotal(5, 2)).toEqual({ total: 10, asksReconstitution: false });
    expect(productShelf({
      sealedDays: 365,
      reconstitutedDays: 60,
      halfLife: '7 d',
    })).toEqual({ sealedDays: 365, reconstitutedDays: 60, halfLife: '7 d' });
    expect(remainingFromEntries(10, [{ quantity: 0.4 }, { quantity: 0.6 }])).toBe(9);
  });
});
