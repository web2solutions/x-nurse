import Food, { type NutrientKey } from './food';
import FoodImporter from './food-importer';
import BackendError from './backend-error';

/** An operator estimate, stored apart from the snapshot and the working value (008/FR-012). */
export type NutrientEstimateRecord = {
  readonly nutrient: NutrientKey;
  readonly value: number;
  readonly minimum: number;
  readonly maximum: number;
  readonly state: 'pending' | 'accepted';
  readonly label: 'estimate';
};

export type EstimateSubmit =
  | { readonly ok: true; readonly estimate: NutrientEstimateRecord }
  | { readonly ok: false; readonly reason: 'not-a-gap' | 'outside-bounds' | 'negative' | 'calorie-mismatch' };

/**
 * The operator estimate flow of 008/FR-012 (T-022). Only a null nutrient can
 * receive an estimate: a zero is never filled and a present value is never
 * overwritten. The number must lie inside the inclusive bounds the operator
 * sent, must not be negative, and must leave the food passing the calorie
 * check. Until the operator accepts, the working value is unchanged.
 */
export default class NutrientEstimate {
  static submit(food: Food, input: {
    nutrient: NutrientKey;
    value: number;
    minimum: number;
    maximum: number;
  }): EstimateSubmit {
    if (food.workingValue(input.nutrient) !== null) {
      return { ok: false, reason: 'not-a-gap' };
    }
    if (input.value < 0) {
      return { ok: false, reason: 'negative' };
    }
    if (input.minimum > input.maximum
      || input.value < input.minimum
      || input.value > input.maximum) {
      return { ok: false, reason: 'outside-bounds' };
    }
    const applied = { ...food.working(), [input.nutrient]: input.value };
    if (FoodImporter.failsCalorieCheck(applied)) {
      return { ok: false, reason: 'calorie-mismatch' };
    }
    return {
      ok: true,
      estimate: {
        nutrient: input.nutrient,
        value: input.value,
        minimum: input.minimum,
        maximum: input.maximum,
        state: 'pending',
        label: 'estimate',
      },
    };
  }

  /** Accepting copies the estimate to the working value; the snapshot is untouched. */
  static accept(food: Food, estimate: NutrientEstimateRecord): Food {
    if (estimate.state !== 'pending') {
      throw new BackendError('internal', 'estimate.not_pending', 'only a pending estimate can be accepted (008/FR-012)');
    }
    return food.withWorkingValue(estimate.nutrient, estimate.value);
  }
}
