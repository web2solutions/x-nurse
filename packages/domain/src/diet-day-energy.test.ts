import { describe, expect, it } from 'bun:test';
import DietDayEnergy from './diet-day-energy';

describe('DietDayEnergy (029/FR-042)', () => {
  it('refuses the lowest and the highest day of the first catalog', () => {
    expect(new DietDayEnergy([379]).isFullDay()).toBe(false);
    expect(new DietDayEnergy([851]).isFullDay()).toBe(false);
  });

  it('accepts a day from exactly 1,200 kcal', () => {
    expect(new DietDayEnergy([600, 599]).isFullDay()).toBe(false);
    expect(new DietDayEnergy([600, 600]).isFullDay()).toBe(true);
  });

  it('refuses a day with an unknown dish, even when the others reach the floor', () => {
    expect(new DietDayEnergy([1300, null]).isFullDay()).toBe(false);
  });

  it('refuses a day without dishes', () => {
    expect(new DietDayEnergy([]).isFullDay()).toBe(false);
  });
});
