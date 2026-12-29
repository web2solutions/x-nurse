import type {
  CatalogArchiveResult, CatalogEditor, CatalogResult, CatalogPublishResult, IdentityPair,
  ImportRun, OpenIssue, OperatorContext, OperatorSignIn, ProductDraft, ProductFieldValue,
  ProductProvenance, ProductProvenanceView, ProductPublication, ProductRecord, PublicCatalogStore,
} from '@x-nurse/application';
import {
  categoryInputSchema, confirmProductFieldSchema, lifecycles, peptideGuideSchema,
  productInputSchema, productRestoreInputSchema, productTypes, reviewGroupProductInputSchema,
  type Lifecycle, type ProductType,
} from '@x-nurse/contracts';
import type { z } from 'zod';
import { addressOf, type ApiRequest, type ApiResponse } from './router';
import PublicCatalogProjection from './public-catalog-projection';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Catalog routes (XNU-80). Admin routes need an operator session and pass the role gate, which
 * audits every attempt; a wrong role gets 403 role_denied. Public routes read through the
 * database role that sees only published products, at request time, so a publication shows on
 * the next load of the site (005/FR-019).
 */
export default class CatalogController {
  readonly #catalog: CatalogEditor;

  readonly #operators: OperatorSignIn;

  readonly #public: PublicCatalogStore;

  readonly #publicProjection: PublicCatalogProjection;

  readonly #provenance: ProductProvenance;

  constructor(
    catalog: CatalogEditor,
    operators: OperatorSignIn,
    publicCatalog: PublicCatalogStore,
    publicProjection: PublicCatalogProjection,
    provenance: ProductProvenance,
  ) {
    this.#catalog = catalog;
    this.#operators = operators;
    this.#public = publicCatalog;
    this.#publicProjection = publicProjection;
    this.#provenance = provenance;
  }

  async provenance(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#provenance.values(operator, request.params?.id ?? '');
      if (result.status === 'denied') return fail(403, 'role_denied');
      if (result.status === 'not_found') return fail(404, 'not_found');
      return { status: 200, body: CatalogController.#provenanceBody(result.value) };
    });
  }

  async confirmProvenance(request: ApiRequest): Promise<ApiResponse> {
    const input = confirmProductFieldSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed');
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#provenance.confirm(
        operator,
        request.params?.id ?? '',
        input.data.field,
        input.data.valueId,
        input.data.revision,
      );
      if (result.status === 'denied') return fail(403, 'role_denied');
      if (result.status === 'not_found') return fail(404, 'not_found');
      if (result.status === 'stale') return fail(409, 'stale_confirmation');
      if (result.status === 'invalid') return fail(400, 'validation_failed');
      return { status: 200, body: CatalogController.#provenanceBody(result.value) };
    });
  }

  async importRuns(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#provenance.importRuns(operator);
      if (result.status === 'denied') return fail(403, 'role_denied');
      if (result.status === 'not_found') return fail(404, 'not_found');
      return { status: 200, body: { runs: result.value.map(CatalogController.#importRun) } };
    });
  }

  async provenanceIssues(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#provenance.openIssues(operator);
      if (result.status === 'denied') return fail(403, 'role_denied');
      if (result.status === 'not_found') return fail(404, 'not_found');
      return { status: 200, body: { issues: result.value.map(CatalogController.#issue) } };
    });
  }

  async categories(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.categories(operator),
      (categories) => ({ categories }),
    ));
  }

  async createCategory(request: ApiRequest): Promise<ApiResponse> {
    const input = categoryInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CatalogController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.createCategory(operator, input.data),
      (category) => category,
      201,
    ));
  }

  async products(request: ApiRequest): Promise<ApiResponse> {
    const type = CatalogController.#type(request.query.get('type'));
    const lifecycle = request.query.get('lifecycle');
    const filter = {
      ...(type ? { type } : {}),
      ...((lifecycles as readonly string[]).includes(lifecycle ?? '') ? { lifecycle: lifecycle as Lifecycle } : {}),
    };
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.products(operator, filter),
      (products) => ({ products: products.map(CatalogController.#product) }),
    ));
  }

  async product(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.product(operator, request.params?.id ?? ''),
      CatalogController.#product,
    ));
  }

  async create(request: ApiRequest): Promise<ApiResponse> {
    const input = productInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CatalogController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.create(operator, CatalogController.#draft(input.data)),
      CatalogController.#product,
      201,
    ));
  }

  async update(request: ApiRequest): Promise<ApiResponse> {
    const input = productInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CatalogController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.update(
        operator,
        request.params?.id ?? '',
        CatalogController.#draft(input.data),
      ),
      CatalogController.#product,
    ));
  }

  async publish(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => CatalogController.#writeAnswer(
      await this.#catalog.publish(operator, request.params?.id ?? ''),
      CatalogController.#product,
    ));
  }

  async archive(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => CatalogController.#writeAnswer(
      await this.#catalog.archive(operator, request.params?.id ?? ''),
      CatalogController.#product,
    ));
  }

  /** GET /v1/admin/catalog/products/:id/history — the version history (003/FR-009). */
  async history(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.history(operator, request.params?.id ?? ''),
      ({ publications }) => ({
        publications: publications.map(CatalogController.#publication),
      }),
    ));
  }

  /** POST /v1/admin/catalog/products/:id/restore — copies a version into the draft (AC-009.1). */
  async restore(request: ApiRequest): Promise<ApiResponse> {
    const input = productRestoreInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CatalogController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => CatalogController.#writeAnswer(
      await this.#catalog.restore(operator, request.params?.id ?? '', input.data.version),
      CatalogController.#product,
    ));
  }

  /** GET /v1/admin/catalog/group-products — the review queue of group products (0019 item 17). */
  async groupProductsForReview(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.groupProductsForReview(operator),
      (products) => ({ products: products.map(CatalogController.#product) }),
    ));
  }

  /**
   * POST /v1/admin/catalog/products/:id/review — records the review of a group product:
   * make it public or keep it private, with who and when (0019 item 17).
   */
  async reviewGroupProduct(request: ApiRequest): Promise<ApiResponse> {
    const input = reviewGroupProductInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CatalogController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => CatalogController.#answer(
      await this.#catalog.reviewGroupProduct(
        operator,
        request.params?.id ?? '',
        input.data.visibility,
      ),
      CatalogController.#product,
    ));
  }

  async publicProducts(request: ApiRequest): Promise<ApiResponse> {
    const products = await this.#public.publishedProducts(CatalogController.#type(request.query.get('type')));
    return {
      status: 200,
      body: {
        products: products.flatMap((product) => {
          const projected = this.#publicProjection.summary(product);
          return projected ? [projected] : [];
        }),
      },
    };
  }

  async publicProduct(request: ApiRequest): Promise<ApiResponse> {
    const product = await this.#public.publishedProduct(request.params?.slug ?? '');
    const projected = product ? this.#publicProjection.product(product) : null;
    return projected ? { status: 200, body: projected } : fail(404, 'not_found');
  }

  async publicCategories(): Promise<ApiResponse> {
    return { status: 200, body: { categories: await this.#public.categories() } };
  }

  async #operator(
    request: ApiRequest,
    work: (operator: OperatorContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#operators.session(token) : null;
    if (session) request.identify?.(session.id);
    if (!session) {
      return fail(401, 'session_ended');
    }
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
    return work({ operatorId: session.id, roles: session.roles, origin });
  }

  static #answer<T>(
    result: CatalogResult<T>,
    body: (value: T) => unknown,
    status = 200,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return { status, body: body(result.value) };
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      case 'conflict':
        return fail(409, result.code);
      default:
        return fail(422, 'translation_missing', result.missing);
    }
  }

  /** The publish and archive answer: the product plus the site refresh state (002/FR-024). */
  static #writeAnswer(
    result: CatalogPublishResult | CatalogArchiveResult,
    body: (product: ProductRecord) => unknown,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return {
          status: 200,
          body: {
            ...(body(result.value) as object),
            // The publish names the version it kept (003/FR-009); the archive does not.
            ...('version' in result ? { version: result.version } : {}),
            siteRefresh: result.siteRefresh,
          },
        };
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      case 'conflict':
        return fail(409, result.code);
      default:
        return fail(422, 'translation_missing', result.missing);
    }
  }

  /** Drops empty language entries, so a missing text is absent rather than undefined. */
  static #draft(input: z.output<typeof productInputSchema>): ProductDraft {
    const texts: ProductDraft['texts'] = {};
    // Every guide kind the contract accepts (006 §8); unchanged kinds simply have no entry.
    (Object.keys(productInputSchema.shape.texts.shape) as (keyof ProductDraft['texts'])[])
      .forEach((kind) => {
        const entry = Object.fromEntries(Object.entries(input.texts[kind] ?? {})
          .filter((pair): pair is [string, string] => typeof pair[1] === 'string' && pair[1] !== ''));
        if (Object.keys(entry).length > 0) {
          texts[kind] = entry;
        }
      });
    return {
      slug: input.slug,
      name: input.name,
      type: input.type,
      categoryId: input.categoryId,
      facts: input.facts,
      texts,
      ...(input.doseFrequency === undefined ? {} : { doseFrequency: input.doseFrequency }),
      ...(input.cycleMinWeeks === undefined ? {} : { cycleMinWeeks: input.cycleMinWeeks }),
      ...(input.cycleMaxWeeks === undefined ? {} : { cycleMaxWeeks: input.cycleMaxWeeks }),
      ...(input.reconstitution === undefined ? {} : { reconstitution: input.reconstitution }),
      ...(input.syringe === undefined ? {} : { syringe: input.syringe }),
    };
  }

  static #product(product: ProductRecord): unknown {
    const publicGuide = peptideGuideSchema.safeParse(product.guide);
    return {
      ...CatalogController.#summary(product),
      ...(publicGuide.success ? { guide: publicGuide.data } : {}),
    };
  }

  static #publication(publication: ProductPublication): unknown {
    return {
      version: publication.version,
      snapshot: publication.snapshot,
      publishedBy: publication.publishedBy,
      publishedAt: publication.publishedAt.toISOString(),
    };
  }

  static #summary(product: ProductRecord) {
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      type: product.type,
      categoryId: product.categoryId,
      lifecycle: product.lifecycle,
      facts: product.facts,
      texts: product.texts,
      updatedAt: product.updatedAt.toISOString(),
      publishedAt: product.publishedAt ? product.publishedAt.toISOString() : null,
      compounded: product.compounded,
      visibility: product.visibility,
      creatorGroupId: product.creatorGroupId,
      reviewedBy: product.reviewedBy,
      reviewedAt: product.reviewedAt ? product.reviewedAt.toISOString() : null,
      components: product.components,
      contentOrigin: product.contentOrigin,
      importedAt: product.importedAt ? product.importedAt.toISOString() : null,
      profile: product.profile,
      scientificName: product.scientificName ?? null,
    };
  }

  static #provenanceBody(view: ProductProvenanceView) {
    return {
      values: view.values.map(CatalogController.#fieldValue),
      fields: view.fields,
      identityPairs: view.identityPairs.map(CatalogController.#pair),
    };
  }

  static #fieldValue(value: ProductFieldValue) {
    return {
      id: value.id,
      field: value.field,
      value: value.value,
      class: value.class,
      sourceKey: value.sourceKey,
      importedAt: value.importedAt.toISOString(),
      chosen: value.chosen,
      confirmed: value.confirmed,
      factKind: value.factKind,
      citationCid: value.citationCid,
      citationTitle: value.citationTitle,
      citationJournal: value.citationJournal,
      citationYear: value.citationYear,
      citationPublicId: value.citationPublicId,
      revision: value.revision,
    };
  }

  static #pair(pair: IdentityPair) {
    return {
      id: pair.id,
      leftSlug: pair.leftSlug,
      rightSlug: pair.rightSlug,
      reason: pair.reason,
      status: pair.status,
      recordedAt: pair.recordedAt.toISOString(),
    };
  }

  static #issue(issue: OpenIssue) {
    return { ...issue };
  }

  static #importRun(run: ImportRun) {
    return {
      id: run.id,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
      status: run.status,
      createdCount: run.createdCount,
      updatedCount: run.updatedCount,
      skippedCount: run.skippedCount,
      failedCount: run.failedCount,
    };
  }

  static #type(value: string | null): ProductType | undefined {
    return (productTypes as readonly string[]).includes(value ?? '') ? value as ProductType : undefined;
  }

  static #fields(issues: { path: PropertyKey[] }[]): string[] {
    return [...new Set(issues.map((issue) => issue.path.map(String).join('.')))];
  }
}
