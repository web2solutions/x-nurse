import { describe, expect, it } from 'bun:test';
import {
  componentShares, cycleDose, readCalculation, saveCalculation, syringeMark,
} from './calculator-screen';

describe('calculator', () => {
  it('shows the 100-unit syringe mark and the same saved result on another device', () => {
    expect(syringeMark(5, 0.5)).toBe(10);
    expect(cycleDose('5 g')).toBe('5 g');
    expect(componentShares([
      { name: 'a', mass: 2 },
      { name: 'b', mass: 1 },
      { name: 'c', mass: 1 },
    ], 'a', 5).total).toBe(10);
    const saved = saveCalculation('account-1', 'morning', 10);
    const otherDevice = readCalculation([saved], 'account-1', 'morning');
    expect(otherDevice).toEqual(saved);
    expect(readCalculation([saved], 'account-2', 'morning')).toBeNull();
  });
});
