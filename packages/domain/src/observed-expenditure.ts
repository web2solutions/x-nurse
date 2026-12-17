import Rounding from './rounding';
import type { WeightChange } from './weight-trend';

/** Energy of one kilogram of body weight, the value the spec sets (014/FR-027). */
const kcalPerKg = 7700;

export const expenditureMinimumDays = 14;

export type ObservedExpenditureResult = {
  /** Null while the range does not have enough records. */
  readonly kcal: number | null;
  readonly loggedDays: number;
  readonly missingDays: number;
  readonly weightSpanDays: number;
  readonly missingWeightDays: number;
};

/** What the member spent per day, from what they ate and how the weight moved (014/FR-027). */
export default class ObservedExpenditure {
  static of(input: {
    readonly meanIntake: number | null;
    readonly loggedDays: number;
    readonly weight: WeightChange | null;
  }): ObservedExpenditureResult {
    const { meanIntake, loggedDays, weight } = input;
    const weightSpanDays = weight?.spanDays ?? 0;
    const missingDays = Math.max(0, expenditureMinimumDays - loggedDays);
    const missingWeightDays = Math.max(0, expenditureMinimumDays - weightSpanDays);
    const ready = missingDays === 0 && missingWeightDays === 0
      && meanIntake !== null && weight !== null;
    return {
      kcal: ready
        ? Rounding.halfAwayFromZero(
          meanIntake - (kcalPerKg * weight.changeKg) / weight.spanDays,
          0,
        )
        : null,
      loggedDays,
      missingDays,
      weightSpanDays,
      missingWeightDays,
    };
  }
}
