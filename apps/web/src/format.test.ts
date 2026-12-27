import {
  beforeEach, describe, expect, it,
} from 'bun:test';
import {
  EnglishFormat, FormatLocale, formatDate, formatDay, formatKg, formatNumber, formatNutrient,
} from './format';

describe('pt-BR formatting (011/FR-002)', () => {
  beforeEach(() => {
    FormatLocale.set('pt');
  });

  it('writes numbers and weights with a comma', () => {
    expect(formatNumber(1359)).toBe('1.359,0');
    expect(formatNumber(130, 0)).toBe('130');
    expect(formatKg(45.1)).toBe('45,1 kg');
  });

  it('never shows a small nutrient as zero (011/AC-001.1)', () => {
    expect([0.002, 0.06, 1.25, 0].map(formatNutrient)).toEqual(['0,002', '0,06', '1,3', '0,0']);
  });

  it('writes a day as the member reads it and leaves other text alone', () => {
    expect(formatDay('2026-12-19')).toBe('19/12/2026');
    expect(formatDay('sem data')).toBe('sem data');
  });
});

describe('English formatting (decision 0027)', () => {
  beforeEach(() => {
    FormatLocale.set('en');
  });

  it('uses a point and keeps whole hours short', () => {
    expect(EnglishFormat.number(1359)).toBe('1,359.0');
    expect(EnglishFormat.kg(45.1)).toBe('45.1 kg');
    expect([7.5, 8].map((value) => EnglishFormat.hours(value))).toEqual(['7.5', '8']);
  });

  it('names the month, so a day is never read as another', () => {
    expect(EnglishFormat.day('2026-03-04')).toBe('4 Mar 2026');
    expect(EnglishFormat.date(new Date(2026, 2, 4, 23, 59))).toBe('4 Mar 2026');
    expect(EnglishFormat.moment(new Date(2026, 2, 4, 9, 5))).toContain('09:05');
  });

  it('029/FR-003 writes the day of a moment as the member reads it', () => {
    expect(formatDate(new Date(2026, 11, 4, 23, 59))).toBe('4 Dec 2026');
  });
});
