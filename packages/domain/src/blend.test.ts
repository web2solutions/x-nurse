import { describe, expect, it } from 'vitest';
import { blendModes, blendShares, shownDose } from './blend';

describe('blend', () => {
  it('shows the cycle dose and each component share', () => {
    expect(blendModes).toEqual(['proportional', 'free']);
    expect(shownDose('5 g')).toBe('5 g');
    expect(blendShares([
      { name: 'a', mass: 2 },
      { name: 'b', mass: 1 },
      { name: 'c', mass: 1 },
    ], 'a', 5)).toEqual({
      perDose: [
        { name: 'a', quantity: 5 },
        { name: 'b', quantity: 2.5 },
        { name: 'c', quantity: 2.5 },
      ],
      total: 10,
    });
    expect(blendShares([{ name: 'a', mass: 1 }], 'missing', 5).total).toBe(0);
  });
});
