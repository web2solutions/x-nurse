'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * What the browser asks for one item only when it is wanted, and never twice for the same one.
 * `read` answers null when the item is gone. Keep the identity of `read` and of `sent`.
 */
export function useOnDemand<T>(
  id: string | undefined,
  read: (id: string) => Promise<T | null>,
  sent: Record<string, T>,
) {
  const [known, setKnown] = useState(sent);
  const [failed, setFailed] = useState<string | null>(null);
  const value = id === undefined ? undefined : known[id] ?? sent[id];
  const load = useCallback(async (wanted: string) => {
    setFailed(null);
    try {
      const own = await read(wanted);
      if (own === null) setFailed(wanted);
      else setKnown((before) => ({ ...before, [wanted]: own }));
    } catch {
      setFailed(wanted);
    }
  }, [read]);
  const missing = value === undefined ? id : undefined;
  useEffect(() => {
    if (missing) load(missing);
  }, [missing, load]);
  return {
    value,
    failed: failed !== null && failed === id && !value,
    retry: () => { if (id) load(id); },
  };
}
