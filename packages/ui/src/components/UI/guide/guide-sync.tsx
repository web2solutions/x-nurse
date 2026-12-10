'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

type PhaseState = { phase: number; setPhase: (phase: number) => void };

const PhaseContext = createContext<PhaseState | null>(null);

/**
 * Shares the reader's selected protocol phase between the dose matrix, the spectrum and the
 * cycle strip. It never reaches the reconstitution calculator (009/AC-010.1).
 */
export function GuideSyncProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState(0);
  return <PhaseContext.Provider value={{ phase, setPhase }}>{children}</PhaseContext.Provider>;
}

/** Selected phase; a widget outside the provider keeps its own local selection. */
export function usePhase(): PhaseState {
  const shared = useContext(PhaseContext);
  const [phase, setPhase] = useState(0);
  return shared ?? { phase, setPhase };
}
