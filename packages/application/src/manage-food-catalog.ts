import {
  BackendError, Food, type FoodCategory, type NutrientValues, type ServingUnit,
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
      // The rules of a food refuse it with their own code. A failure of the store is no refusal.
      if (error instanceof BackendError && error.code.startsWith('food.')) {
        return { status: 'refused', reason: error.message };
      }
      throw error;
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

  /**
   * The operator records the calorie number they accept (008/FR-011, XNU-117).
   * The imported snapshot stays, and the mismatch flag stays visible.
   * The import never calls this.
   */
  async acceptCalories(
    actor: CatalogActor,
    id: string,
    calories: number,
  ): Promise<CatalogWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    if (!Number.isFinite(calories) || calories < 0) {
      return { status: 'refused', reason: 'calorie-invalid' };
    }
    const food = await this.store.findById(id);
    if (food === null) {
      return { status: 'not_found' };
    }
    const corrected = food.withWorkingValue('calories', calories).withConfirmedField('calories');
    await this.store.save(corrected);
    return { status: 'ok', food: corrected };
  }

  /** Stores the product id the food row already carries. Null clears it. No id is guessed. */
  async setCatalogProduct(
    actor: CatalogActor,
    id: string,
    productId: string | null,
  ): Promise<CatalogWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    if (productId !== null && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(productId)) {
      return { status: 'refused', reason: 'product-invalid' };
    }
    const food = await this.store.findById(id);
    if (food === null) {
      return { status: 'not_found' };
    }
    const linked = new Food({ ...food.props(), catalogProductId: productId });
    await this.store.save(linked);
    return { status: 'ok', food: linked };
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
