import Rounding from './rounding';

/** The nutrition goals, separate from the free-text profile goals (008/FR-007). */
export const nutritionGoals = ['lose-fat', 'maintain', 'gain-muscle'] as const;

export type NutritionGoal = (typeof nutritionGoals)[number];

/** Defaults each goal sets when chosen (008/FR-007). */
export const goalPresets: Readonly<Record<NutritionGoal, {
  adjustmentKcal: number;
  proteinRatePerKg: number;
  fatShare: number;
}>> = {
  'lose-fat': { adjustmentKcal: -500, proteinRatePerKg: 2.2, fatShare: 0.25 },
  maintain: { adjustmentKcal: 0, proteinRatePerKg: 1.8, fatShare: 0.30 },
  'gain-muscle': { adjustmentKcal: 300, proteinRatePerKg: 2.0, fatShare: 0.25 },
};

export type TargetSettings = {
  readonly goal: NutritionGoal;
  readonly adjustmentKcal: number;
  readonly proteinRatePerKg: number;
  readonly fatShare: number;
};

export type TargetResult = {
  readonly dayCalories: number;
  readonly proteinGrams: number;
  readonly fatGrams: number;
  readonly carbohydrateGrams: number;
  /** True when the carbohydrate energy went negative and was clamped to 0 (008/FR-007). */
  readonly inconsistent: boolean;
};

/**
 * The computed daily target (008/FR-007, T-012). It is derived, never stored
 * as a history of past days, and it is a calculation from the member's
 * inputs. Spec 025 may show it as a suggestion that is not accepted (008/FR-017).
 */
export default class DailyTarget {
  static settingsForGoal(goal: NutritionGoal): TargetSettings {
    return { goal, ...goalPresets[goal] };
  }

  static editAdjustment(settings: TargetSettings, adjustmentKcal: number): TargetSettings {
    return { ...settings, adjustmentKcal };
  }

  static editProteinRate(settings: TargetSettings, proteinRatePerKg: number): TargetSettings {
    return { ...settings, proteinRatePerKg };
  }

  static editFatShare(settings: TargetSettings, fatShare: number): TargetSettings {
    return { ...settings, fatShare };
  }

  static compute(input: {
    basalRate: number;
    factor: number;
    settings: TargetSettings;
    weightKg: number;
  }): TargetResult {
    const { settings } = input;
    const rawCalories = (input.basalRate * input.factor) + settings.adjustmentKcal;
    const dayCalories = Rounding.halfAwayFromZero(rawCalories, 0);
    const proteinGramsUnrounded = settings.proteinRatePerKg * input.weightKg;
    const fatEnergyUnrounded = settings.fatShare * dayCalories;
    const carbohydrateEnergy = dayCalories
      - (4 * proteinGramsUnrounded)
      - fatEnergyUnrounded;
    if (carbohydrateEnergy < 0) {
      return {
        dayCalories,
        proteinGrams: Rounding.halfAwayFromZero(proteinGramsUnrounded, 1),
        fatGrams: Rounding.halfAwayFromZero(fatEnergyUnrounded / 9, 1),
        carbohydrateGrams: 0,
        inconsistent: true,
      };
    }
    return {
      dayCalories,
      proteinGrams: Rounding.halfAwayFromZero(proteinGramsUnrounded, 1),
      fatGrams: Rounding.halfAwayFromZero(fatEnergyUnrounded / 9, 1),
      carbohydrateGrams: Rounding.halfAwayFromZero(carbohydrateEnergy / 4, 1),
      inconsistent: false,
    };
  }
}
