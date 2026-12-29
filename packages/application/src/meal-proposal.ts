import type { Food } from '@x-nurse/domain';
import BareJpeg from './bare-jpeg';
import FoodShelf, { type FoodShelfStore, type ShelfFood } from './food-shelf';

/** One food a reader saw: its name, how much it looks like, and whether it is sure. */
export type SeenFood = {
  readonly name: string;
  readonly grams: number | null;
  readonly confident: boolean;
};

/** The outside reader of a meal photo (decision 0032). It gets the picture and nothing else. */
export interface MealReaderPort {
  read(jpeg: Buffer): Promise<readonly SeenFood[]>;
}

export interface MealPhotoStore {
  read(memberId: string, localDay: string): Promise<{ accepted: boolean; used: number }>;
  setAccepted(memberId: string, accepted: boolean): Promise<void>;
  /** Takes one use of the day in one step, or says why it cannot. */
  take(memberId: string, localDay: string, limit: number): Promise<'taken' | 'not_accepted' | 'limit'>;
}

/** The catalog as a member searches it. */
export interface CatalogSearch {
  search(query: string): Promise<readonly Food[]>;
}

export type ProposedFood = {
  readonly name: string;
  /** Null when no food has this name: the member finishes the search. */
  readonly food: ShelfFood | null;
  readonly grams: number | null;
  /** False asks the member to check it. */
  readonly confident: boolean;
};

export type MealProposalResult =
  | { readonly status: 'ok'; readonly foods: readonly ProposedFood[] }
  | { readonly status: 'photo_invalid' | 'not_accepted' | 'limit' | 'unavailable' };

export type MealPhotoAccess = {
  readonly available: boolean; readonly accepted: boolean; readonly left: number;
};

/**
 * Proposes the foods of a meal photo (021, delivery 2). The answer is a draft: nothing here
 * writes to the diary, keeps the photo, or carries a nutrient the reader gave.
 */
export default class MealProposal {
  static readonly photosPerDay = 10;

  static readonly maximumFoods = 10;

  static readonly maximumGrams = 2_000;

  readonly #reader: MealReaderPort | null;

  readonly #store: MealPhotoStore;

  readonly #shelf: Pick<FoodShelfStore, 'ownFoods'>;

  readonly #catalog: CatalogSearch;

  constructor(deps: {
    reader: MealReaderPort | null;
    store: MealPhotoStore;
    shelf: Pick<FoodShelfStore, 'ownFoods'>;
    catalog: CatalogSearch;
  }) {
    this.#reader = deps.reader;
    this.#store = deps.store;
    this.#shelf = deps.shelf;
    this.#catalog = deps.catalog;
  }

  async access(memberId: string, localDay: string): Promise<MealPhotoAccess> {
    const { accepted, used } = await this.#store.read(memberId, localDay);
    return {
      available: this.#reader !== null,
      accepted,
      left: Math.max(0, MealProposal.photosPerDay - used),
    };
  }

  async setAccepted(memberId: string, accepted: boolean): Promise<void> {
    await this.#store.setAccepted(memberId, accepted);
  }

  async propose(memberId: string, localDay: string, photo: Buffer): Promise<MealProposalResult> {
    const jpeg = BareJpeg.of(photo);
    if (jpeg === null) {
      return { status: 'photo_invalid' };
    }
    if (this.#reader === null) {
      return { status: 'unavailable' };
    }
    const use = await this.#store.take(memberId, localDay, MealProposal.photosPerDay);
    if (use !== 'taken') {
      return { status: use };
    }
    let seen: readonly SeenFood[];
    try {
      seen = await this.#reader.read(jpeg);
    } catch {
      // Expected: the member types the meal. The watch of the reader keeps the error.
      return { status: 'unavailable' };
    }
    return { status: 'ok', foods: await this.#match(memberId, seen) };
  }

  async #match(memberId: string, seen: readonly SeenFood[]): Promise<ProposedFood[]> {
    const own = (await this.#shelf.ownFoods(memberId)).map((food) => FoodShelf.present(food));
    const merged = new Map<string, ProposedFood>();
    await seen.slice(0, MealProposal.maximumFoods).reduce(async (previous, one) => {
      await previous;
      const found = await this.#find(own, one.name);
      const key = found.food === null
        ? `name:${MealProposal.#plain(one.name)}`
        : found.food.ownFoodId ?? found.food.foodId!;
      const before = merged.get(key);
      const { grams } = one;
      merged.set(key, {
        name: one.name,
        food: found.food,
        grams: MealProposal.#grams(before === undefined
          ? grams : MealProposal.#sum(before.grams, grams)),
        confident: one.confident && found.exact && (before?.confident ?? true),
      });
    }, Promise.resolve());
    return [...merged.values()];
  }

  async #find(
    own: readonly ShelfFood[],
    name: string,
  ): Promise<{ food: ShelfFood | null; exact: boolean }> {
    const wanted = MealProposal.#plain(name);
    const same = (food: ShelfFood) => MealProposal.#plain(food.name) === wanted;
    const mine = own.find(same);
    if (mine !== undefined) {
      return { food: mine, exact: true };
    }
    const results = (await this.#catalog.search(name)).map((food) => FoodShelf.present(food));
    const exact = results.find(same);
    return { food: exact ?? results[0] ?? null, exact: exact !== undefined };
  }

  /** The same food seen twice is one line; with one amount unknown the sum is unknown. */
  static #sum(first: number | null, second: number | null): number | null {
    return first === null || second === null ? null : first + second;
  }

  static #grams(grams: number | null): number | null {
    return grams !== null && grams >= 1 && grams <= MealProposal.maximumGrams
      ? Math.round(grams) : null;
  }

  static #plain(text: string): string {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  }
}
