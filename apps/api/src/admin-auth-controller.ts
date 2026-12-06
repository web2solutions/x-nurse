import type { OperatorSignIn } from '@x-nurse/application';
import { adminEnrollRequestSchema, adminSignInRequestSchema } from '@x-nurse/contracts';
import type { ApiRequest, ApiResponse } from './router';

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

  constructor(operators: OperatorSignIn) {
    this.#operators = operators;
  }

  async signIn(request: ApiRequest): Promise<ApiResponse> {
    const parsed = adminSignInRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(400, 'validation_failed');
    }
    const { email, password, code } = parsed.data;
    const result = await this.#operators.signIn({
      email, password, origin: AdminAuthController.#origin(request), ...(code ? { code } : {}),
    });
    return result.status === 'rejected' ? fail(401, 'invalid_credentials') : { status: 200, body: result };
  }

  async enroll(request: ApiRequest): Promise<ApiResponse> {
    const parsed = adminEnrollRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return fail(400, 'validation_failed');
    }
    const origin = AdminAuthController.#origin(request);
    const result = await this.#operators.enroll({ ...parsed.data, origin });
    return result.status === 'signed_in' ? { status: 200, body: result } : fail(401, 'invalid_code');
  }

  async me(request: ApiRequest): Promise<ApiResponse> {
    const token = AdminAuthController.#bearer(request);
    const operator = token ? await this.#operators.session(token) : null;
    return operator ? { status: 200, body: operator } : fail(401, 'session_ended');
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
