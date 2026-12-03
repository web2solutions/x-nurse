import { describe, expect, it } from 'vitest';
import { readCalculation, saveCalculation, syringeMark } from './calculator-screen';

describe('calculator', () => {
  it('shows the 100-unit syringe mark and the same saved result on another device', () => {
    expect(syringeMark(5, 0.5)).toBe(10);
    const saved = saveCalculation('account-1', 'morning', 10);
    const otherDevice = readCalculation([saved], 'account-1', 'morning');
    expect(otherDevice).toEqual(saved);
    expect(readCalculation([saved], 'account-2', 'morning')).toBeNull();
  });
});
