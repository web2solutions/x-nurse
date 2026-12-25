import {
  Food,
  nutrientKeys,
  NutrientEstimate,
  OperatorGate,
  type FoodFlag,
  type NutrientEstimateRecord,
  type NutrientKey,
  type OperatorAction,
  type OperatorRole,
  type SaveAudit,
} from '@x-nurse/domain';
import type { CatalogActor } from './manage-food-catalog';
import type { OperatorContext } from './catalog-editor';

export type GlycemicChoice = {
  readonly sourceKey?: string | undefined;
  readonly value: number;
  readonly rank: 'table' | 'study' | 'community';
};

export type GlycemicOption = GlycemicChoice & {
  readonly sourceKey: string;
  readonly importedAt: string | null;
  readonly selectable: boolean;
  readonly source: string | null;
  readonly confirmed: boolean;
};

/** Backoffice store of the shared food catalog (008/FR-016). */
export interface BackofficeFoodStore {
  findById(id: string): Promise<Food | null>;
  save(food: Food): Promise<void>;
  pendingEstimates(foodId: string): Promise<NutrientEstimateRecord[]>;
  saveEstimate(foodId: string, estimate: NutrientEstimateRecord): Promise<void>;
  /** The import source ids of a food; empty when the food was created manually (XNU-123). */
  sourceIds(foodId: string): Promise<readonly string[]>;
  /** The published table values of a food, by nutrient (015/FR-006). */
  publishedSources(foodId: string): Promise<readonly PublishedSource[]>;
  glycemicOptions(foodId: string): Promise<readonly GlycemicOption[]>;
  confirmGlycemic(foodId: string, choice: GlycemicChoice, operatorId: string): Promise<boolean>;
}

/** One value a published table gave a food (015/FR-006). */
export type PublishedSource = {
  readonly field: string;
  readonly value: number;
  readonly source: string;
  readonly reference: string;
  /** True when the table has no row for this food and the closest row stands for it. */
  readonly closest: boolean;
  readonly note: string | null;
};

/** One field of the provenance view (003/FR-031): every contributing value, labeled. */
export type ProvenanceField = {
  readonly field: string;
  readonly working: number | null;
  readonly snapshot: number | null;
  readonly confirmed: boolean;
  readonly conflict: boolean;
  readonly gap: boolean;
  /** Who confirmed and when (decision 0019 item 14); null before the author was recorded. */
  readonly confirmedBy: string | null;
  readonly confirmedAt: Date | null;
  /** The table behind the working value, when the working value is the published one. */
  readonly published: Omit<PublishedSource, 'field' | 'value'> | null;
};

/** The audit and clock ports of the confirmation write (XNU-172). */
export type FoodEditorPorts = {
  readonly saveAudit: SaveAudit;
  readonly clock: { now(): Date };
};

export type ProvenanceResult =
  | {
    readonly status: 'ok';
    readonly fields: readonly ProvenanceField[];
    readonly glycemicOptions: readonly GlycemicOption[];
    readonly flags: readonly FoodFlag[];
    readonly estimates: readonly NutrientEstimateRecord[];
    readonly servingMarkedDefault: boolean;
    /**
     * Real origin evidence (XNU-123): 'imported' when the food carries at least
     * one import source id, 'manual' when an operator created it by hand. The
     * UI never infers origin from snapshot existence.
     */
    readonly origin: 'manual' | 'imported';
  }
  | { readonly status: 'denied' }
  | { readonly status: 'not_found' };

export type EditorWriteResult =
  | { readonly status: 'ok'; readonly food: Food }
  | { readonly status: 'denied' }
  | { readonly status: 'not_found' }
  | { readonly status: 'refused'; readonly reason: string };

/**
 * The backoffice food editor of 008/FR-012 and FR-016 (T-030): provenance,
 * conflicts, gaps, estimates, and confirmation. Confirming a value sets the
 * working value and survives the next import. An operator never reaches a
 * member's diary here.
 */
export default class BackofficeFoodEditor {
  private readonly store: BackofficeFoodStore;

  readonly #ports: FoodEditorPorts;

  readonly #gate: OperatorGate;

  constructor(store: BackofficeFoodStore, ports: FoodEditorPorts) {
    this.store = store;
    this.#ports = ports;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async provenance(actor: CatalogActor, foodId: string): Promise<ProvenanceResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    const food = await this.store.findById(foodId);
    if (food === null) {
      return { status: 'not_found' };
    }
    const published = new Map(
      (await this.store.publishedSources(foodId)).map((entry) => [entry.field, entry]),
    );
    const fields = nutrientKeys
      .filter((key) => food.workingValue(key) !== null || food.snapshotValue(key) !== null)
      .map((key) => {
        const working = food.workingValue(key);
        const snapshot = food.snapshotValue(key);
        const confirmation = food.confirmationOf(key);
        const table = published.get(key);
        return {
          field: key as string,
          working,
          snapshot,
          confirmed: food.isConfirmed(key),
          conflict: working !== null && snapshot !== null && working !== snapshot,
          gap: working === null && snapshot !== null,
          confirmedBy: confirmation?.confirmedByEmail ?? confirmation?.confirmedBy ?? null,
          confirmedAt: confirmation?.confirmedAt ?? null,
          published: table === undefined || table.value !== working ? null : {
            source: table.source,
            reference: table.reference,
            closest: table.closest,
            note: table.note,
          },
        };
      });
    const sourceIds = await this.store.sourceIds(foodId);
    return {
      status: 'ok',
      fields,
      glycemicOptions: await this.store.glycemicOptions(foodId),
      flags: food.flags,
      estimates: await this.store.pendingEstimates(foodId),
      servingMarkedDefault: food.servingMarkedDefault,
      origin: sourceIds.length > 0 ? 'imported' : 'manual',
    };
  }

  /**
   * Confirming a value sets the working value; a later import does not replace it
   * (008/FR-016). The row records the confirming operator and its moment, and the audit
   * keeps the event (decision 0019 item 14; XNU-172).
   */
  async confirm(
    operator: OperatorContext,
    foodId: string,
    field: NutrientKey,
    chosen: 'working' | 'snapshot',
  ): Promise<EditorWriteResult> {
    if (!await this.#allowed(operator, 'catalog:write', `food:${foodId}:confirm`)) {
      return { status: 'denied' };
    }
    const food = await this.store.findById(foodId);
    if (food === null) {
      return { status: 'not_found' };
    }
    const value = chosen === 'working' ? food.workingValue(field) : food.snapshotValue(field);
    const confirmed = food
      .withWorkingValue(field, value)
      .withConfirmedField(field, operator.operatorId);
    await this.store.save(confirmed);
    return { status: 'ok', food: confirmed };
  }

  /** 008/T-124. Only the selected value and its rank may be confirmed. */
  async confirmGlycemic(
    operator: OperatorContext,
    foodId: string,
    choice: GlycemicChoice,
  ): Promise<EditorWriteResult> {
    if (!await this.#allowed(operator, 'catalog:write', `food:${foodId}:confirm`)) {
      return { status: 'denied' };
    }
    const accepted = await this.store.confirmGlycemic(foodId, choice, operator.operatorId);
    if (!accepted) return { status: 'refused', reason: 'glycemicIndex' };
    const food = await this.store.findById(foodId);
    return food ? { status: 'ok', food } : { status: 'not_found' };
  }

  async #allowed(operator: OperatorContext, action: OperatorAction, target: string) {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action,
      target,
      from: operator.origin,
      at: this.#ports.clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }

  async submitEstimate(
    actor: CatalogActor,
    foodId: string,
    input: { nutrient: NutrientKey; value: number; minimum: number; maximum: number },
  ): Promise<EditorWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    const food = await this.store.findById(foodId);
    if (food === null) {
      return { status: 'not_found' };
    }
    const submitted = NutrientEstimate.submit(food, input);
    if (!submitted.ok) {
      return { status: 'refused', reason: submitted.reason };
    }
    await this.store.saveEstimate(foodId, submitted.estimate);
    return { status: 'ok', food };
  }

  /**
   * Accepting copies the estimate to the working value; the diary then picks
   * it up (008/FR-012).
   */
  async acceptEstimate(
    actor: CatalogActor,
    foodId: string,
    nutrient: NutrientKey,
  ): Promise<EditorWriteResult> {
    if (actor.kind !== 'operator') {
      return { status: 'denied' };
    }
    const food = await this.store.findById(foodId);
    if (food === null) {
      return { status: 'not_found' };
    }
    const pending = (await this.store.pendingEstimates(foodId))
      .find((entry) => entry.nutrient === nutrient);
    if (!pending) {
      return { status: 'not_found' };
    }
    const accepted = NutrientEstimate.accept(food, pending);
    await this.store.save(accepted);
    await this.store.saveEstimate(foodId, { ...pending, state: 'accepted' });
    return { status: 'ok', food: accepted };
  }
}
