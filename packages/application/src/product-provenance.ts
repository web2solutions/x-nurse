import {
  FieldConsistency, OperatorGate, type ConsistencyOutcome, type OperatorRole,
} from '@x-nurse/domain';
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
  factKind: string;
  citationCid: string | null;
  citationTitle: string | null;
  citationJournal: string | null;
  citationYear: number | null;
  citationPublicId: string | null;
  revision: number;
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

export type IdentityPair = {
  id: string;
  leftSlug: string;
  rightSlug: string;
  reason: string;
  status: 'open' | 'resolved';
  recordedAt: Date;
};

export type ProvenanceField = {
  field: string;
  outcome: ConsistencyOutcome;
};

export type ProductProvenanceView = {
  values: ProductFieldValue[];
  fields: ProvenanceField[];
  identityPairs: IdentityPair[];
};

export type OpenIssue = {
  kind: 'conflict' | 'gap' | 'identity';
  productId: string | null;
  slug: string | null;
  name: string | null;
  field: string | null;
  leftSlug: string | null;
  rightSlug: string | null;
  reason: string | null;
};

export type ImportedProduct = {
  id: string;
  slug: string;
  name: string;
};

export interface ProductProvenanceStore {
  values(productId: string): Promise<ProductFieldValue[]>;
  valuesFor(productIds: readonly string[]): Promise<ProductFieldValue[]>;
  confirm(
    productId: string,
    field: string,
    valueId: string,
    revision: number,
  ): Promise<'ok' | 'missing' | 'stale' | 'invalid'>;
  importRuns(): Promise<ImportRun[]>;
  recordImportRun(run: ImportRun): Promise<void>;
  importedProducts(): Promise<ImportedProduct[]>;
  identityPairs(slug?: string): Promise<IdentityPair[]>;
}

export type ProductProvenanceResult<T> =
  | { status: 'ok'; value: T }
  | { status: 'denied' }
  | { status: 'not_found' };

export type ProductProvenanceConfirmResult =
  | ProductProvenanceResult<ProductProvenanceView>
  | { status: 'stale' }
  | { status: 'invalid' };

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
  ): Promise<ProductProvenanceResult<ProductProvenanceView>> {
    if (!await this.#allowed(operator, `product:${productId}:provenance`, 'catalog:provenance')) {
      return { status: 'denied' };
    }
    const product = await this.#catalog.product(productId);
    if (!product) {
      return { status: 'not_found' };
    }
    return { status: 'ok', value: await this.#view(productId, product.slug) };
  }

  async confirm(
    operator: OperatorContext,
    productId: string,
    field: string,
    valueId: string,
    revision: number,
  ): Promise<ProductProvenanceConfirmResult> {
    if (!await this.#allowed(operator, `product:${productId}:provenance-confirm`, 'catalog:write')) {
      return { status: 'denied' };
    }
    const product = await this.#catalog.product(productId);
    if (!product) {
      return { status: 'not_found' };
    }
    const confirmed = await this.#store.confirm(productId, field, valueId, revision);
    if (confirmed === 'missing') {
      return { status: 'not_found' };
    }
    if (confirmed === 'stale') {
      return { status: 'stale' };
    }
    if (confirmed === 'invalid') {
      return { status: 'invalid' };
    }
    return { status: 'ok', value: await this.#view(productId, product.slug) };
  }

  async importRuns(operator: OperatorContext): Promise<ProductProvenanceResult<ImportRun[]>> {
    if (!await this.#allowed(operator, 'import-runs', 'catalog:provenance')) {
      return { status: 'denied' };
    }
    return { status: 'ok', value: await this.#store.importRuns() };
  }

  async openIssues(operator: OperatorContext): Promise<ProductProvenanceResult<OpenIssue[]>> {
    if (!await this.#allowed(operator, 'provenance-issues', 'catalog:provenance')) {
      return { status: 'denied' };
    }
    const products = await this.#store.importedProducts();
    const values = await this.#store.valuesFor(products.map((product) => product.id));
    const issues: OpenIssue[] = [];
    products.forEach((product) => {
      const rows = values.filter((row) => row.productId === product.id);
      FieldConsistency.expectedFields.forEach((field) => {
        const outcome = FieldConsistency.outcome(
          field,
          rows.filter((row) => row.field === field),
        );
        if (outcome === 'conflict' || outcome === 'gap') {
          issues.push({
            kind: outcome,
            productId: product.id,
            slug: product.slug,
            name: product.name,
            field,
            leftSlug: null,
            rightSlug: null,
            reason: null,
          });
        }
      });
    });
    const pairs = await this.#store.identityPairs();
    pairs.filter((pair) => pair.status === 'open').forEach((pair) => {
      issues.push({
        kind: 'identity',
        productId: null,
        slug: null,
        name: null,
        field: null,
        leftSlug: pair.leftSlug,
        rightSlug: pair.rightSlug,
        reason: pair.reason,
      });
    });
    return { status: 'ok', value: issues };
  }

  async #view(productId: string, slug: string): Promise<ProductProvenanceView> {
    const values = await this.#store.values(productId);
    const fields = [
      ...new Set([
        ...FieldConsistency.expectedFields,
        ...values.map((row) => row.field),
      ]),
    ].map((field) => ({
      field,
      outcome: FieldConsistency.outcome(
        field,
        values.filter((row) => row.field === field),
      ),
    }));
    return {
      values,
      fields,
      identityPairs: await this.#store.identityPairs(slug),
    };
  }

  async #allowed(
    operator: OperatorContext,
    target: string,
    action: 'catalog:write' | 'catalog:provenance',
  ): Promise<boolean> {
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
    return result.status === 'accepted';
  }
}
