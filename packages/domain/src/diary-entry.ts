import Food, { aminoAcidKeys, type NutrientKey, type NutrientValues } from './food';

/** Nutrients whose display is detail only; they never join the protein total (008/FR-004). */
export const detailNutrientKeys = ['collagen', ...aminoAcidKeys] as const;

export type DiaryEntryProps = {
  readonly memberId: string;
  readonly localDay: string;
  readonly foodId: string;
  readonly grams: number;
  readonly nutrients: NutrientValues;
};

/**
 * One logged meal (008/FR-003, T-006). The entry stores grams and the working
 * nutrients scaled at save time, so a later catalog edit does not rewrite it.
 */
export default class DiaryEntry {
  readonly memberId: string;

  readonly localDay: string;

  readonly foodId: string;

  readonly grams: number;

  readonly #nutrients: NutrientValues;

  private constructor(props: DiaryEntryProps) {
    this.memberId = props.memberId;
    this.localDay = props.localDay;
    this.foodId = props.foodId;
    this.grams = props.grams;
    this.#nutrients = { ...props.nutrients };
  }

  /** Rebuilds an entry already stored, for example when reading the diary. */
  static restore(props: DiaryEntryProps): DiaryEntry {
    return new DiaryEntry(props);
  }

  /** Logs a meal: scales the working per-100 g values by the eaten grams. */
  static log(input: {
    memberId: string;
    localDay: string;
    food: Food;
    grams: number;
  }): DiaryEntry {
    if (input.food.retired) {
      throw new Error('a retired food cannot be logged (008/FR-013)');
    }
    const scaled: Record<string, number | null> = {};
    Object.entries(input.food.working()).forEach(([key, value]) => {
      scaled[key] = value === null ? null : (value * input.grams) / 100;
    });
    return new DiaryEntry({
      memberId: input.memberId,
      localDay: input.localDay,
      foodId: input.food.id,
      grams: input.grams,
      nutrients: scaled,
    });
  }

  nutrient(key: NutrientKey): number | null {
    return this.#nutrients[key] ?? null;
  }

  /** The protein total: the protein nutrient alone (008/FR-004, AC-004.1). */
  protein(): number | null {
    return this.nutrient('protein');
  }

  /** Amino acids and collagen, shown as detail and never added to protein. */
  details(): NutrientValues {
    const detail: Record<string, number | null> = {};
    detailNutrientKeys.forEach((key) => {
      detail[key] = this.#nutrients[key] ?? null;
    });
    return detail;
  }

  snapshot(): NutrientValues {
    return { ...this.#nutrients };
  }
}
