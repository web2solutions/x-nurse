import { describe, expect, it } from 'bun:test';
import CatalogPublication from './catalog-publication';

describe('catalog publication (005/FR-023, AC-023.1)', () => {
  const rule = new CatalogPublication();

  it('names the missing English summary of a Portuguese-only product', () => {
    expect(rule.missingTexts({ summary: { pt: 'Resumo' } })).toEqual(['summary.en']);
  });

  it('requires the summary in both languages and pairs every other text', () => {
    expect(rule.missingTexts({})).toEqual(['summary.pt', 'summary.en']);
    expect(rule.missingTexts({ summary: { pt: 'a', en: 'b' }, description: { en: 'c' } }))
      .toEqual(['description.pt']);
    expect(rule.missingTexts({ summary: { pt: 'a', en: ' ' } })).toEqual(['summary.en']);
    expect(rule.missingTexts({ summary: { pt: 'a', en: 'b' }, description: { pt: 'c', en: 'd' } }))
      .toEqual([]);
  });
});
