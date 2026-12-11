import { OperatorGate, type AuditRow, type OperatorRole } from '@x-nurse/domain';
import type { OperatorContext } from './catalog-editor';

export const categoryKinds = ['product', 'guide'] as const;
export type CategoryKind = (typeof categoryKinds)[number];

export type ContentCategory = {
  id: string;
  kind: CategoryKind;
  slug: string;
  nameEn: string;
  namePt: string;
  /** Product categories only; guide categories have no color. */
  color: string | null;
  /** Products or guide articles that reference the category. */
  usage: number;
};

export type CategoryFields = Pick<ContentCategory, 'slug' | 'nameEn' | 'namePt' | 'color'>;

export interface ContentCategoryStore {
  list(kind: CategoryKind): Promise<ContentCategory[]>;
  find(kind: CategoryKind, id: string): Promise<ContentCategory | null>;
  create(kind: CategoryKind, id: string, fields: CategoryFields): Promise<'created' | 'slug_taken'>;
  update(kind: CategoryKind, id: string, fields: CategoryFields): Promise<'saved' | 'slug_taken' | 'not_found'>;
  /** Deletes an unused category; 'in_use' when something references it at that moment. */
  remove(kind: CategoryKind, id: string): Promise<'deleted' | 'in_use' | 'not_found'>;
}

export type CategoryResult<T> =
  | ({ status: 'ok' } & T)
  | { status: 'denied' }
  | { status: 'not_found' }
  | { status: 'conflict'; code: 'slug_taken' | 'category_in_use' };

/**
 * Product and guide categories (003/FR-027, AC-027.1). Catalog editors and the super admin
 * write; support reads. Every call passes the role gate and is audited by kind and id; a
 * category that a product or article uses is never deleted.
 */
export default class ContentCategories {
  readonly #store: ContentCategoryStore;

  readonly #ids: { next(): string };

  readonly #clock: { now(): Date };

  readonly #gate: OperatorGate;

  constructor(ports: {
    store: ContentCategoryStore;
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
    kind: CategoryKind,
  ): Promise<CategoryResult<{ categories: ContentCategory[] }>> {
    if (!await this.#allowed(operator, 'catalog:read', `categories:${kind}`)) {
      return { status: 'denied' };
    }
    return { status: 'ok', categories: await this.#store.list(kind) };
  }

  async create(
    operator: OperatorContext,
    kind: CategoryKind,
    fields: CategoryFields,
  ): Promise<CategoryResult<{ category: ContentCategory }>> {
    if (!await this.#allowed(operator, 'catalog:write', `category:${kind}:${fields.slug}`)) {
      return { status: 'denied' };
    }
    const id = this.#ids.next();
    const outcome = await this.#store.create(kind, id, ContentCategories.#clean(kind, fields));
    return outcome === 'created' ? this.#found(kind, id) : { status: 'conflict', code: 'slug_taken' };
  }

  async update(
    operator: OperatorContext,
    kind: CategoryKind,
    id: string,
    fields: CategoryFields,
  ): Promise<CategoryResult<{ category: ContentCategory }>> {
    if (!await this.#allowed(operator, 'catalog:write', `category:${kind}:${id}`)) {
      return { status: 'denied' };
    }
    const outcome = await this.#store.update(kind, id, ContentCategories.#clean(kind, fields));
    if (outcome === 'slug_taken') {
      return { status: 'conflict', code: 'slug_taken' };
    }
    return outcome === 'saved' ? this.#found(kind, id) : { status: 'not_found' };
  }

  async remove(
    operator: OperatorContext,
    kind: CategoryKind,
    id: string,
  ): Promise<CategoryResult<{ id: string }>> {
    if (!await this.#allowed(operator, 'catalog:write', `category:${kind}:${id}:delete`)) {
      return { status: 'denied' };
    }
    const outcome = await this.#store.remove(kind, id);
    if (outcome === 'in_use') {
      return { status: 'conflict', code: 'category_in_use' };
    }
    return outcome === 'deleted' ? { status: 'ok', id } : { status: 'not_found' };
  }

  static #clean(kind: CategoryKind, fields: CategoryFields): CategoryFields {
    return {
      slug: fields.slug,
      nameEn: fields.nameEn.trim(),
      namePt: fields.namePt.trim(),
      color: kind === 'product' ? fields.color : null,
    };
  }

  async #found(
    kind: CategoryKind,
    id: string,
  ): Promise<CategoryResult<{ category: ContentCategory }>> {
    const category = await this.#store.find(kind, id);
    return category ? { status: 'ok', category } : { status: 'not_found' };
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
