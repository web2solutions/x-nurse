'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Locale } from '@x-nurse/i18n';
import type { SearchRecord } from '../lib/search';
import SiteLocale from '../lib/site-locale';
import { useSiteLocale } from './site-locale-provider';

export type SearchIndex = {
  records: SearchRecord[];
  status: 'waiting' | 'ready' | 'failed';
  /** Reads the index, when nothing has read it yet. A failed read is tried again. */
  load: () => void;
};

const indexes = new Map<Locale, Promise<SearchRecord[]>>();

/** One read for each page, shared by its search fields. The index is in the page language. */
function readIndex(locale: Locale): Promise<SearchRecord[]> {
  const known = indexes.get(locale);
  if (known) return known;
  const index = fetch(SiteLocale.searchIndex(locale)).then(async (answer) => {
    if (!answer.ok) throw new Error(`search index answered ${answer.status}`);
    return await answer.json() as SearchRecord[];
  }).catch((error: unknown) => {
    indexes.delete(locale);
    throw error;
  });
  indexes.set(locale, index);
  return index;
}

/** The index of the search. It is read when a visitor opens the search, or at once. */
export function useSearchIndex(atOnce = false): SearchIndex {
  const locale = useSiteLocale();
  const [state, setState] = useState<Pick<SearchIndex, 'records' | 'status'>>({
    records: [], status: 'waiting',
  });
  const load = useCallback(() => {
    readIndex(locale).then(
      (records) => setState({ records, status: 'ready' }),
      () => setState({ records: [], status: 'failed' }),
    );
  }, [locale]);
  useEffect(() => {
    if (atOnce) load();
  }, [atOnce, load]);
  return { ...state, load };
}
