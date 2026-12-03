export const exclusionReason = 'no half-life';

export type CurveCycle = {
  substanceId: string;
  active: boolean;
  halfLife: string | null;
};

export function curveEntries(cycles: readonly CurveCycle[]): {
  included: string[];
  excluded: { substanceId: string; reason: string }[];
} {
  const included: string[] = [];
  const excluded: { substanceId: string; reason: string }[] = [];
  cycles.forEach((cycle) => {
    if (cycle.active && cycle.halfLife) {
      included.push(cycle.substanceId);
      return;
    }
    excluded.push({ substanceId: cycle.substanceId, reason: exclusionReason });
  });
  return { included, excluded };
}

export function placeCalibration(input: {
  value: number;
  collectedOn: string;
  dosesBefore: number;
  cycleAverage: number;
}): {
    value: number;
    collectedOn: string;
    model: number;
    recommendation: null;
  } {
  return {
    value: input.value,
    collectedOn: input.collectedOn,
    model: input.dosesBefore === 0 ? input.cycleAverage : input.value,
    recommendation: null,
  };
}
