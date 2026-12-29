import {
  CatalogPublication, OperatorGate, type OperatorAction, type OperatorRole,
} from '@x-nurse/domain';
import type {
  CatalogStore, CategoryRecord, Lifecycle, OperatorContext, ProductDraft, ProductPublication,
  ProductRecord, ProductType, ProductVisibility,
} from './catalog-ports';
import type { Clock, IdSource } from './ports';
import type SiteRefresh from './site-refresh';
import type { SiteRefreshState } from './site-refresh';

export type { OperatorContext } from './catalog-ports';

export type Denied = { status: 'denied' };

export type CatalogResult<T> =
| Denied
| { status: 'ok'; value: T }
| { status: 'not_found' }
| { status: 'conflict'; code: 'slug_taken' | 'category_missing' }
| { status: 'incomplete'; missing: string[] };

/** A publish answers the new version (003/FR-009) plus the site refresh state (002/FR-024). */
export type CatalogPublishResult =
| Denied
| { status: 'ok'; value: ProductRecord; version: number; siteRefresh: SiteRefreshState }
| { status: 'not_found' }
| { status: 'conflict'; code: 'slug_taken' | 'category_missing' }
| { status: 'incomplete'; missing: string[] };

/** Archiving keeps the publications as history, so it answers no version. */
export type CatalogArchiveResult =
| Denied
| { status: 'ok'; value: ProductRecord; siteRefresh: SiteRefreshState }
| { status: 'not_found' }
| { status: 'conflict'; code: 'slug_taken' | 'category_missing' }
| { status: 'incomplete'; missing: string[] };

const ok = <T>(value: T): { status: 'ok'; value: T } => ({ status: 'ok', value });

/**
 * Catalog editing for operators (003/FR-005 to FR-008, FR-027). Every call passes the role gate,
 * which writes one audit row per attempt; a wrong role is denied before any data is read.
 * Publishing refuses a product whose texts are missing in one language (005/FR-023).
 */
export default class CatalogEditor {
  readonly #store: CatalogStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  readonly #gate: OperatorGate;

  readonly #site: SiteRefresh | null;

  readonly #publication = new CatalogPublication();

  readonly #recommendations: {
    missingLinks(owner: { kind: 'product'; id: string }): Promise<string[]>;
    markPublished(owner: { kind: 'product'; id: string }, version: number): Promise<string[]>;
    restore(owner: { kind: 'product'; id: string }, version: number): Promise<void>;
  } | null;

  constructor(
    store: CatalogStore,
    clock: Clock,
    ids: IdSource,
    site: SiteRefresh | null = null,
    recommendations: {
      missingLinks(owner: { kind: 'product'; id: string }): Promise<string[]>;
      markPublished(owner: { kind: 'product'; id: string }, version: number): Promise<string[]>;
      restore(owner: { kind: 'product'; id: string }, version: number): Promise<void>;
    } | null = null,
  ) {
    this.#store = store;
    this.#clock = clock;
    this.#ids = ids;
    this.#site = site;
    this.#recommendations = recommendations;
    this.#gate = new OperatorGate((row) => store.audit(row));
  }

  /** 003/FR-003: the internal context workspace is restricted to catalog editors. */
  canManageHarmControl(
    operator: OperatorContext,
    operation: 'list' | 'add' | 'mark',
  ): Promise<boolean> {
    return this.#allowed(operator, 'catalog:write', `harm-control:${operation}`);
  }

  async categories(operator: OperatorContext): Promise<CatalogResult<CategoryRecord[]>> {
    if (!await this.#allowed(operator, 'catalog:read', 'categories')) {
      return { status: 'denied' };
    }
    return ok(await this.#store.categories());
  }

  async createCategory(
    operator: OperatorContext,
    input: Omit<CategoryRecord, 'id'>,
  ): Promise<CatalogResult<CategoryRecord>> {
    if (!await this.#allowed(operator, 'catalog:write', `category:${input.slug}`)) {
      return { status: 'denied' };
    }
    const category = { ...input, id: this.#ids.next() };
    const outcome = await this.#store.createCategory(category);
    return outcome === 'created' ? ok(category) : { status: 'conflict', code: 'slug_taken' };
  }

  async products(
    operator: OperatorContext,
    filter: { type?: ProductType; lifecycle?: Lifecycle },
  ): Promise<CatalogResult<ProductRecord[]>> {
    if (!await this.#allowed(operator, 'catalog:read', 'products')) {
      return { status: 'denied' };
    }
    return ok(await this.#store.products(filter));
  }

  async product(operator: OperatorContext, id: string): Promise<CatalogResult<ProductRecord>> {
    if (!await this.#allowed(operator, 'catalog:read', `product:${id}`)) {
      return { status: 'denied' };
    }
    const product = await this.#store.product(id);
    return product ? ok(product) : { status: 'not_found' };
  }

  /** Creates a draft. */
  async create(
    operator: OperatorContext,
    draft: ProductDraft,
  ): Promise<CatalogResult<ProductRecord>> {
    const id = this.#ids.next();
    return this.#save(operator, id, draft, true);
  }

  /** Saves an edit; the lifecycle stays as it is. */
  async update(
    operator: OperatorContext,
    id: string,
    draft: ProductDraft,
  ): Promise<CatalogResult<ProductRecord>> {
    return this.#save(operator, id, draft, false);
  }

  async publish(operator: OperatorContext, id: string): Promise<CatalogPublishResult> {
    if (!await this.#allowed(operator, 'catalog:write', `product:${id}:publish`)) {
      return { status: 'denied' };
    }
    const product = await this.#store.product(id);
    if (!product) {
      return { status: 'not_found' };
    }
    const missing = this.#publication.missingFields(product);
    if (missing.length > 0) {
      return { status: 'incomplete', missing };
    }
    const shelf = CatalogEditor.#shelfLifeTexts(product.guide);
    const missingDays = CatalogPublication.missingShelfLifeDays({
      sealedText: shelf.sealed,
      sealedDays: product.facts.sealedShelfDays,
      reconstitutedText: shelf.reconstituted,
      reconstitutedDays: product.facts.reconstitutedShelfDays,
    });
    if (missingDays.length > 0) {
      return { status: 'incomplete', missing: missingDays };
    }
    // 0019 item 12: a blend with a component link still open cannot be published; a later
    // import completes the link and lifts this refusal.
    const openComponents = product.type === 'blend'
      ? await this.#store.unresolvedBlendComponents(id)
      : [];
    if (openComponents.length > 0) {
      return { status: 'incomplete', missing: openComponents.map((sourceId) => `component:${sourceId}`) };
    }
    const unlinked = this.#recommendations
      ? await this.#recommendations.missingLinks({ kind: 'product', id })
      : [];
    if (unlinked.length > 0) {
      return { status: 'incomplete', missing: unlinked };
    }
    // 003/FR-009, AC-009.1 (decision 0019 item 13): the publish keeps an immutable publication
    // with the content snapshot; restoring an earlier version copies it back as a draft.
    const version = await this.#store.recordPublication(
      id,
      CatalogEditor.#snapshot(product),
      operator.operatorId,
      this.#clock.now(),
    );
    if (this.#recommendations) {
      const refused = await this.#recommendations.markPublished({ kind: 'product', id }, version);
      if (refused.length > 0) {
        await this.#store.discardPublication(id, version);
        return { status: 'incomplete', missing: refused };
      }
    }
    try {
      await this.#store.setLifecycle(id, { lifecycle: 'published', version, operator }, this.#clock.now());
    } catch (error) {
      // A failed audit rolls back activation. Keep this attempt out of the history so
      // a retry compares against the last published value and reuses the version.
      await this.#store.discardPublication(id, version);
      throw error;
    }
    const siteRefresh = await this.#confirmSite();
    const result = await this.#reload(id);
    return result.status === 'ok' ? { ...result, version, siteRefresh } : result;
  }

  /** The version history of a product (003/FR-009), newest first. */
  async history(
    operator: OperatorContext,
    id: string,
  ): Promise<CatalogResult<{ publications: ProductPublication[] }>> {
    if (!await this.#allowed(operator, 'catalog:read', `product:${id}:history`)) {
      return { status: 'denied' };
    }
    if (!await this.#store.product(id)) {
      return { status: 'not_found' };
    }
    return ok({ publications: await this.#store.publicationHistory(id) });
  }

  /**
   * Copies a publication into the working copy as a draft (AC-009.1); the publications do not
   * change. The product leaves the public catalog at once — restoring is a public-content
   * write, so the site refresh confirms it like a publish (002/FR-024).
   */
  async restore(
    operator: OperatorContext,
    id: string,
    version: number,
  ): Promise<CatalogArchiveResult> {
    if (!await this.#allowed(operator, 'catalog:write', `product:${id}:restore:${version}`)) {
      return { status: 'denied' };
    }
    const chosen = (await this.#store.publicationHistory(id))
      .find((publication) => publication.version === version);
    if (!chosen || !await this.#store.product(id)) {
      return { status: 'not_found' };
    }
    const outcome = await this.#store.saveProduct(id, chosen.snapshot, this.#clock.now(), false);
    if (outcome === 'not_found') {
      return { status: 'not_found' };
    }
    if (outcome !== 'saved') {
      return { status: 'conflict', code: outcome };
    }
    if (this.#recommendations) {
      await this.#recommendations.restore({ kind: 'product', id }, version);
    }
    await this.#store.setLifecycle(id, { lifecycle: 'draft' }, this.#clock.now());
    const siteRefresh = await this.#confirmSite();
    const result = await this.#reload(id);
    return result.status === 'ok' ? { ...result, siteRefresh } : result;
  }

  /** Archiving removes the product from the catalog for new items (003/FR-008). */
  async archive(operator: OperatorContext, id: string): Promise<CatalogArchiveResult> {
    if (!await this.#allowed(operator, 'catalog:write', `product:${id}:archive`)) {
      return { status: 'denied' };
    }
    if (!await this.#store.product(id)) {
      return { status: 'not_found' };
    }
    await this.#store.setLifecycle(id, { lifecycle: 'archived' }, this.#clock.now());
    const siteRefresh = await this.#confirmSite();
    const result = await this.#reload(id);
    return result.status === 'ok' ? { ...result, siteRefresh } : result;
  }

  /**
   * Group products waiting for review (decision 0019 item 17): every compounded product
   * without a review record.
   */
  async groupProductsForReview(
    operator: OperatorContext,
  ): Promise<CatalogResult<ProductRecord[]>> {
    if (!await this.#allowed(operator, 'catalog:read', 'group-products')) {
      return { status: 'denied' };
    }
    return ok(await this.#store.groupProductsForReview());
  }

  /**
   * The review of a group product (decision 0019 item 17): the catalog editor makes it public
   * or keeps it private, and the decision records who reviewed it and when. Making it public
   * does not publish it; it reaches the site only after a publish, like any other product.
   */
  async reviewGroupProduct(
    operator: OperatorContext,
    id: string,
    visibility: ProductVisibility,
  ): Promise<CatalogResult<ProductRecord>> {
    if (!await this.#allowed(operator, 'catalog:write', `product:${id}:review`)) {
      return { status: 'denied' };
    }
    const product = await this.#store.product(id);
    if (!product || !product.compounded) {
      return { status: 'not_found' };
    }
    const outcome = await this.#store.setReview(
      id,
      visibility,
      operator.operatorId,
      this.#clock.now(),
    );
    if (outcome === 'not_found') {
      return { status: 'not_found' };
    }
    return this.#reload(id);
  }

  async #save(
    operator: OperatorContext,
    id: string,
    draft: ProductDraft,
    create: boolean,
  ): Promise<CatalogResult<ProductRecord>> {
    if (!await this.#allowed(operator, 'catalog:write', `product:${create ? draft.slug : id}`)) {
      return { status: 'denied' };
    }
    const outcome = await this.#store.saveProduct(id, draft, this.#clock.now(), create);
    if (outcome === 'not_found') {
      return { status: 'not_found' };
    }
    if (outcome !== 'saved') {
      return { status: 'conflict', code: outcome };
    }
    return this.#reload(id);
  }

  /**
   * The signed site refresh of a public-content write (002/FR-024). Without a refresher (the
   * layout prototypes and pure catalog tests) the write reads as confirmed.
   */
  async #confirmSite(): Promise<SiteRefreshState> {
    return this.#site ? this.#site.confirm('catalog') : 'confirmed';
  }

  static #shelfLifeTexts(guide: unknown): { sealed: string | null; reconstituted: string | null } {
    if (typeof guide !== 'object' || guide === null || !('scalars' in guide)) {
      return { sealed: null, reconstituted: null };
    }
    const { scalars } = guide;
    if (typeof scalars !== 'object' || scalars === null) {
      return { sealed: null, reconstituted: null };
    }
    const text = (key: string): string | null => {
      const value = Reflect.get(scalars, key);
      return typeof value === 'string' ? value : null;
    };
    return { sealed: text('shelfLife'), reconstituted: text('reconstShelfLife') };
  }

  /** The content a publication snapshot holds: everything the editor writes. */
  static #snapshot(product: ProductRecord): ProductDraft {
    const guide = CatalogEditor.#guideTables(product.guide);
    return {
      slug: product.slug,
      name: product.name,
      type: product.type,
      categoryId: product.categoryId,
      facts: product.facts,
      texts: product.texts,
      doseFrequency: product.profile.doseFrequency,
      cycleMinWeeks: product.profile.cycleMinWeeks,
      cycleMaxWeeks: product.profile.cycleMaxWeeks,
      ...(guide.reconstitution === undefined ? {} : { reconstitution: guide.reconstitution }),
      ...(guide.syringe === undefined ? {} : { syringe: guide.syringe }),
    };
  }

  static #guideTables(guide: unknown): {
    reconstitution?: ProductDraft['reconstitution'];
    syringe?: ProductDraft['syringe'];
  } {
    if (typeof guide !== 'object' || guide === null) return {};
    const reconstitution = Reflect.get(guide, 'reconstitution');
    const syringe = Reflect.get(guide, 'syringe');
    return {
      ...(Array.isArray(reconstitution) ? { reconstitution } : {}),
      ...(typeof syringe === 'object' && syringe !== null && !Array.isArray(syringe)
        ? { syringe }
        : {}),
    };
  }

  async #reload(id: string): Promise<CatalogResult<ProductRecord>> {
    const product = await this.#store.product(id);
    return product ? ok(product) : { status: 'not_found' };
  }

  async #allowed(
    operator: OperatorContext,
    action: OperatorAction,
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
