import { describe, expect, it } from 'bun:test';

import { flowKeys, flowText, locales } from './index';

describe('nutrition notices (008/FR-017, NFR-005, T-031)', () => {
  it('AC-017.1: the target and body fat are labeled as calculations in both languages', () => {
    locales.forEach((locale) => {
      const label = flowText(locale, 'nutritionCalculationLabel');
      const notice = flowText(locale, 'nutritionCalculationNotice');
      expect(label).toMatch(/c[aá]lcul/i);
      expect(notice).toMatch(/c[aá]lcul/i);
    });
  });

  it('AC-017.1: nothing labels them as a prescription', () => {
    locales.forEach((locale) => {
      const label = flowText(locale, 'nutritionCalculationLabel');
      const notice = flowText(locale, 'nutritionCalculationNotice');
      expect(label).not.toMatch(/prescri/i);
      expect(notice).not.toMatch(/prescri/i);
    });
  });

  it('NFR-005: every fixed nutrition text exists in English and in Portuguese', () => {
    locales.forEach((locale) => {
      flowKeys.forEach((key) => {
        expect(flowText(locale, key).trim().length).toBeGreaterThan(0);
      });
    });
    expect(flowText('en', 'nutritionCalculationLabel')).not.toBe(flowText('pt', 'nutritionCalculationLabel'));
  });
});
