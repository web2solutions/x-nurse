import Food, {
  aminoAcidKeys, type LoggedNutrientKey, type LoggedNutrientValues,
} from './food';
import type { MealSlot } from './meal-slot';
import OwnFood from './own-food';
import BackendError from './backend-error';

/** Nutrients whose display is detail only; they never join the protein total (008/FR-004). */
export const detailNutrientKeys = ['collagen', ...aminoAcidKeys] as const;

export type DiaryEntryProps = {
  readonly memberId: string;
  readonly localDay: string;
  /** The catalog food; null for an own food, and for an own food later deleted. */
  readonly foodId: string | null;
  /** The member's own food (014/FR-012); null for a catalog food. */
  readonly ownFoodId: string | null;
  /** The name the food had when it was logged (014/FR-004). */
  readonly foodName: string | null;
  readonly grams: number;
  readonly nutrients: LoggedNutrientValues;
  /** The meal of the day; null for an entry written without one (014/FR-001). */
  readonly mealSlot: MealSlot | null;
  /** Local time, HH:MM; null when the member gave none. */
  readonly eatenAt: string | null;
};

/**
 * One logged food (008/FR-003, T-006; 014/FR-001, FR-004). The entry stores grams and the working
 * nutrients scaled at save time, so a later catalog edit does not rewrite it.
 */
export default class DiaryEntry {
  readonly memberId: string;

  readonly localDay: string;

  readonly foodId: string | null;

  readonly ownFoodId: string | null;

  readonly foodName: string | null;

  readonly grams: number;

  readonly mealSlot: MealSlot | null;

  readonly eatenAt: string | null;

  readonly #nutrients: LoggedNutrientValues;

  private constructor(props: DiaryEntryProps) {
    this.memberId = props.memberId;
    this.localDay = props.localDay;
    this.foodId = props.foodId;
    this.ownFoodId = props.ownFoodId;
    this.foodName = props.foodName;
    this.grams = props.grams;
    this.mealSlot = props.mealSlot;
    this.eatenAt = props.eatenAt;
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
    food: Food | OwnFood;
    grams: number;
    mealSlot?: MealSlot | null;
    eatenAt?: string | null;
  }): DiaryEntry {
    const { food } = input;
    const own = food instanceof OwnFood;
    if (!own && food.retired) {
      throw new BackendError('internal', 'diary.retired_food', 'a retired food cannot be logged (008/FR-013)');
    }
    const scaled: Record<string, number | null> = {};
    Object.entries(food.working()).forEach(([key, value]) => {
      scaled[key] = value === null ? null : (value * input.grams) / 100;
    });
    return new DiaryEntry({
      memberId: input.memberId,
      localDay: input.localDay,
      foodId: own ? null : food.id,
      ownFoodId: own ? food.id : null,
      foodName: own ? food.name : food.namePt ?? food.nameEn,
      grams: input.grams,
      nutrients: scaled,
      mealSlot: input.mealSlot ?? null,
      eatenAt: input.eatenAt ?? null,
    });
  }

  nutrient(key: LoggedNutrientKey): number | null {
    return this.#nutrients[key] ?? null;
  }

  /** The protein total: the protein nutrient alone (008/FR-004, AC-004.1). */
  protein(): number | null {
    return this.nutrient('protein');
  }

  /** Amino acids and collagen, shown as detail and never added to protein. */
  details(): LoggedNutrientValues {
    const detail: Record<string, number | null> = {};
    detailNutrientKeys.forEach((key) => {
      detail[key] = this.#nutrients[key] ?? null;
    });
    return detail;
  }

  snapshot(): LoggedNutrientValues {
    return { ...this.#nutrients };
  }
}
