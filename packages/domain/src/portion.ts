import Rounding from './rounding';

/** One ounce in grams (008/FR-002). */
export const OUNCE_GRAMS = 28.349523125;

/** One pound in grams (008/FR-002). */
export const POUND_GRAMS = 453.59237;

export const portionUnits = ['g', 'oz', 'lb', 'scoop', 'unit'] as const;

export type PortionUnit = (typeof portionUnits)[number];

export type ServingInfo = {
  readonly sizeGrams: number | null;
  readonly markedDefault: boolean;
};

export type PortionResult =
  | { readonly ok: true; readonly grams: number }
  | { readonly ok: false; readonly reason: 'serving-missing' | 'serving-default' | 'invalid-quantity' };

const massFactors: Readonly<Record<'g' | 'oz' | 'lb', number>> = {
  g: 1,
  oz: OUNCE_GRAMS,
  lb: POUND_GRAMS,
};

/**
 * Eaten quantity conversion (008/FR-002, T-004). Grams are canonical; a scoop
 * or unit entry is refused while the serving size is missing or still the
 * marked 100 g default. The stored mass has at most three decimal places.
 */
export default class Portion {
  static toGrams(quantity: number, unit: PortionUnit, serving: ServingInfo): PortionResult {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return { ok: false, reason: 'invalid-quantity' };
    }
    if (unit === 'scoop' || unit === 'unit') {
      if (serving.sizeGrams === null) {
        return { ok: false, reason: 'serving-missing' };
      }
      if (serving.markedDefault) {
        return { ok: false, reason: 'serving-default' };
      }
      return { ok: true, grams: Rounding.halfAwayFromZero(quantity * serving.sizeGrams, 3) };
    }
    return { ok: true, grams: Rounding.halfAwayFromZero(quantity * massFactors[unit], 3) };
  }
}
