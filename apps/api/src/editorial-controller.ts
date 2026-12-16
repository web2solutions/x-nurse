import type {
  EditorialDesk, EditorialEntry, EditorialKind, OperatorSignIn, Publication, PublicEntry,
} from '@x-nurse/application';
import {
  editorialDraftSchema, editorialFieldSchemas, editorialKindSchema, restoreInputSchema,
} from '@x-nurse/contracts';
import {
  answer, asOperator, fail, fieldsOf, uuidPattern,
} from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

const iso = (value: Date | null) => (value === null ? null : value.toISOString());

function entryView(entry: EditorialEntry) {
  return {
    ...entry,
    updatedAt: entry.updatedAt.toISOString(),
    publishedAt: iso(entry.publishedAt),
    withdrawnAt: iso(entry.withdrawnAt),
  };
}

function publicationView(publication: Publication) {
  return {
    ...publication,
    publishedAt: publication.publishedAt.toISOString(),
    visibleFrom: publication.visibleFrom.toISOString(),
  };
}

function publicView(entry: PublicEntry) {
  return { ...entry, visibleFrom: entry.visibleFrom.toISOString() };
}

type Target = { kind: EditorialKind; id: string } | null;

/**
 * Glossary, guide article and news routes (003/FR-009, FR-010, FR-025, FR-026). Each kind
 * validates its own fields; the use case gates, audits, and enforces the publish rule. The
 * public route has no session and returns only visible publications.
 */
export default class EditorialController {
  readonly #desk: EditorialDesk;

  readonly #operators: OperatorSignIn;

  constructor(desk: EditorialDesk, operators: OperatorSignIn) {
    this.#desk = desk;
    this.#operators = operators;
  }

  /** GET /v1/admin/editorial/:kind */
  async list(request: ApiRequest): Promise<ApiResponse> {
    const kind = editorialKindSchema.safeParse(request.params?.kind);
    if (!kind.success) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.list(operator, kind.data),
      (value) => ({ entries: value.entries.map(entryView) }),
    ));
  }

  /** POST /v1/admin/editorial/:kind */
  async create(request: ApiRequest): Promise<ApiResponse> {
    const kind = editorialKindSchema.safeParse(request.params?.kind);
    if (!kind.success) {
      return fail(404, 'not_found');
    }
    return this.#withDraft(request, kind.data, async (operator, draft) => answer(
      await this.#desk.create(operator, kind.data, draft),
      (value) => entryView(value.entry),
      201,
    ));
  }

  /** PUT /v1/admin/editorial/:kind/:id */
  async save(request: ApiRequest): Promise<ApiResponse> {
    const target = EditorialController.#target(request);
    if (!target) {
      return fail(404, 'not_found');
    }
    return this.#withDraft(request, target.kind, async (operator, draft) => answer(
      await this.#desk.save(operator, target.kind, target.id, draft),
      (value) => entryView(value.entry),
    ));
  }

  /** POST /v1/admin/editorial/:kind/:id/publish — 422 names the missing fields. */
  publish(request: ApiRequest): Promise<ApiResponse> {
    return this.#act(request, (operator, target) => this.#desk.publish(
      operator,
      target.kind,
      target.id,
    ));
  }

  /** POST /v1/admin/editorial/:kind/:id/withdraw */
  withdraw(request: ApiRequest): Promise<ApiResponse> {
    return this.#act(request, (operator, target) => this.#desk.withdraw(
      operator,
      target.kind,
      target.id,
    ));
  }

  /** POST /v1/admin/editorial/:kind/:id/restore — copies a version into the working copy. */
  async restore(request: ApiRequest): Promise<ApiResponse> {
    const input = restoreInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['version']);
    }
    return this.#act(request, (operator, target) => this.#desk.restore(
      operator,
      target.kind,
      target.id,
      input.data.version,
    ));
  }

  /** GET /v1/admin/editorial/:kind/:id/history */
  async history(request: ApiRequest): Promise<ApiResponse> {
    const target = EditorialController.#target(request);
    if (!target) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.history(operator, target.kind, target.id),
      (value) => ({ publications: value.publications.map(publicationView) }),
    ));
  }

  /** GET /v1/public/editorial/:kind */
  async visible(request: ApiRequest): Promise<ApiResponse> {
    const kind = editorialKindSchema.safeParse(request.params?.kind);
    if (!kind.success) {
      return fail(404, 'not_found');
    }
    const entries = await this.#desk.visible(kind.data);
    return { status: 200, body: { entries: entries.map(publicView) } };
  }

  async #act(
    request: ApiRequest,
    work: (
      operator: Parameters<Parameters<typeof asOperator>[2]>[0],
      target: NonNullable<Target>,
    ) => ReturnType<EditorialDesk['publish']> | ReturnType<EditorialDesk['restore']>,
  ): Promise<ApiResponse> {
    const target = EditorialController.#target(request);
    if (!target) {
      return fail(404, 'not_found');
    }
    return asOperator(this.#operators, request, async (operator) => answer(
      await work(operator, target),
      (value) => ({
        ...entryView(value.entry),
        ...('siteRefresh' in value ? { siteRefresh: value.siteRefresh } : {}),
      }),
    ));
  }

  async #withDraft(
    request: ApiRequest,
    kind: EditorialKind,
    work: (
      operator: Parameters<Parameters<typeof asOperator>[2]>[0],
      draft: { slug: string; fields: Record<string, string | string[] | null> },
    ) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const draft = editorialDraftSchema.safeParse(request.body);
    const fields = editorialFieldSchemas[kind].safeParse(draft.success ? draft.data.fields : null);
    if (!draft.success) {
      return fail(400, 'validation_failed', fieldsOf(draft.error.issues));
    }
    if (!fields.success) {
      return fail(400, 'validation_failed', fieldsOf(fields.error.issues));
    }
    const values = fields.data as Record<string, string | string[] | null | undefined>;
    const clean = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, value ?? null]),
    );
    const { slug } = draft.data;
    return asOperator(
      this.#operators,
      request,
      (operator) => work(operator, { slug, fields: clean }),
    );
  }

  static #target(request: ApiRequest): Target {
    const kind = editorialKindSchema.safeParse(request.params?.kind);
    const id = request.params?.id ?? '';
    return kind.success && uuidPattern.test(id) ? { kind: kind.data, id } : null;
  }
}
