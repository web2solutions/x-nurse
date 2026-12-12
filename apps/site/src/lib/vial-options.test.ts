import { describe, expect, it } from 'bun:test';
import {
  concentrationMgPerMl, diluentChoices, startingWater, vialOptionsMg,
} from './vial-options';

describe('vialOptionsMg', () => {
  it('uses the sold masses and lets a free mass replace them in the concentration', () => {
    expect(vialOptionsMg('50, 100', '5 mg')).toEqual([50, 100]);
    expect(concentrationMgPerMl(50, 2)).toBe(25);
    expect(concentrationMgPerMl(75, 2)).toBe(37.5);
  });

  it('falls back to the single published presentation and to nothing', () => {
    expect(vialOptionsMg('', '5 mg')).toEqual([5]);
    expect(vialOptionsMg(null, '5 mg + 5 mg')).toEqual([5]);
    expect(vialOptionsMg(null, null)).toEqual([]);
    expect(vialOptionsMg(null, '120 cápsulas')).toEqual([]);
  });

  it('opens at 2 mL and offers every half millilitre up to 3', () => {
    expect(diluentChoices).toEqual([0.5, 1, 1.5, 2, 2.5, 3]);
    expect(startingWater(2.5)).toBe(2);
    expect(startingWater(5)).toBe(2);
    expect(startingWater(null)).toBe(2);
  });
});
