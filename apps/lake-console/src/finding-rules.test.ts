import { describe, expect, test } from 'bun:test';
import FindingRules from './finding-rules';

describe('039/FR-032 finding rules', () => {
  test('039/AC-032.1 a glycemic index of 138 is outside 0 to 100', () => {
    expect(FindingRules.giOutOfRange({
      field: 'glycemic_index', value: '138', target_lang: '',
    })).toBe(true);
    expect(FindingRules.giOutOfRange({
      field: 'glycemic_index', value: '51', target_lang: '',
    })).toBe(false);
  });

  test('039/AC-032.4 a translation that repeats the same word three times is marked', () => {
    expect(FindingRules.translationRepeat('fly fly fly')).toBe(true);
    expect(FindingRules.translationRepeat('fique em pe')).toBe(false);
  });
});
