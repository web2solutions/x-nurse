import { describe, expect, it } from 'bun:test';

import { flowKeys, flowText } from './screens';
import { locales } from './index';

describe('training notices (007/T-025, T-026, FR-014, NFR-005)', () => {
  it('labels the record and the suggestion as such, never as a prescription (AC-014.1)', () => {
    expect(flowText('en', 'trainingRecordNotice')).toBe(
      'This is your own record, not a prescription.',
    );
    expect(flowText('en', 'trainingSuggestionNotice')).toBe(
      'This is a suggestion, not a prescription.',
    );
    expect(flowText('en', 'trainingHistoryLabel')).toBe('History');
    expect(flowText('en', 'trainingSuggestionLabel')).toBe('Suggestion');
  });

  it('carries the same labels and notices in Portuguese (AC-014.1, NFR-005)', () => {
    expect(flowText('pt', 'trainingRecordNotice')).toBe(
      'Isto é o seu próprio registro, não uma prescrição.',
    );
    expect(flowText('pt', 'trainingSuggestionNotice')).toBe(
      'Isto é uma sugestão, não uma prescrição.',
    );
    expect(flowText('pt', 'trainingHistoryLabel')).toBe('Histórico');
    expect(flowText('pt', 'trainingSuggestionLabel')).toBe('Sugestão');
  });

  it('has every fixed training text in both languages (NFR-005)', () => {
    const trainingKeys = flowKeys.filter((key) => key.startsWith('training'));
    expect(trainingKeys.length).toBeGreaterThan(0);
    trainingKeys.forEach((key) => {
      locales.forEach((locale) => {
        expect(flowText(locale, key).trim().length).toBeGreaterThan(0);
      });
    });
  });
});
