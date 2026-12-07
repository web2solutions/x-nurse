import Rounding from './rounding';
import type { BiologicalSex } from './mifflin-st-jeor';

export type BodyFatInputs = {
  readonly sex: BiologicalSex;
  readonly ageYears: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly waistCm: number | null;
  readonly neckCm: number | null;
  readonly hipCm: number | null;
  readonly chestMm: number | null;
  readonly midaxillaryMm: number | null;
  readonly tricepsMm: number | null;
  readonly subscapularMm: number | null;
  readonly abdomenMm: number | null;
  readonly suprailiacMm: number | null;
  readonly thighMm: number | null;
  readonly manualPercent: number | null;
};

export const bodyFatFormulaLabels = [
  'manual',
  'us-navy',
  'deurenberg',
  'jackson-pollock-3',
  'jackson-pollock-7',
] as const;

export type BodyFatFormula = (typeof bodyFatFormulaLabels)[number];

export type BodyFatResult = {
  readonly formula: BodyFatFormula;
  readonly percent: number;
  readonly leanMassKg: number | null;
};

/** Guards shared by the §8 formulas (008/FR-008). */
export default class BodyFatGuard {
  /**
   * A result below 0 or above 100 is absent, not clamped. A density that is
   * not positive makes the formula absent.
   */
  static shown(densityOrPercent: number, isDensity: boolean): number | null {
    if (isDensity && densityOrPercent <= 0) {
      return null;
    }
    const percent = isDensity
      ? Rounding.halfAwayFromZero((495 / densityOrPercent) - 450, 1)
      : Rounding.halfAwayFromZero(densityOrPercent, 1);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
      return null;
    }
    return percent;
  }

  static sumOf(sites: readonly (number | null)[]): number | null {
    if (sites.some((site) => site === null)) {
      return null;
    }
    return (sites as number[]).reduce((total, site) => total + site, 0);
  }
}
