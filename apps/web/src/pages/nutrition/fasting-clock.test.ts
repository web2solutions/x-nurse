import { describe, expect, test } from 'bun:test';
import type { DietPageView } from '@x-nurse/contracts';
import { hourText, mealHours } from './diet-text';
import { hourAt, startAfter } from './fasting-clock';

describe('029/FR-045 the eating window on the clock', () => {
  test('reads the hour under the pointer', () => {
    expect(hourAt(120, 10)).toBeCloseTo(0);
    expect(hourAt(230, 120)).toBeCloseTo(6);
    expect(hourAt(120, 230)).toBeCloseTo(12);
    expect(hourAt(10, 120)).toBeCloseTo(18);
  });

  test('keeps the window in the day, and does not jump over midnight', () => {
    expect(startAfter(12, 13.4, 4)).toBe(9);
    expect(startAfter(2, 1, 4)).toBe(0);
    expect(startAfter(14, 23.8, 4)).toBe(16);
    expect(startAfter(16, 0.2, 4)).toBe(16);
  });

  test('moves the meals with the window on the screen, half hours included', () => {
    const menus = [['breakfast', '12:00'], ['dessert', '18:30']]
      .map(([occasion, serveAt]) => ({ occasion, serveAt })) as DietPageView['menus'];
    const hours = mealHours(menus, 10);
    expect([...hours].map(([occasion, hour]) => [occasion, hourText(hour)]))
      .toEqual([['breakfast', '10:00'], ['dessert', '16:30']]);
    expect(mealHours([{ occasion: 'meal', serveAt: null }] as DietPageView['menus'], 10).size).toBe(0);
  });
});
