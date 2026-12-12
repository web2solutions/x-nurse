'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

type PhaseState = { phase: number; setPhase: (phase: number) => void };

/** The vial, diluent and dose the reader is using. Every live calculation reads these. */
export type PreparationState = {
  vialMg: number;
  waterMl: number;
  doseMcg: number;
  publishedVialMg: number | null;
  publishedWaterMl: number | null;
  setVialMg: (value: number) => void;
  setWaterMl: (value: number) => void;
  setDoseMcg: (value: number) => void;
};

type SyncState = PhaseState & PreparationState;

const SyncContext = createContext<SyncState | null>(null);

/**
 * Shares the selected phase and the live reconstitution. The dose matrix, the prepare
 * equation, the dose planner and the cycle vial count all read the same three numbers.
 */
export function GuideSyncProvider({
  children,
  initialPhase = 0,
  initialVialMg = 0,
  initialWaterMl = 2,
  initialDoseMcg = 0,
  publishedVialMg = null,
  publishedWaterMl = null,
}: {
  children: ReactNode;
  initialPhase?: number;
  initialVialMg?: number;
  initialWaterMl?: number;
  initialDoseMcg?: number;
  publishedVialMg?: number | null;
  publishedWaterMl?: number | null;
}) {
  const [phase, setPhase] = useState(initialPhase);
  const [vialMg, setVialMg] = useState(initialVialMg);
  const [waterMl, setWaterMl] = useState(initialWaterMl);
  const [doseMcg, setDoseMcg] = useState(initialDoseMcg);
  const value = {
    phase,
    setPhase,
    vialMg,
    waterMl,
    doseMcg,
    publishedVialMg,
    publishedWaterMl,
    setVialMg,
    setWaterMl,
    setDoseMcg,
  };
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

/** Selected phase; a widget outside the provider keeps its own local selection. */
export function usePhase(): PhaseState {
  const shared = useContext(SyncContext);
  const [phase, setPhase] = useState(0);
  return shared ?? { phase, setPhase };
}

/** Live vial, water and dose. Null outside the guide, so a free calculator keeps its own state. */
export function usePreparation(): PreparationState | null {
  return useContext(SyncContext);
}
