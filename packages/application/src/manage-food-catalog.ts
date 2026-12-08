import {
  Food, type FoodCategory, type NutrientValues, type ServingUnit,
} from '@x-nurse/domain';

/** Persists shared catalog foods (008/FR-013). */
export interface FoodCatalogStore {
  nextId(): string;
  save(food: Food): Promise<void>;
  findById(id: string): Promise<Food | null>;
}

export type FoodDraft = {
  readonly namePt: string | null;
  readonly nameEn: string | null;
  readonly category: FoodCategory;
  readonly servingUnit: ServingUnit | null;
  readonly servingSizeGrams: number | null;
  readonly nutrients: NutrientValues;
};

/** Who calls the catalog editor; only an operator may write (008/FR-013, FR-016). */
export type CatalogActor =
  | { readonly kind: 'operator'; readonly operatorId: string }
  | { readonly kind: 'customer'; readonly accountId: string };

export type CatalogWriteResult =
  | { readonly status: 'ok'; readonly food: Food }
  | { readonly status: 'denied' }
  | { readonly status: 'not_found' }
  | { readonly status: 'refused'; readonly reason: string };

/**
 * Shared-food writes (008/FR-013, T-024). A customer never creates, edits, or
 * retires a shared food; an operator does. A created food starts with working
 * values equal to the given nutrients and no confirmed field. The snapshot
 * stays empty: it holds the imported numbers of 008/FR-011, and a manual
 * creation is not an import (XNU-123).
 */
export default class ManageFoodCatalog {
  private readonly store: FoodCatalogStore;

  constructor(store: FoodCatalogStore) {
    this.store = store;
  }

  async create(actor: CatalogActor, draft: FoodDraft): Promise<CatalogWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    try {
      const food = new Food({
        id: this.store.nextId(),
        namePt: draft.namePt,
        nameEn: draft.nameEn,
        category: draft.category,
        retired: false,
        flags: [],
        servingUnit: draft.servingUnit,
        servingSizeGrams: draft.servingSizeGrams,
        servingMarkedDefault: false,
        snapshotServingUnit: null,
        snapshotServingSizeGrams: null,
        confirmedFields: [],
        snapshot: {},
        working: draft.nutrients,
      });
      await this.store.save(food);
      return { status: 'ok', food };
    } catch (error) {
      return { status: 'refused', reason: error instanceof Error ? error.message : 'invalid-food' };
    }
  }

  async edit(
    actor: CatalogActor,
    id: string,
    patch: { readonly namePt?: string | null; readonly nameEn?: string | null },
  ): Promise<CatalogWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    const food = await this.store.findById(id);
    if (food === null) {
      return { status: 'not_found' };
    }
    const edited = new Food({
      ...food.props(),
      namePt: patch.namePt === undefined ? food.namePt : patch.namePt,
      nameEn: patch.nameEn === undefined ? food.nameEn : patch.nameEn,
    });
    await this.store.save(edited);
    return { status: 'ok', food: edited };
  }

  async retire(actor: CatalogActor, id: string): Promise<CatalogWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    const food = await this.store.findById(id);
    if (food === null) {
      return { status: 'not_found' };
    }
    const retired = new Food({ ...food.props(), retired: true });
    await this.store.save(retired);
    return { status: 'ok', food: retired };
  }
}
