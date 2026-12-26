import type {
  AttemptLimits, DeletionRequest, DeletionRequests, DeletionResult, OperatorContext,
  OperatorSignIn,
} from '@x-nurse/application';
import {
  deletionCompleteInputSchema, deletionConfirmInputSchema, deletionInputSchema,
  deletionPreviewInputSchema,
} from '@x-nurse/contracts';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

function fieldsOf(issues: { path: PropertyKey[] }[]): string[] {
  return [...new Set(issues.map((issue) => String(issue.path[0] ?? 'body')))];
}

function view(request: DeletionRequest) {
  const iso = (value: Date | null) => (value === null ? null : value.toISOString());
  return {
    id: request.id,
    accountId: request.accountId,
    accountEmail: request.accountEmail,
    memberId: request.memberId,
    memberName: request.memberName,
    state: request.state,
    reason: request.reason,
    requestedVia: request.requestedVia,
    requestedByOperatorEmail: request.requestedByOperatorEmail,
    requestedAt: request.requestedAt.toISOString(),
    expiresAt: request.expiresAt.toISOString(),
    confirmedAt: iso(request.confirmedAt),
    closedAt: iso(request.closedAt),
  };
}

/**
 * Deletion request routes (003/FR-013, AC-013.1). The operator routes go through the use case,
 * which gates and audits; the account's confirmation has no session, is keyed by the mailed
 * token, and is rate limited like the other public token routes.
 */
export default class DeletionController {
  readonly #deletions: DeletionRequests;

  readonly #operators: OperatorSignIn;

  readonly #limits: AttemptLimits;

  constructor(deletions: DeletionRequests, operators: OperatorSignIn, limits: AttemptLimits) {
    this.#deletions = deletions;
    this.#operators = operators;
    this.#limits = limits;
  }

  /** GET /v1/admin/deletions */
  async list(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => DeletionController.#answer(
      await this.#deletions.list(operator),
      (value) => ({ requests: value.requests.map(view) }),
    ));
  }

  /** POST /v1/admin/deletions */
  async request(request: ApiRequest): Promise<ApiResponse> {
    const input = deletionInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', fieldsOf(input.error.issues));
    }
    return this.#operator(request, async (operator) => DeletionController.#answer(
      await this.#deletions.request(operator, input.data),
      (value) => ({ request: view(value.request), mailSent: value.mailSent }),
      201,
    ));
  }

  /** POST /v1/admin/deletions/:id/cancel */
  async cancel(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    if (!uuid.test(id)) {
      return fail(404, 'not_found');
    }
    return this.#operator(request, async (operator) => DeletionController.#answer(
      await this.#deletions.cancel(operator, id),
      (value) => view(value.request),
    ));
  }

  /** POST /v1/admin/deletions/:id/complete — the typed e-mail must match the account. */
  async complete(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    if (!uuid.test(id)) {
      return fail(404, 'not_found');
    }
    const input = deletionCompleteInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['confirmEmail']);
    }
    return this.#operator(request, async (operator) => DeletionController.#answer(
      await this.#deletions.complete(operator, id, input.data.confirmEmail),
      (value) => view(value.request),
    ));
  }

  /** POST /v1/app/deletion/confirm — no session; the mailed token is the key. */
  async confirm(request: ApiRequest): Promise<ApiResponse> {
    if (!await this.#limits.allow('confirm', addressOf(request))) {
      return rateLimited;
    }
    const input = deletionConfirmInputSchema.safeParse(request.body);
    const result = input.success ? await this.#deletions.confirm(input.data.token) : 'rejected';
    return result === 'confirmed' ? { status: 204, body: null } : fail(400, 'invalid_token');
  }

  /** POST /v1/app/deletion/preview — what the mailed token opens: the account or the member. */
  async preview(request: ApiRequest): Promise<ApiResponse> {
    if (!await this.#limits.allow('confirm', addressOf(request))) {
      return rateLimited;
    }
    const input = deletionPreviewInputSchema.safeParse(request.body);
    const result = input.success ? await this.#deletions.preview(input.data.token) : { status: 'rejected' };
    return 'kind' in result
      ? { status: 200, body: { kind: result.kind, target: result.target } }
      : fail(400, 'invalid_token');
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
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`;
    return work({ operatorId: session.id, roles: session.roles, origin: origin.trim() });
  }

  static #answer<T>(
    result: DeletionResult<T>,
    body: (value: T) => unknown,
    status = 200,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return { status, body: body(result as unknown as T) };
      case 'denied':
        return fail(403, 'role_denied');
      case 'not_found':
        return fail(404, 'not_found');
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      default:
        return fail(409, result.code);
    }
  }
}
