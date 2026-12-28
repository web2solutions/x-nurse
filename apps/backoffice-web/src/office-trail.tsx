import {
  createContext, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';

type TrailState = {
  labels: readonly string[] | null;
  setLabels: (labels: readonly string[] | null) => void;
};

const TrailContext = createContext<TrailState>({
  labels: null,
  setLabels: () => undefined,
});

/** Lets a sheet name its domain, subdomain, and record in the trail (009/AC-019.12). */
export function OfficeTrailProvider({ children }: { children: ReactNode }) {
  const [labels, setLabels] = useState<readonly string[] | null>(null);
  const value = useMemo(() => ({ labels, setLabels }), [labels]);
  return <TrailContext.Provider value={value}>{children}</TrailContext.Provider>;
}

export function useOfficeTrail(): readonly string[] | null {
  return useContext(TrailContext).labels;
}

/** Sets the trail while this screen is open, then clears it. */
export function useOfficeTrailLabel(label: string | readonly string[] | null): void {
  const { setLabels } = useContext(TrailContext);
  let key = '';
  if (typeof label === 'string') {
    key = label;
  } else if (label) {
    key = label.join('\u0001');
  }
  useEffect(() => {
    if (key === '') {
      setLabels(null);
      return () => setLabels(null);
    }
    setLabels(key.split('\u0001'));
    return () => setLabels(null);
  }, [key, setLabels]);
}
