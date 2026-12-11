import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

/** At most six suggested pairs per category (003/FR-028, 005/FR-008). */
export const pairLimit = 6;

export type ComparisonPair = {
  id: string;
  categoryId: string;
  first: { id: string; slug: string; name: string };
  second: { id: string; slug: string; name: string };
  createdAt: Date;
};

export type PairOutcome = 'added' | 'not_found' | 'not_eligible' | 'pair_exists' | 'pair_limit';

export interface ComparisonPairStore {
  list(categoryId: string): Promise<ComparisonPair[]>;
  /**
   * Adds the pair while holding the category row lock: both products must be published and of
   * the category, the pair new, and the category under the limit.
   */
  add(pair: {
    id: string; categoryId: string; first: string; second: string; by: string; at: Date;
  }, limit: number): Promise<PairOutcome>;
  remove(id: string): Promise<boolean>;
  /** The public suggestions of a category, by its slug; only published products. */
  visible(categorySlug: string): Promise<ComparisonPair[]>;
}

export type PairResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'conflict'; code: 'not_eligible' | 'pair_exists' | 'pair_limit' | 'same_product' };

/**
 * Curated comparison pairs (003/FR-028, AC-028.1). Editors and the super admin add and remove;
 * support reads. Calls pass the role gate and are audited by category and pair.
 */
export default class ComparisonPairs {
  readonly #store: ComparisonPairStore;

  readonly #ids: { next(): string };

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  constructor(ports: {
    store: ComparisonPairStore;
    ids: { next(): string };
    clock: { now(): Date };
    saveAudit: (row: AuditRow) => Promise<void>;
  }) {
    this.#store = ports.store;
    this.#ids = ports.ids;
    this.#clock = ports.clock;
    this.#gate = new OperatorGate(ports.saveAudit);
  }

  async list(
    operator: OperatorContext,
    categoryId: string,
  ): Promise<PairResult<{ pairs: ComparisonPair[] }>> {
    if (!await this.#allowed(operator, 'catalog:read', `pairs:${categoryId}`)) {
      return { status: 'denied' };
    }
    return { status: 'ok', pairs: await this.#store.list(categoryId) };
  }

  async add(
    operator: OperatorContext,
    categoryId: string,
    products: [string, string],
  ): Promise<PairResult<{ pairs: ComparisonPair[] }>> {
    if (!await this.#allowed(operator, 'catalog:write', `pairs:${categoryId}:add`)) {
      return { status: 'denied' };
    }
    if (products[0] === products[1]) {
      return { status: 'conflict', code: 'same_product' };
    }
    const [first, second] = [...products].sort() as [string, string];
    const outcome = await this.#store.add({
      id: this.#ids.next(),
      categoryId,
      first,
      second,
      by: operator.operatorId,
      at: this.#clock.now(),
    }, pairLimit);
    if (outcome === 'not_found') {
      return { status: 'not_found' };
    }
    if (outcome !== 'added') {
      return { status: 'conflict', code: outcome };
    }
    return { status: 'ok', pairs: await this.#store.list(categoryId) };
  }

  async remove(
    operator: OperatorContext,
    categoryId: string,
    id: string,
  ): Promise<PairResult<{ pairs: ComparisonPair[] }>> {
    if (!await this.#allowed(operator, 'catalog:write', `pairs:${categoryId}:${id}:remove`)) {
      return { status: 'denied' };
    }
    if (!await this.#store.remove(id)) {
      return { status: 'not_found' };
    }
    return { status: 'ok', pairs: await this.#store.list(categoryId) };
  }

  visible(categorySlug: string): Promise<ComparisonPair[]> {
    return this.#store.visible(categorySlug);
  }

  async #allowed(
    operator: OperatorContext,
    action: 'catalog:read' | 'catalog:write',
    target: string,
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
