import type {
  AttemptLimits, OperatorAdmin, OperatorAdminResult, OperatorContext, OperatorListing,
  OperatorSignIn,
} from '@x-nurse/application';
import {
  acceptInviteInputSchema, operatorActiveInputSchema, operatorInviteInputSchema,
  operatorRolesInputSchema,
} from '@x-nurse/contracts';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * Operator administration routes (003/FR-004, AC-004.1). The use case passes the role gate and
 * audits; the controller parses, maps refusals, and serializes. The invite acceptance is the
 * only route without a session: the single-use token is the key, and it is rate limited.
 */
export default class OperatorAdminController {
  readonly #admin: OperatorAdmin;

  readonly #operators: OperatorSignIn;

  readonly #limits: AttemptLimits;

  constructor(admin: OperatorAdmin, operators: OperatorSignIn, limits: AttemptLimits) {
    this.#admin = admin;
    this.#operators = operators;
    this.#limits = limits;
  }

  /** GET /v1/admin/operators */
  async list(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#admin.list(operator);
      return OperatorAdminController.#answer(result, (operators) => ({
        operators: operators.map(OperatorAdminController.#listing),
      }));
    });
  }

  /** POST /v1/admin/operators — invite by e-mail with at least one role. */
  async invite(request: ApiRequest): Promise<ApiResponse> {
    const input = operatorInviteInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', OperatorAdminController.#fields(input.error.issues));
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#admin.invite(operator, input.data);
      return OperatorAdminController.#answer(result, (value) => ({
        operator: OperatorAdminController.#listing(value.operator),
        mailSent: value.mailSent,
      }), 201);
    });
  }

  /** POST /v1/admin/operators/:id/invite — a fresh link for an operator without a password. */
  async resendInvite(request: ApiRequest): Promise<ApiResponse> {
    const id = OperatorAdminController.#id(request);
    if (!id) {
      return fail(404, 'not_found');
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#admin.resendInvite(operator, id);
      return OperatorAdminController.#answer(result, (value) => ({
        operator: OperatorAdminController.#listing(value.operator),
        mailSent: value.mailSent,
      }));
    });
  }

  /** PUT /v1/admin/operators/:id/roles */
  async setRoles(request: ApiRequest): Promise<ApiResponse> {
    const id = OperatorAdminController.#id(request);
    if (!id) {
      return fail(404, 'not_found');
    }
    const input = operatorRolesInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['roles']);
    }
    return this.#operator(request, async (operator) => OperatorAdminController.#answer(
      await this.#admin.setRoles(operator, id, input.data.roles),
      OperatorAdminController.#listing,
    ));
  }

  /** PUT /v1/admin/operators/:id/active */
  async setActive(request: ApiRequest): Promise<ApiResponse> {
    const id = OperatorAdminController.#id(request);
    if (!id) {
      return fail(404, 'not_found');
    }
    const input = operatorActiveInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', ['active']);
    }
    return this.#operator(request, async (operator) => OperatorAdminController.#answer(
      await this.#admin.setActive(operator, id, input.data.active),
      OperatorAdminController.#listing,
    ));
  }

  /** POST /v1/admin/auth/invite/accept — sets the password of a live invite. */
  async acceptInvite(request: ApiRequest): Promise<ApiResponse> {
    const input = acceptInviteInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', OperatorAdminController.#fields(input.error.issues));
    }
    if (!await this.#limits.allow('operator_sign_in', addressOf(request))) {
      return rateLimited;
    }
    const result = await this.#admin.acceptInvite({
      ...input.data,
      origin: OperatorAdminController.#origin(request),
    });
    switch (result.status) {
      case 'accepted':
        return { status: 204, body: null };
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      case 'breached':
        return fail(400, 'password_breached', ['password']);
      default:
        return fail(400, 'invalid_token', ['token']);
    }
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
    return work({
      operatorId: session.id,
      roles: session.roles,
      origin: OperatorAdminController.#origin(request),
    });
  }

  static #answer<T>(
    result: OperatorAdminResult<T>,
    body: (value: T) => unknown,
    status = 200,
  ): ApiResponse {
    switch (result.status) {
      case 'ok':
        return { status, body: body(result.value) };
      case 'denied':
        return fail(403, 'role_denied');
      case 'invalid':
        return fail(400, 'validation_failed', result.fields);
      case 'not_found':
        return fail(404, 'not_found');
      case 'conflict':
        return fail(409, result.code);
      default:
        return fail(503, 'invites_unavailable');
    }
  }

  static #listing(operator: OperatorListing): unknown {
    return {
      ...operator,
      createdAt: operator.createdAt.toISOString(),
      inviteExpiresAt: operator.inviteExpiresAt?.toISOString() ?? null,
    };
  }

  static #id(request: ApiRequest): string | null {
    const id = request.params?.id ?? '';
    return uuid.test(id) ? id : null;
  }

  static #fields(issues: { path: PropertyKey[] }[]): string[] {
    return [...new Set(issues.map((issue) => String(issue.path[0] ?? 'body')))];
  }

  static #origin(request: ApiRequest): string {
    return `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
  }
}
