import type {
  BodyFatFormula,
  BodyFatInputs,
  BodyFatResult,
} from './body-fat-inputs';
import DeurenbergBodyFat from './deurenberg-body-fat';
import JacksonPollockBodyFat from './jackson-pollock-body-fat';
import NavyBodyFat from './navy-body-fat';
import Rounding from './rounding';

/**
 * Every formula whose inputs exist, each labeled, none replacing another and
 * none inventing a number (008/FR-008, T-014). For `other` only the manual
 * value remains. Lean mass shows for a shown result when weight exists.
 */
export default class BodyFatReport {
  static results(inputs: BodyFatInputs): BodyFatResult[] {
    const candidates: [BodyFatFormula, number | null][] = [
      ['manual', BodyFatReport.manual(inputs)],
      ['us-navy', NavyBodyFat.compute(inputs)],
      ['deurenberg', DeurenbergBodyFat.compute(inputs)],
      ['jackson-pollock-3', JacksonPollockBodyFat.threeSite(inputs)],
      ['jackson-pollock-7', JacksonPollockBodyFat.sevenSite(inputs)],
    ];
    return candidates
      .filter((entry): entry is [BodyFatFormula, number] => entry[1] !== null)
      .map(([formula, percent]) => ({
        formula,
        percent,
        leanMassKg: inputs.weightKg === null || inputs.weightKg <= 0
          ? null
          : Rounding.halfAwayFromZero(inputs.weightKg * (1 - (percent / 100)), 1),
      }));
  }

  private static manual(inputs: BodyFatInputs): number | null {
    if (inputs.manualPercent === null || inputs.manualPercent < 0 || inputs.manualPercent > 100) {
      return null;
    }
    return Rounding.halfAwayFromZero(inputs.manualPercent, 1);
  }
}
