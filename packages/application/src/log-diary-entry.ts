import {
  DiaryEntry, Food, Portion, type PortionUnit,
} from '@x-nurse/domain';

/** Reads one catalog food for the diary (008/FR-010). */
export interface DiaryFoodReader {
  findById(id: string): Promise<Food | null>;
}

/** Persists diary entries (008/FR-003). */
export interface DiaryEntryStore {
  append(entry: DiaryEntry): Promise<void>;
  list(memberId: string, localDay: string): Promise<DiaryEntry[]>;
}

export type LogResult =
  | { readonly status: 'ok'; readonly entry: DiaryEntry }
  | { readonly status: 'not_found' }
  | { readonly status: 'refused'; readonly reason: string };

/**
 * Logs one meal (008/FR-003, FR-010, T-018). A food in Suplementos is a
 * nutrient row for the diary: this use case has no collaborator for the
 * supplement catalog, so saving such a line creates no link of any kind.
 */
export default class LogDiaryEntry {
  private readonly foods: DiaryFoodReader;

  private readonly diary: DiaryEntryStore;

  constructor(foods: DiaryFoodReader, diary: DiaryEntryStore) {
    this.foods = foods;
    this.diary = diary;
  }

  async log(input: {
    memberId: string;
    localDay: string;
    foodId: string;
    quantity: number;
    unit: PortionUnit;
  }): Promise<LogResult> {
    const food = await this.foods.findById(input.foodId);
    if (food === null) {
      return { status: 'not_found' };
    }
    const grams = Portion.toGrams(input.quantity, input.unit, {
      sizeGrams: food.servingSizeGrams,
      markedDefault: food.servingMarkedDefault,
    });
    if (!grams.ok) {
      return { status: 'refused', reason: grams.reason };
    }
    try {
      const entry = DiaryEntry.log({
        memberId: input.memberId,
        localDay: input.localDay,
        food,
        grams: grams.grams,
      });
      await this.diary.append(entry);
      return { status: 'ok', entry };
    } catch {
      return { status: 'refused', reason: 'food-retired' };
    }
  }
}
