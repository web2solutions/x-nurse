import BlankMinerals from './blank-minerals';
import {
  macroNutrientKeys, nutrientKeys, type LoggedNutrientKey, type LoggedNutrientValues,
} from './food';
import NutrientUnit, { type NutrientUnitName } from './nutrient-unit';
import Rounding from './rounding';

export const balanceKeys = ['calories', 'protein', 'carbohydrate', 'fat'] as const;

export type BalanceKey = (typeof balanceKeys)[number];

export type MacroAmounts = Readonly<Record<BalanceKey, number>>;

/** One nutrient of the day: the total and how many foods had the value (014/FR-024). */
export type NutrientTotal = {
  readonly key: LoggedNutrientKey;
  readonly unit: NutrientUnitName;
  readonly total: number;
  readonly known: number;
  readonly foods: number;
};

/**
 * What a day has and what is left of its target (014/FR-005). A food without a value adds
 * nothing to the total and lowers the coverage, so an unknown is never read as a zero.
 */
export default class DayBalance {
  readonly #entries: readonly LoggedNutrientValues[];

  constructor(entries: readonly LoggedNutrientValues[]) {
    this.#entries = entries;
  }

  consumed(): MacroAmounts {
    return {
      calories: this.#sum('calories', 0),
      protein: this.#sum('protein', 1),
      carbohydrate: this.#sum('carbohydrate', 1),
      fat: this.#sum('fat', 1),
    };
  }

  /** Target minus consumed; a negative number is how much the day went over. */
  left(target: MacroAmounts): MacroAmounts {
    const consumed = this.consumed();
    return {
      calories: Rounding.halfAwayFromZero(target.calories - consumed.calories, 0),
      protein: Rounding.halfAwayFromZero(target.protein - consumed.protein, 1),
      carbohydrate: Rounding.halfAwayFromZero(target.carbohydrate - consumed.carbohydrate, 1),
      fat: Rounding.halfAwayFromZero(target.fat - consumed.fat, 1),
    };
  }

  /** Every other nutrient with a proven unit that at least one food of the day had. */
  others(): NutrientTotal[] {
    const keys: LoggedNutrientKey[] = [
      'fiber',
      ...nutrientKeys.filter((key) => !(macroNutrientKeys as readonly string[]).includes(key)),
    ];
    return keys.flatMap((key) => {
      const unit = NutrientUnit.of(key);
      const known = this.#known(key).length;
      return unit === null || known === 0 ? [] : [{
        key, unit, total: this.#sum(key, 3), known, foods: this.#entries.length,
      }];
    });
  }

  #known(key: LoggedNutrientKey): number[] {
    return this.#entries.flatMap((entry) => {
      const value = entry[key];
      return value === null || value === undefined || BlankMinerals.isUnknown(entry, key)
        ? []
        : [value];
    });
  }

  #sum(key: LoggedNutrientKey, places: number): number {
    const total = this.#known(key).reduce((sum, value) => sum + value, 0);
    return Rounding.halfAwayFromZero(total, places);
  }
}
