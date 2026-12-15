import { cache } from 'react';
import type { ComparisonPairView, EditorialFieldValues } from '@x-nurse/contracts';
import { catalog } from './catalog';

/**
 * The public editorial reads of 005/FR-009, FR-010, FR-012 and 003/FR-025, FR-026 (XNU-154):
 * the site renders only the published snapshots of `/v1/public/editorial/:kind`, so a draft,
 * a restore, or a scheduled news item never leaks onto a page. Every read rides the tagged
 * data cache of catalog.ts (`editorial:<kind>`), refreshed by the publish confirmation
 * (005/FR-019). Portuguese first, English as the fallback — publishing refuses a text that
 * exists in one language only (FR-023), so the fallback only covers legacy imports.
 */

const text = (fields: EditorialFieldValues, pt: string, en: string): string => {
  const value = fields[pt] ?? fields[en];
  return typeof value === 'string' ? value.trim() : '';
};

const ids = (fields: EditorialFieldValues, name: string): string[] => {
  const value = fields[name];
  return Array.isArray(value) ? value : [];
};

/** A published glossary term as the glossary page and the search index render it. */
export type SiteTerm = {
  /** The published slug; also the anchor of the term on `/glossario`. */
  id: string;
  term: string;
  text: string;
  /** Accent-folded haystack of both languages, so "bacteriostatic" finds "bacteriostática". */
  haystack: string;
};

/** A published guide article (005/FR-009). */
export type SiteArticle = {
  slug: string;
  title: string;
  summary: string;
  body: string;
  date: string;
  /** Product ids the article relates to; resolved against the public catalog on render. */
  relatedProducts: string[];
};

/** A published news item of the public feed (005/FR-012). */
export type SiteNews = {
  slug: string;
  title: string;
  summary: string;
  source: string;
  destination: string;
  date: string;
};

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/[-‐–]/gu, ' ').toLowerCase();

/** The published terms, alphabetical (005/FR-010); an unreachable API reads as none. */
export const publishedTerms = cache(async (): Promise<SiteTerm[]> => {
  const entries = await catalog.publicEditorial('term').catch(() => []);
  return entries
    .map((entry) => {
      const termPt = typeof entry.fields.termPt === 'string' ? entry.fields.termPt : '';
      const termEn = typeof entry.fields.termEn === 'string' ? entry.fields.termEn : '';
      const definitionPt = typeof entry.fields.definitionPt === 'string' ? entry.fields.definitionPt : '';
      const definitionEn = typeof entry.fields.definitionEn === 'string' ? entry.fields.definitionEn : '';
      return {
        id: entry.slug,
        term: text(entry.fields, 'termPt', 'termEn'),
        text: text(entry.fields, 'definitionPt', 'definitionEn'),
        haystack: fold(`${termPt} ${termEn} ${definitionPt} ${definitionEn}`),
      };
    })
    .filter((term) => term.term !== '')
    .sort((left, right) => left.term.localeCompare(right.term, 'pt-BR'));
});

/** The published guide articles, newest first (005/FR-009); an unreachable API reads as none. */
export const publishedArticles = cache(async (): Promise<SiteArticle[]> => {
  const entries = await catalog.publicEditorial('article').catch(() => []);
  return entries
    .map((entry) => ({
      slug: entry.slug,
      title: text(entry.fields, 'titlePt', 'titleEn'),
      summary: text(entry.fields, 'summaryPt', 'summaryEn'),
      body: text(entry.fields, 'bodyPt', 'bodyEn'),
      date: text(entry.fields, 'articleDate', 'articleDate') || entry.visibleFrom.slice(0, 10),
      relatedProducts: ids(entry.fields, 'relatedProducts'),
    }))
    .filter((article) => article.title !== '')
    .sort((left, right) => right.date.localeCompare(left.date));
});

/** The published news, newest first (005/FR-012); an unreachable API reads as none. */
export const publishedNews = cache(async (): Promise<SiteNews[]> => {
  const entries = await catalog.publicEditorial('news').catch(() => []);
  return entries
    .map((entry) => ({
      slug: entry.slug,
      title: text(entry.fields, 'titlePt', 'titleEn'),
      summary: text(entry.fields, 'summaryPt', 'summaryEn'),
      source: typeof entry.fields.source === 'string' ? entry.fields.source : '',
      destination: typeof entry.fields.destination === 'string' ? entry.fields.destination : '',
      date: text(entry.fields, 'newsDate', 'newsDate') || entry.visibleFrom.slice(0, 10),
    }))
    .filter((item) => item.title !== '')
    .sort((left, right) => right.date.localeCompare(left.date));
});

/** Terms whose name or text contains the search, ignoring accents; all for an empty search. */
export function searchTerms(terms: SiteTerm[], query: string): SiteTerm[] {
  const needle = fold(query.trim());
  if (!needle) return terms;
  return terms.filter((term) => term.haystack.includes(needle));
}

/**
 * The curated comparison pairs of a product category (005/FR-008, up to six). The category
 * slug comes from the catalog address; an unreachable API or a category without pairs reads
 * as no suggestion.
 */
export async function suggestedPairs(categorySlug: string): Promise<ComparisonPairView[]> {
  return catalog.publicPairs(categorySlug).catch(() => [] as ComparisonPairView[]);
}
