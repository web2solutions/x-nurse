import { describe, expect, it } from 'bun:test';
import CatalogPublication, { productTextKinds } from './catalog-publication';

describe('catalog publication (003/FR-007, 005/FR-023, AC-023.1)', () => {
  const rule = new CatalogPublication();

  it('003/AC-006.1 names a missing type at publication even with bilingual text', () => {
    const texts = { summary: { pt: 'Resumo', en: 'Summary' } };
    expect(rule.missingFields({ type: null, texts })).toEqual(['type']);
    expect(rule.missingFields({ type: '  ', texts })).toEqual(['type']);
    expect(rule.missingFields({ type: 'peptide', texts })).toEqual([]);
  });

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

  it('names the missing language of a guide section written in one language only (AC-007.1)', () => {
    expect(rule.missingTexts({
      summary: { pt: 'a', en: 'b' },
      mechanism: { pt: 'Mecanismo' },
    })).toEqual(['mechanism.en']);
    expect(rule.missingTexts({
      summary: { pt: 'a', en: 'b' },
      mechanism: { en: 'Mechanism' },
    })).toEqual(['mechanism.pt']);
    expect(rule.missingTexts({
      summary: { pt: 'a', en: 'b' },
      mechanism: { pt: 'Mecanismo', en: 'Mechanism' },
      benefits: { pt: 'Benefícios', en: 'Benefits' },
    })).toEqual([]);
  });

  it('names missing shelf-life days when the text has no days (003/AC-006.2)', () => {
    expect(CatalogPublication.missingShelfLifeDays({
      sealedText: '24 months',
      sealedDays: null,
      reconstitutedText: null,
      reconstitutedDays: null,
    })).toEqual(['sealedShelfDays']);
    expect(CatalogPublication.missingShelfLifeDays({
      sealedText: '24 months',
      sealedDays: 730,
      reconstitutedText: '28 days',
      reconstitutedDays: 28,
    })).toEqual([]);
    expect(CatalogPublication.missingShelfLifeDays({
      sealedText: null,
      sealedDays: null,
      reconstitutedText: '28 days',
      reconstitutedDays: null,
    })).toEqual(['reconstitutedShelfDays']);
  });

  it('covers every product guide text of the catalog model (006 §8)', () => {
    expect(productTextKinds).toEqual([
      'summary',
      'description',
      'mechanism',
      'usageOverview',
      'usageProtocol',
      'dosingByObjective',
      'dosingProtocol',
      'titrationProtocol',
      'cycleInfo',
      'benefits',
      'risks',
      'contraindications',
      'timeline',
      'expectationTimeline',
      'applicationTechnique',
      'administrationSteps',
      'storageInstructions',
      'importantNotes',
      'combinations',
      'stacks',
      'faq',
      'reconstitutionSteps',
      'requiredMaterials',
      'drugInteractions',
      'foodTiming',
      'consensus',
    ]);
  });
});
