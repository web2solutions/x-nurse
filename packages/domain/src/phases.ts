export type TitrationPhase = {
  dose: string;
  endAfterDoses: number | null;
  endOn: string | null;
};

export const phaseEnds = ['doses', 'date'] as const;

export function currentPhaseDose(
  phases: readonly TitrationPhase[],
  dosesTaken: number,
  today: string,
): string | null {
  const first = phases[0];
  const second = phases[1];
  if (!first) {
    return null;
  }
  if (first.endAfterDoses !== null && dosesTaken < first.endAfterDoses) {
    return first.dose;
  }
  if (!second) {
    return first.dose;
  }
  if (second.endOn !== null && today > second.endOn) {
    return first.dose;
  }
  return second.dose;
}
