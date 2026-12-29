import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { Clock } from './ports';

export type StockUse = {
  productId: string;
  name: string;
  slug: string;
  type: string;
  houses: number;
  items: number;
  activeProtocols: number;
};

export type NutritionBi = {
  diaryRecords: number;
  diaryAccounts: number;
  diaryDays: number;
  foods: { id: string; records: number }[];
};

export type PharmacologyBi = {
  stock: StockUse[];
  publishedPeptides: number;
  peptidesInStock: number;
  reconstitutions: number;
  activePeptideProtocols: number;
  peptideDosesTaken: number;
  peptideDosesPending: number;
  peptideDosesRejected: number;
};

export type SportsBi = {
  completedSessions: number;
  routines: number;
  programsStarted: number;
  sets: number;
  exercises: { name: string; sets: number }[];
};

export type HarmBi = { stock: StockUse[] };

export type DomainBiResult<T> = { status: 'denied' } | { status: 'ok'; value: T };

/** Aggregate household use of catalog records (009/FR-020). No member identity. */
export interface DomainBiStore {
  nutrition(): Promise<NutritionBi>;
  pharmacology(): Promise<PharmacologyBi>;
  sports(): Promise<SportsBi>;
  harm(): Promise<HarmBi>;
}

/** Reads the domain BI aggregates after the operator role gate. */
export default class DomainBi {
  readonly #store: DomainBiStore;

  readonly #clock: Clock;

  readonly #gate: OperatorGate;

  constructor(
    store: DomainBiStore,
    saveAudit: (row: AuditRow) => Promise<void>,
    clock: Clock,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#gate = new OperatorGate(saveAudit);
  }

  nutrition(operator: OperatorContext): Promise<DomainBiResult<NutritionBi>> {
    return this.#read(operator, 'catalog:write', 'bi-nutrition', () => this.#store.nutrition());
  }

  pharmacology(operator: OperatorContext): Promise<DomainBiResult<PharmacologyBi>> {
    return this.#read(operator, 'catalog:read', 'bi-pharmacology', () => this.#store.pharmacology());
  }

  sports(operator: OperatorContext): Promise<DomainBiResult<SportsBi>> {
    return this.#read(operator, 'catalog:read', 'bi-sports', () => this.#store.sports());
  }

  harm(operator: OperatorContext): Promise<DomainBiResult<HarmBi>> {
    return this.#read(operator, 'catalog:read', 'bi-harm', () => this.#store.harm());
  }

  async #read<T>(
    operator: OperatorContext,
    action: 'catalog:read' | 'catalog:write',
    target: string,
    load: () => Promise<T>,
  ): Promise<DomainBiResult<T>> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action,
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    if (result.status !== 'accepted') {
      return { status: 'denied' };
    }
    return { status: 'ok', value: await load() };
  }
}
