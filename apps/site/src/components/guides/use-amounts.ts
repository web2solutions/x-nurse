'use client';

import { useCallback, useEffect, useState } from 'react';
import { browserApi } from '../../lib/browser-api';
import { micronutrientsOf, type Micronutrients } from '../../lib/daily-reference';

/**
 * Vitamins and minerals of the food on the plate. The browser asks for one food when it is chosen,
 * and never asks twice for the same one.
 */
export function useAmounts(id: string | undefined, sent: Record<string, Micronutrients>) {
  const [known, setKnown] = useState(sent);
  const [failed, setFailed] = useState<string | null>(null);
  const amounts = id === undefined ? undefined : known[id] ?? sent[id];
  const load = useCallback(async (wanted: string) => {
    setFailed(null);
    try {
      const page = await browserApi.publicFoodPage(wanted);
      if (!page) setFailed(wanted);
      else setKnown((before) => ({ ...before, [wanted]: micronutrientsOf(page.fields) }));
    } catch {
      setFailed(wanted);
    }
  }, []);
  const missing = amounts === undefined ? id : undefined;
  useEffect(() => {
    if (missing) load(missing);
  }, [missing, load]);
  return {
    amounts,
    failed: failed !== null && failed === id && !amounts,
    retry: () => { if (id) load(id); },
  };
}
