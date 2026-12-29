import { randomUUID } from 'node:crypto';
import type {
  AttemptLimits, CustomerRecovery, CustomerSessions, CustomerSignUp, IssuedSession,
} from '@x-nurse/application';
import {
  changePasswordRequestSchema,
  changeEmailRequestSchema,
  confirmRequestSchema,
  csrfCookieName,
  endSessionRequestSchema,
  forgotPasswordRequestSchema,
  resetPasswordRequestSchema,
  googleSignInRequestSchema,
  signInRequestSchema,
  signUpRequestSchema,
  type SessionProbeAnswer,
  type SessionResponse,
} from '@x-nurse/contracts';
import type { z } from 'zod';
import {
  addressOf, rateLimited, type ApiRequest, type ApiResponse,
} from './router';

/** Reads the customer behind a bearer access credential; null when absent or not valid. */
export type AccessReader = (token: string) => string | null;

export const renewCookie = '__Host-xn_renew';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Customer auth routes (002/FR-026, FR-030). The renewal credential lives only in an HttpOnly,
 * Secure, SameSite=None cookie on the API host (decision 0030); the access credential is returned
 * in the body and kept in memory by the web app.
 */
export default class AuthController {
  readonly #signUp: CustomerSignUp;

  readonly #sessions: CustomerSessions;

  readonly #recovery: CustomerRecovery;

  readonly #readAccess: AccessReader;

  readonly #limits: AttemptLimits;

  constructor(
    signUp: CustomerSignUp,
    sessions: CustomerSessions,
    recovery: CustomerRecovery,
    readAccess: AccessReader,
    limits: AttemptLimits,
  ) {
    this.#signUp = signUp;
    this.#sessions = sessions;
    this.#recovery = recovery;
    this.#readAccess = readAccess;
    this.#limits = limits;
  }

  async signUp(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(signUpRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#limits.allow('sign_up', addressOf(request))) {
      return rateLimited;
    }
    const result = await this.#signUp.register(input);
    if (result.status === 'invalid') {
      return fail(400, 'validation_failed', result.fields);
    }
    if (result.status === 'breached') {
      return fail(400, 'password_breached', ['password']);
    }
    return { status: 202, body: { status: 'confirmation_required' } };
  }

  async changeEmail(request: ApiRequest): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const accountId = header.startsWith('Bearer ') ? this.#readAccess(header.slice(7)) : null;
    if (accountId) request.identify?.(accountId);
    if (!accountId) {
      return fail(401, 'unauthorized');
    }
    const input = AuthController.#parse(changeEmailRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    const result = await this.#sessions.requestEmailChange(accountId, input.email, input);
    if (result === 'sent') {
      return { status: 202, body: { status: 'confirmation_sent' } };
    }
    if (result === 'reauth_failed') {
      return fail(403, 'reauth_failed');
    }
    if (result === 'taken') {
      return fail(409, 'email_taken');
    }
    return fail(400, 'validation_failed', ['email']);
  }

  async confirmEmailChange(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(confirmRequestSchema, request.body);
    if (input && !await this.#limits.allow('confirm', addressOf(request))) {
      return rateLimited;
    }
    if (!input) {
      return fail(400, 'validation_failed');
    }
    const result = await this.#sessions.confirmEmailChange(input.token);
    return result === 'changed'
      ? { status: 200, body: { status: 'changed' } }
      : fail(400, 'invalid_token');
  }

  async confirm(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(confirmRequestSchema, request.body);
    if (input && !await this.#limits.allow('confirm', addressOf(request))) {
      return rateLimited;
    }
    if (!input || await this.#signUp.confirm(input.token) === 'rejected') {
      return fail(400, 'invalid_token');
    }
    return { status: 200, body: { status: 'confirmed' } };
  }

  async signIn(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(signInRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#limits.allow('sign_in', addressOf(request), input.email)) {
      return rateLimited;
    }
    const result = await this.#sessions.signIn({ ...input, userAgent: request.headers['user-agent'] ?? '' });
    if (result.status === 'confirmation_required') {
      return fail(403, 'confirmation_required');
    }
    if (result.status === 'signed_in') {
      return AuthController.#session(result);
    }
    const burst = await this.#limits.failed('sign_in', input.email);
    const denied = fail(401, 'invalid_credentials');
    return burst ? { ...denied, security: { alert: 'failure_burst' } } : denied;
  }

  /** Google ID-token sign-in (001/FR-001, AC-001.2, decision 0038). */
  async signInWithGoogle(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(googleSignInRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#limits.allow('sign_in', addressOf(request))) {
      return rateLimited;
    }
    const result = await this.#sessions.signInWithGoogle({
      ...input,
      userAgent: request.headers['user-agent'] ?? '',
    });
    if (result.status === 'signed_in') {
      return AuthController.#session(result);
    }
    return fail(401, 'invalid_credentials');
  }

  /**
   * Password recovery (002/FR-004): the answer is 202 whether or not the address has an
   * account, so the route reveals no customer; over the address limit it is 429 (002/FR-021).
   */
  async forgotPassword(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(forgotPasswordRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#limits.allow('recovery', addressOf(request))) {
      return rateLimited;
    }
    await this.#recovery.request(input.email);
    return { status: 202, body: { status: 'recovery_sent' } };
  }

  /** Sets the new password of a recovery token; the token and every session die (002/FR-030). */
  async resetPassword(request: ApiRequest): Promise<ApiResponse> {
    const input = AuthController.#parse(resetPasswordRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    if (!await this.#limits.allow('recovery', addressOf(request))) {
      return rateLimited;
    }
    const result = await this.#recovery.reset(input);
    if (result.status === 'invalid') {
      return fail(400, 'validation_failed', result.fields);
    }
    if (result.status === 'breached') {
      return fail(400, 'password_breached', ['password']);
    }
    return result.status === 'reset'
      ? { status: 200, body: { status: 'reset' } }
      : fail(400, 'invalid_token');
  }

  async renew(request: ApiRequest): Promise<ApiResponse> {
    const token = AuthController.#cookie(request);
    if (!AuthController.#isJson(request) || !token) {
      return AuthController.#ended();
    }
    const result = await this.#sessions.renew(token, request.headers['user-agent'] ?? '');
    if (result.status === 'reused') {
      return { ...AuthController.#ended(), security: { alert: 'renewal_reuse', accountId: result.accountId } };
    }
    return result.status === 'signed_in' ? AuthController.#session(result) : AuthController.#ended();
  }

  /**
   * Reads the renewal cookie without rotating it, so the public site can show the session. A
   * visitor without one is no refusal: the browser would write it as an error on every page.
   */
  async session(request: ApiRequest): Promise<ApiResponse> {
    const token = AuthController.#cookie(request);
    const profile = token ? await this.#sessions.peek(token) : null;
    const csrfToken = AuthController.#csrf(request);
    const body: SessionProbeAnswer = profile && csrfToken
      ? { email: profile.email, csrfToken } : { email: null };
    return { status: 200, body };
  }

  /**
   * Changes the password of the live renewal session (002/FR-027..FR-030): the current
   * password re-authenticates (FR-029), the new one passes the policy and the breached list
   * (FR-027), every other session ends (FR-030), and the notice of FR-028 goes out.
   */
  async changePassword(request: ApiRequest): Promise<ApiResponse> {
    const token = AuthController.#cookie(request);
    if (!AuthController.#isJson(request) || !token) {
      return AuthController.#ended();
    }
    const input = AuthController.#parse(changePasswordRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    const result = await this.#sessions.changePassword(
      token,
      input.currentPassword,
      input.password,
    );
    if (result.status === 'changed') {
      return { status: 200, body: { status: 'changed' } };
    }
    if (result.status === 'invalid') {
      return fail(400, 'validation_failed', result.fields);
    }
    if (result.status === 'breached') {
      return fail(400, 'password_breached', ['password']);
    }
    return fail(401, 'invalid_credentials');
  }

  async signOut(request: ApiRequest): Promise<ApiResponse> {
    const token = AuthController.#cookie(request);
    if (token && AuthController.#isJson(request)) {
      await this.#sessions.signOut(token);
    }
    return { status: 204, body: null, headers: { 'set-cookie': AuthController.#clearCookies() } };
  }

  /** Lists the caller's active sessions (018/FR-001, FR-002, NFR-001). */
  async listSessions(request: ApiRequest): Promise<ApiResponse> {
    const caller = this.#caller(request);
    if (!caller) {
      return fail(401, 'unauthorized');
    }
    const result = await this.#sessions.list(caller.refreshToken, caller.accountId);
    return result.status === 'listed'
      ? { status: 200, body: { sessions: result.sessions } }
      : fail(401, 'unauthorized');
  }

  /** Ends one session after the current password (018/FR-003, AC-002.1, AC-002.2). */
  async endSession(request: ApiRequest): Promise<ApiResponse> {
    return this.#end(request, request.params?.id ?? '');
  }

  /** Ends every session, including the current one (018/AC-003.1). */
  async endAllSessions(request: ApiRequest): Promise<ApiResponse> {
    return this.#end(request, null);
  }

  async me(request: ApiRequest): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const accountId = header.startsWith('Bearer ') ? this.#readAccess(header.slice(7)) : null;
    if (accountId) request.identify?.(accountId);
    const profile = accountId ? await this.#sessions.profile(accountId) : null;
    return profile ? { status: 200, body: profile } : fail(401, 'unauthorized');
  }

  async #end(request: ApiRequest, sessionId: string | null): Promise<ApiResponse> {
    const caller = this.#caller(request);
    if (!caller || !AuthController.#isJson(request)) {
      return fail(401, 'unauthorized');
    }
    const input = AuthController.#parse(endSessionRequestSchema, request.body);
    if (!input) {
      return fail(400, 'validation_failed');
    }
    const result = sessionId === null
      ? await this.#sessions.endAll(caller.refreshToken, caller.accountId, input)
      : await this.#sessions.endOne(
        caller.refreshToken,
        caller.accountId,
        sessionId,
        input,
      );
    if (result.status === 'reauth_failed') {
      return fail(403, 'reauth_failed');
    }
    if (result.status === 'missing') {
      return fail(404, 'not_found');
    }
    if (result.status !== 'ended') {
      return fail(401, 'unauthorized');
    }
    if (!result.current) {
      return { status: 204, body: null };
    }
    return { status: 204, body: null, headers: { 'set-cookie': AuthController.#clearCookies() } };
  }

  #caller(request: ApiRequest): { accountId: string; refreshToken: string } | null {
    const header = request.headers.authorization ?? '';
    const accountId = header.startsWith('Bearer ') ? this.#readAccess(header.slice(7)) : null;
    if (accountId) request.identify?.(accountId);
    const refreshToken = AuthController.#cookie(request);
    return accountId && refreshToken ? { accountId, refreshToken } : null;
  }

  static #session(session: IssuedSession): ApiResponse {
    const csrfToken = randomUUID();
    const body: SessionResponse = {
      accessToken: session.accessToken,
      accessExpiresAt: session.accessExpiresAt.toISOString(),
      email: session.email,
      csrfToken,
    };
    const cookie = [
      `${renewCookie}=${session.refreshToken}`,
      'Path=/',
      `Expires=${session.refreshExpiresAt.toUTCString()}`,
      'HttpOnly',
      'Secure',
      'SameSite=None',
    ].join('; ');
    // XNU-42: the CSRF double-submit marker. Readable on purpose (never HttpOnly). A page
    // on another origin cannot read this cookie, so the same marker also travels in JSON.
    const marker = [
      `${csrfCookieName}=${csrfToken}`,
      'Path=/',
      `Expires=${session.refreshExpiresAt.toUTCString()}`,
      'Secure',
      'SameSite=None',
    ].join('; ');
    return { status: 200, body, headers: { 'set-cookie': [cookie, marker] } };
  }

  static #ended(): ApiResponse {
    return { ...fail(401, 'session_ended'), headers: { 'set-cookie': AuthController.#clearCookies() } };
  }

  static #clearCookies(): string[] {
    return [
      `${renewCookie}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None`,
      `${csrfCookieName}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; SameSite=None`,
    ];
  }

  static #cookie(request: ApiRequest): string | null {
    return AuthController.#namedCookie(request, renewCookie);
  }

  static #csrf(request: ApiRequest): string | null {
    return AuthController.#namedCookie(request, csrfCookieName);
  }

  static #namedCookie(request: ApiRequest, name: string): string | null {
    const pairs = (request.headers.cookie ?? '').split(';').map((pair) => pair.trim().split('='));
    const found = pairs.find(([cookie]) => cookie === name);
    return found?.[1] ? found[1] : null;
  }

  /** A JSON body forces a CORS preflight, so another site cannot post to these routes. */
  static #isJson(request: ApiRequest): boolean {
    return (request.headers['content-type'] ?? '').startsWith('application/json');
  }

  static #parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> | null {
    const parsed = schema.safeParse(body);
    return parsed.success ? parsed.data : null;
  }
}
