import { describe, expect, it } from 'bun:test';
import GuideRecommendation from './guide-recommendation';

const draft = {
  textPt: 'O estudo relata menor tempo até o sono.',
  textEn: 'The study reports a shorter time to sleep.',
  populationPt: 'Adultos em um ensaio.',
  populationEn: 'Adults in one trial.',
  evidenceKindPt: 'Ensaio clínico.',
  evidenceKindEn: 'Clinical trial.',
  citationId: null,
};

describe('guide recommendation (005/FR-026)', () => {
  it('accepts a study report and refuses a personal instruction', () => {
    expect(GuideRecommendation.accept(draft).status).toBe('ok');
    expect(GuideRecommendation.accept({
      ...draft,
      textPt: 'Você deve tomar esta dose.',
    })).toEqual({ status: 'refused', reason: 'personal-instruction' });
  });

  it('links only a scientific publication with title, journal, year, and identifier', () => {
    expect(GuideRecommendation.publicationLinked({
      id: 'c1',
      citationClass: 'publication',
      title: 'Sleep trial',
      journal: 'Journal of Sleep',
      year: 2024,
      publicId: '10.0000/sleep',
    })).toBe(true);
    expect(GuideRecommendation.publicationLinked({
      id: 'c2',
      citationClass: 'community',
      title: 'Sleep trial',
      journal: 'Journal of Sleep',
      year: 2024,
      publicId: '10.0000/sleep',
    })).toBe(false);
    expect(GuideRecommendation.publicationLinked(null)).toBe(false);
    expect(GuideRecommendation.publicationLinked({
      id: 'c3',
      citationClass: 'pubmed',
      title: 'Sleep trial',
      journal: 'Journal of Sleep',
      year: 2024,
      publicId: '12345678',
    })).toBe(true);
    expect(GuideRecommendation.publicationLinked({
      id: 'c4',
      citationClass: 'publication',
      title: 'Sleep trial',
      journal: '',
      year: 2024,
      publicId: '10.0000/sleep',
    })).toBe(false);
  });

  it('refuses a blank field', () => {
    expect(GuideRecommendation.accept({ ...draft, populationEn: '  ' }))
      .toEqual({ status: 'refused', reason: 'incomplete' });
  });
});
