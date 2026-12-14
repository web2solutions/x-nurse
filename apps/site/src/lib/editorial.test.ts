import { describe, expect, it } from 'bun:test';
import { searchTerms, type SiteTerm } from './editorial';

const terms: SiteTerm[] = [
  {
    id: 'reconstituicao', term: 'Reconstituição', text: 'Adicionar um diluente ao pó.', haystack: 'reconstituicao reconstitution adicionar um diluente ao po.',
  },
  {
    id: 'agua-bacteriostatica', term: 'Água bacteriostática', text: 'Água estéril com conservante.', haystack: 'agua bacteriostatica bacteriostatic water agua esteril com conservante.',
  },
  {
    id: 'meia-vida', term: 'Meia-vida', text: 'Tempo para cair pela metade.', haystack: 'meia vida half-life tempo para cair pela metade.',
  },
];

describe('glossary search over published terms (005/AC-010.1)', () => {
  it('returns every term for an empty search', () => {
    expect(searchTerms(terms, '')).toHaveLength(3);
    expect(searchTerms(terms, '   ')).toHaveLength(3);
  });

  it('matches name and text ignoring accents and case', () => {
    expect(searchTerms(terms, 'RECONSTITUICAO').map((t) => t.id)).toEqual(['reconstituicao']);
    expect(searchTerms(terms, 'meia vida').map((t) => t.id)).toEqual(['meia-vida']);
    expect(searchTerms(terms, 'zzz')).toEqual([]);
  });

  it('finds a term by its English text (AC-010.1: "bacteriostatic")', () => {
    expect(searchTerms(terms, 'bacteriostatic').map((t) => t.id)).toEqual(['agua-bacteriostatica']);
  });
});
