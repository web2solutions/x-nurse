export const exclusionReason = 'no half-life';

export type CurveCycle = {
  substanceId: string;
  active: boolean;
  halfLife: string | null;
};

export type CalibrationInput = {
  value: number;
  collectedOn: string;
  dosesBefore: number;
  cycleAverage: number;
};

export type CalibrationPoint = {
  value: number;
  collectedOn: string;
  model: number;
  recommendation: null;
};

export class ConcentrationCurve {
  readonly #cycles: readonly CurveCycle[];

  constructor(cycles: readonly CurveCycle[]) {
    this.#cycles = cycles;
  }

  /** Only active cycles with a half-life are drawn; the rest are listed with the reason. */
  entries(): { included: string[]; excluded: { substanceId: string; reason: string }[] } {
    const included: string[] = [];
    const excluded: { substanceId: string; reason: string }[] = [];
    this.#cycles.forEach((cycle) => {
      if (cycle.active && cycle.halfLife) {
        included.push(cycle.substanceId);
        return;
      }
      excluded.push({ substanceId: cycle.substanceId, reason: exclusionReason });
    });
    return { included, excluded };
  }

  /** A lab value calibrates the model only after a dose; it never becomes a recommendation. */
  static calibrate(input: CalibrationInput): CalibrationPoint {
    return {
      value: input.value,
      collectedOn: input.collectedOn,
      model: input.dosesBefore === 0 ? input.cycleAverage : input.value,
      recommendation: null,
    };
  }
}
