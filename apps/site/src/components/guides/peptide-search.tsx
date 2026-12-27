'use client';

import { useRouter } from 'next/navigation';
import type { CatalogQuery } from '../../lib/catalog-query';
import {
  peptideHref, peptideParams, suggestPeptides, type PeptideSuggestion,
} from '../../lib/peptide-list';
import { ListSearch } from './list-search';

/** The search of the peptide list (005/AC-029.7). A chosen peptide goes in focus. */
export function PeptideSearch({ query, asked = '', peptides }: {
  query: CatalogQuery; asked?: string; peptides: PeptideSuggestion[];
}) {
  const router = useRouter();
  const go = (href: string) => router.push(href, { scroll: false });
  return (
    <ListSearch
      action="/peptideos"
      noun="peptídeo"
      example="BPC-157"
      value={query.q}
      hidden={peptideParams({ ...query, q: '' }, asked)}
      suggest={(text) => suggestPeptides(peptides, text)}
      onChoose={(item) => go(peptideHref(query, { item }, asked))}
      onText={(q) => go(peptideHref(query, { q }, asked))}
      compact
    />
  );
}
