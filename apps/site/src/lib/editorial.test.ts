import {
  describe, expect, it, mock,
} from 'bun:test';
import type { ComparisonPairView, PublicEntryView } from '@x-nurse/contracts';

// The readers are wrapped in React `cache`, so each one answers once per process: every
// reader gets its own dataset and its own test. The catalog module is mocked below, before
// the editorial module loads.
const state: { entries: PublicEntryView[]; pairs: ComparisonPairView[]; failPairs: boolean } = {
  entries: [], pairs: [], failPairs: false,
};

mock.module('./catalog', () => ({
  catalog: {
    publicEditorial: async () => state.entries,
    publicPairs: async () => {
      if (state.failPairs) {
        throw new Error('down');
      }
      return state.pairs;
    },
  },
}));

const {
  publishedArticles, publishedNews, publishedTerms, searchTerms, suggestedPairs,
} = await import('./editorial');
type SiteTerm = Awaited<ReturnType<typeof publishedTerms>>[number];

const entry = (slug: string, fields: PublicEntryView['fields'], visibleFrom = '2026-12-01T00:00:00Z'): PublicEntryView => ({
  slug, version: 1, visibleFrom, fields,
});

describe('publishedTerms (005/FR-010)', () => {
  it('maps Portuguese first with the English fallback and drops the empty ones', async () => {
    state.entries = [
      entry('b', {
        termPt: 'Meia-vida', termEn: 'Half-life', definitionPt: 'Tempo.', definitionEn: 'Time.',
      }),
      entry('a', {
        termPt: 'Água bacteriostática', termEn: 'Bacteriostatic water', definitionPt: null, definitionEn: 'Sterile.',
      }),
      entry('legacy', { termEn: 'Legacy only', definitionEn: 'Old import.' }),
      entry('empty', { definitionPt: 'Sem título.' }),
    ];
    const terms = await publishedTerms();
    expect(terms.map((term) => term.id)).toEqual(['a', 'legacy', 'b']);
    expect(terms[0]).toMatchObject({ term: 'Água bacteriostática', text: 'Sterile.' });
    expect(terms[1]).toMatchObject({ term: 'Legacy only', text: 'Old import.' });
    expect(terms[2].haystack).toContain('half life');
  });
});

describe('publishedArticles (005/FR-009)', () => {
  it('maps the fields, keeps related product ids, and sorts newest first', async () => {
    state.entries = [
      entry('old', {
        categoryId: 'c1', titlePt: 'Antigo', summaryPt: 'Resumo.', bodyPt: 'Corpo.', articleDate: '2026-11-01', relatedProducts: ['p1', 'p2'],
      }),
      entry('new', {
        titlePt: 'Novo', titleEn: 'New', summaryPt: 'Resumo novo.', bodyPt: 'Corpo novo.', articleDate: '2026-12-10', relatedProducts: 'nope',
      }),
      entry('dateless', { titlePt: 'Sem data', summaryPt: 'R.', bodyPt: 'C.' }),
      entry('empty', { bodyPt: 'Sem título.' }),
    ];
    const articles = await publishedArticles();
    expect(articles.map((article) => article.slug)).toEqual(['new', 'dateless', 'old']);
    expect(articles[0]).toMatchObject({ title: 'Novo', relatedProducts: [] });
    expect(articles[2].relatedProducts).toEqual(['p1', 'p2']);
    expect(articles[1].date).toBe('2026-12-01');
  });
});

describe('publishedNews (005/FR-012)', () => {
  it('maps the feed fields and sorts newest first', async () => {
    state.entries = [
      entry('older', {
        titlePt: 'Antiga', summaryPt: 'Resumo.', source: 'Agência', destination: 'https://a.example', newsDate: '2026-12-01',
      }),
      entry('newer', {
        titlePt: 'Recente', summaryPt: 'Resumo novo.', source: ['Agência'], destination: 'https://b.example', newsDate: '2026-12-12',
      }),
      entry('empty', { summaryPt: 'Sem título.' }),
    ];
    const news = await publishedNews();
    expect(news.map((item) => item.slug)).toEqual(['newer', 'older']);
    expect(news[0]).toMatchObject({ title: 'Recente', source: '', destination: 'https://b.example' });
    expect(news[1]).toMatchObject({ source: 'Agência', date: '2026-12-01' });
  });
});

describe('suggestedPairs (005/FR-008)', () => {
  const pair: ComparisonPairView = {
    id: 'pair1',
    categoryId: 'cat1',
    first: { id: 'p1', slug: 'alfa', name: 'Alfa' },
    second: { id: 'p2', slug: 'beta', name: 'Beta' },
    createdAt: '2026-12-01T00:00:00Z',
  };

  it('returns the pairs of the category and reads an unreachable API as none', async () => {
    state.pairs = [pair];
    expect(await suggestedPairs('cat')).toEqual([pair]);
    state.failPairs = true;
    expect(await suggestedPairs('cat')).toEqual([]);
  });
});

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
