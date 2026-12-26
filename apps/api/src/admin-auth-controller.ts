import type { AttemptLimits, OperatorSignIn } from '@x-nurse/application';
import { adminEnrollRequestSchema, adminRemoveFactorRequestSchema, adminSignInRequestSchema } from '@x-nurse/contracts';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

const fail = (status: number, code: string): ApiResponse => ({
  status,
  body: { code, fields: [] },
});

/**
 * Operator sign-in routes (003/FR-002). The session token is a random bearer value; only its
 * hash is stored, and the server ends it after 30 minutes without action.
 */
export default class AdminAuthController {
  readonly #operators: OperatorSignIn;

  readonly #limits: AttemptLimits;

  constructor(operators: OperatorSignIn, limits: AttemptLimits) {
    this.#operators = operators;
    this.#limits = limits;
  }

  async signIn(request: ApiRequest): Promise<ApiResponse> {
    const parsed = adminSignInRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(400, 'validation_failed');
    }
    const {
      email, password, code, enrollFactor,
    } = parsed.data;
    if (!await this.#limits.allow('operator_sign_in', addressOf(request), email)) {
      return rateLimited;
    }
    const result = await this.#operators.signIn({
      email,
      password,
      origin: AdminAuthController.#origin(request),
      ...(code ? { code } : {}),
      ...(enrollFactor ? { enrollFactor } : {}),
    });
    if (result.status === 'rejected') {
      const burst = await this.#limits.failed('operator_sign_in', email);
      const denied = fail(401, 'invalid_credentials');
      return burst ? { ...denied, security: { alert: 'failure_burst' } } : denied;
    }
    return { status: 200, body: result };
  }

  async enroll(request: ApiRequest): Promise<ApiResponse> {
    const parsed = adminEnrollRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#limits.allow('operator_sign_in', addressOf(request))) {
      return rateLimited;
    }
    const origin = AdminAuthController.#origin(request);
    const result = await this.#operators.enroll({ ...parsed.data, origin });
    return result.status === 'signed_in' ? { status: 200, body: result } : fail(401, 'invalid_code');
  }

  async removeFactor(request: ApiRequest): Promise<ApiResponse> {
    const token = AdminAuthController.#bearer(request);
    const actor = token ? await this.#operators.session(token) : null;
    if (!token || !actor) return fail(401, 'session_ended');
    request.identify?.(actor.id);
    const parsed = adminRemoveFactorRequestSchema.safeParse(request.body);
    if (!parsed.success) return fail(400, 'validation_failed');
    if (!await this.#limits.allow('operator_sign_in', addressOf(request), actor.email)) {
      return rateLimited;
    }
    if (await this.#operators.removeFactor({
      ...parsed.data,
      token,
      origin: AdminAuthController.#origin(request),
    })) return { status: 200, body: { removed: true } };
    const burst = await this.#limits.failed('operator_sign_in', actor.email);
    const denied = fail(403, 'reauth_failed');
    return burst ? { ...denied, security: { alert: 'failure_burst' } } : denied;
  }

  async me(request: ApiRequest): Promise<ApiResponse> {
    const token = AdminAuthController.#bearer(request);
    const operator = token ? await this.#operators.session(token) : null;
    return operator
      ? { status: 200, body: { email: operator.email, roles: operator.roles } }
      : fail(401, 'session_ended');
  }

  async signOut(request: ApiRequest): Promise<ApiResponse> {
    const token = AdminAuthController.#bearer(request);
    if (token) {
      await this.#operators.signOut(token, AdminAuthController.#origin(request));
    }
    return { status: 204, body: null };
  }

  static #bearer(request: ApiRequest): string | null {
    const header = request.headers.authorization ?? '';
    return header.startsWith('Bearer ') && header.length > 7 ? header.slice(7) : null;
  }

  /** The audit origin: the caller's address as the server saw it, plus the user agent. */
  static #origin(request: ApiRequest): string {
    return `${request.remoteAddress ?? 'unknown'} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
  }
}
