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

/** Writes the catalog link a Suplementos row already identifies (XNU-131). */
export interface CatalogLinkWriter {
  link(input: { memberId: string; foodId: string; productId: string }): Promise<void>;
}

export type LogResult =
  | { readonly status: 'ok'; readonly entry: DiaryEntry }
  | { readonly status: 'not_found' }
  | { readonly status: 'refused'; readonly reason: string };

/**
 * Logs one meal (008/FR-003, XNU-131). A Suplementos food links to the catalog
 * only when that food row already carries a product id. A missing id creates no link.
 */
export default class LogDiaryEntry {
  private readonly foods: DiaryFoodReader;

  private readonly diary: DiaryEntryStore;

  private readonly links: CatalogLinkWriter | null;

  constructor(
    foods: DiaryFoodReader,
    diary: DiaryEntryStore,
    links: CatalogLinkWriter | null = null,
  ) {
    this.foods = foods;
    this.diary = diary;
    this.links = links;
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
      if (this.links && food.category === 'Suplementos' && food.catalogProductId !== null) {
        await this.links.link({
          memberId: input.memberId,
          foodId: food.id,
          productId: food.catalogProductId,
        });
      }
      return { status: 'ok', entry };
    } catch {
      return { status: 'refused', reason: 'food-retired' };
    }
  }
}
