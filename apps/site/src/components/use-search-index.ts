'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SearchRecord } from '../lib/search';

export type SearchIndex = {
  records: SearchRecord[];
  status: 'waiting' | 'ready' | 'failed';
  /** Reads the index, when nothing has read it yet. A failed read is tried again. */
  load: () => void;
};

let index: Promise<SearchRecord[]> | null = null;

/** One read for each page, shared by its search fields. */
function readIndex(): Promise<SearchRecord[]> {
  index ??= fetch('/busca.json').then(async (answer) => {
    if (!answer.ok) throw new Error(`search index answered ${answer.status}`);
    return await answer.json() as SearchRecord[];
  }).catch((error: unknown) => {
    index = null;
    throw error;
  });
  return index;
}

/** The index of the search. It is read when a visitor opens the search, or at once. */
export function useSearchIndex(atOnce = false): SearchIndex {
  const [state, setState] = useState<Pick<SearchIndex, 'records' | 'status'>>({
    records: [], status: 'waiting',
  });
  const load = useCallback(() => {
    readIndex().then(
      (records) => setState({ records, status: 'ready' }),
      () => setState({ records: [], status: 'failed' }),
    );
  }, []);
  useEffect(() => {
    if (atOnce) load();
  }, [atOnce, load]);
  return { ...state, load };
}
