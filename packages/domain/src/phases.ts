export type TitrationPhase = {
  dose: string;
  endAfterDoses: number | null;
  endOn: string | null;
};

/** The end condition of one phase; generic so mg-numbered phases reuse the rule (AC-016.1). */
export type PhaseWindow = {
  endAfterDoses: number | null;
  endOn: string | null;
};

export const phaseEnds = ['doses', 'date'] as const;

/** The phase that rules on the local day: the first until its doses run out, then the second. */
export function currentPhase<T extends PhaseWindow>(
  phases: readonly T[],
  dosesTaken: number,
  today: string,
): T | null {
  const first = phases[0];
  const second = phases[1];
  if (!first) {
    return null;
  }
  if (first.endAfterDoses !== null && dosesTaken < first.endAfterDoses) {
    return first;
  }
  if (!second) {
    return first;
  }
  if (second.endOn !== null && today > second.endOn) {
    return first;
  }
  return second;
}

export function currentPhaseDose(
  phases: readonly TitrationPhase[],
  dosesTaken: number,
  today: string,
): string | null {
  return currentPhase(phases, dosesTaken, today)?.dose ?? null;
}
