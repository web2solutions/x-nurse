import { OperatorGate, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';
import type { CatalogStore } from './catalog-ports';
import type { Clock } from './ports';

export type ProductFieldValue = {
  id: string;
  productId: string;
  field: string;
  value: string;
  class: string;
  sourceKey: string;
  importedAt: Date;
  chosen: boolean;
  confirmed: boolean;
};

export type ImportRun = {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  status: 'running' | 'succeeded' | 'failed';
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
};

export interface ProductProvenanceStore {
  values(productId: string): Promise<ProductFieldValue[]>;
  confirm(productId: string, field: string, valueId: string): Promise<boolean>;
  importRuns(): Promise<ImportRun[]>;
  recordImportRun(run: ImportRun): Promise<void>;
}

export type ProductProvenanceResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'denied' }
  | { status: 'not_found' };

/**
 * Product provenance and import runs (003/FR-030, FR-031). Catalog editors and super admins
 * read; confirming a value sets the working choice. A later import must not replace a
 * confirmed value.
 */
export default class ProductProvenance {
  readonly #store: ProductProvenanceStore;

  readonly #catalog: CatalogStore;

  readonly #clock: Clock;

  readonly #gate: OperatorGate;

  constructor(store: ProductProvenanceStore, catalog: CatalogStore, clock: Clock) {
    this.#store = store;
    this.#catalog = catalog;
    this.#clock = clock;
    this.#gate = new OperatorGate((row) => catalog.audit(row));
  }

  async values(
    operator: OperatorContext,
    productId: string,
  ): Promise<ProductProvenanceResult<ProductFieldValue[]>> {
    if (!await this.#allowed(operator, `product:${productId}:provenance`)) {
      return { status: 'denied' };
    }
    const product = await this.#catalog.product(productId);
    if (!product) {
      return { status: 'not_found' };
    }
    return { status: 'ok', value: await this.#store.values(productId) };
  }

  async confirm(
    operator: OperatorContext,
    productId: string,
    field: string,
    valueId: string,
  ): Promise<ProductProvenanceResult<ProductFieldValue[]>> {
    if (!await this.#allowed(operator, `product:${productId}:provenance-confirm`)) {
      return { status: 'denied' };
    }
    if (!await this.#store.confirm(productId, field, valueId)) {
      return { status: 'not_found' };
    }
    return { status: 'ok', value: await this.#store.values(productId) };
  }

  async importRuns(operator: OperatorContext): Promise<ProductProvenanceResult<ImportRun[]>> {
    if (!await this.#allowed(operator, 'import-runs')) {
      return { status: 'denied' };
    }
    return { status: 'ok', value: await this.#store.importRuns() };
  }

  async #allowed(operator: OperatorContext, target: string): Promise<boolean> {
    const result = await this.#gate.authorize({
      operatorId: operator.operatorId,
      roles: operator.roles as OperatorRole[],
      active: true,
      action: 'catalog:write',
      target,
      from: operator.origin,
      at: this.#clock.now(),
      locale: 'pt',
    });
    return result.status === 'accepted';
  }
}
