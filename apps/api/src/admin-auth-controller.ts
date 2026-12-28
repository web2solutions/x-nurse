import { randomUUID } from 'node:crypto';
import type { AttemptLimits, OperatorSignIn, OperatorSession } from '@x-nurse/application';
import {
  adminEnrollRequestSchema, adminRemoveFactorRequestSchema, adminSignInRequestSchema,
  operatorCsrfCookieName,
} from '@x-nurse/contracts';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

const fail = (status: number, code: string): ApiResponse => ({
  status,
  body: { code, fields: [] },
});

/** Renewal cookie of the backoffice (003/FR-033). Distinct from the customer cookie. */
export const operatorRenewCookie = '__Host-xn_op_renew';

const cookieBase = 'Path=/; HttpOnly; Secure; SameSite=Strict';
const markerBase = 'Path=/; Secure; SameSite=Strict';

/**
 * Operator sign-in routes (003/FR-002, FR-033). The access token is a random bearer value kept
 * in memory. The renewal credential lives only in an HttpOnly cookie, and the server ends the
 * session after 30 minutes without action.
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
    return AdminAuthController.#issued(result);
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
    return result.status === 'signed_in' ? AdminAuthController.#issued(result) : fail(401, 'invalid_code');
  }

  async renew(request: ApiRequest): Promise<ApiResponse> {
    if (!AdminAuthController.#isJson(request)) {
      return fail(401, 'session_ended');
    }
    const renewal = AdminAuthController.#cookie(request);
    const session = renewal ? await this.#operators.renew(renewal) : null;
    if (!session) {
      return { ...fail(401, 'session_ended'), headers: { 'set-cookie': AdminAuthController.#clearCookies() } };
    }
    return AdminAuthController.#issued(session);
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
    const renewal = AdminAuthController.#cookie(request);
    const origin = AdminAuthController.#origin(request);
    if (renewal) {
      await this.#operators.signOutRenewal(renewal, origin);
    }
    if (token) {
      await this.#operators.signOut(token, origin);
    }
    return { status: 204, body: null, headers: { 'set-cookie': AdminAuthController.#clearCookies() } };
  }

  static #issued(session: OperatorSession | { status: string }): ApiResponse {
    if (session.status !== 'signed_in' || !('token' in session)) {
      return { status: 200, body: session };
    }
    const { renewal, ...body } = session;
    if (!renewal) {
      return { status: 200, body };
    }
    const csrfToken = randomUUID();
    return {
      status: 200,
      body: { ...body, csrfToken },
      headers: {
        'set-cookie': [
          `${operatorRenewCookie}=${renewal}; ${cookieBase}`,
          `${operatorCsrfCookieName}=${csrfToken}; ${markerBase}`,
        ],
      },
    };
  }

  static #clearCookies(): string[] {
    return [
      `${operatorRenewCookie}=; ${cookieBase}; Max-Age=0`,
      `${operatorCsrfCookieName}=; ${markerBase}; Max-Age=0`,
    ];
  }

  static #cookie(request: ApiRequest): string | null {
    const pairs = (request.headers.cookie ?? '').split(';').map((pair) => pair.trim().split('='));
    const found = pairs.find(([cookie]) => cookie === operatorRenewCookie);
    return found?.[1] ? found[1] : null;
  }

  /** A JSON body keeps a cross-site form from posting to the cookie route. */
  static #isJson(request: ApiRequest): boolean {
    return (request.headers['content-type'] ?? '').startsWith('application/json');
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
