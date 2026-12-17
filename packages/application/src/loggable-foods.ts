import type { Food, OwnFood } from '@x-nurse/domain';

/** A food named by its catalog id or by the id of an own food; exactly one is set. */
export type FoodRef = { readonly foodId: string | null; readonly ownFoodId: string | null };

/** Reads catalog foods as the member, so a retired one is absent (008/FR-010). */
export interface DiaryFoodReader {
  findByIds(ids: readonly string[]): Promise<readonly Food[]>;
}

/** Reads the member's own foods (014/FR-012); those of another account are absent. */
export interface OwnFoodReader {
  findOwnByIds(memberId: string, ids: readonly string[]): Promise<readonly OwnFood[]>;
}

/** The foods a member can log now: the shared catalog and their own foods. */
export default class LoggableFoods {
  readonly #catalog: DiaryFoodReader;

  readonly #own: OwnFoodReader;

  constructor(catalog: DiaryFoodReader, own: OwnFoodReader) {
    this.#catalog = catalog;
    this.#own = own;
  }

  /** The food of each reference, in order; null where the member can no longer log it. */
  async find(memberId: string, refs: readonly FoodRef[]): Promise<(Food | OwnFood | null)[]> {
    const ids = (key: keyof FoodRef): string[] => (
      [...new Set(refs.flatMap((ref) => ref[key] ?? []))]
    );
    const found = new Map<string, Food | OwnFood>();
    const catalogIds = ids('foodId');
    if (catalogIds.length > 0) {
      (await this.#catalog.findByIds(catalogIds)).forEach((food) => found.set(food.id, food));
    }
    const ownIds = ids('ownFoodId');
    if (ownIds.length > 0) {
      (await this.#own.findOwnByIds(memberId, ownIds)).forEach((food) => found.set(food.id, food));
    }
    return refs.map((ref) => found.get(ref.ownFoodId ?? ref.foodId ?? '') ?? null);
  }
}
