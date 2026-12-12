import { describe, expect, it } from 'bun:test';
import { Blend, blendModes } from './blend';

describe('blend', () => {
  it('shows the cycle dose and each component share', () => {
    expect(blendModes).toEqual(['proportional', 'free']);
    expect(Blend.shownDose('5 g')).toBe('5 g');
    expect(new Blend([
      { name: 'a', mass: 2 },
      { name: 'b', mass: 1 },
      { name: 'c', mass: 1 },
    ]).shares('a', 5)).toEqual({
      perDose: [
        { name: 'a', quantity: 5 },
        { name: 'b', quantity: 2.5 },
        { name: 'c', quantity: 2.5 },
      ],
      total: 10,
    });
    expect(new Blend([{ name: 'a', mass: 1 }]).shares('missing', 5).total).toBe(0);
  });
});
