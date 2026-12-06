import { z } from 'zod';
import {
  appAuthPaths,
  confirmResponseSchema,
  meResponseSchema,
  sessionResponseSchema,
  signUpResponseSchema,
  type MeResponse,
  type SessionResponse,
  type SignInRequest,
  type SignUpRequest,
} from './auth';
import {
  adminAuthPaths,
  adminMeResponseSchema,
  adminSessionSchema,
  adminSignInResponseSchema,
  type AdminMeResponse,
  type AdminSession,
  type AdminSignInRequest,
  type AdminSignInResponse,
} from './admin-auth';
import ApiFailure from './api-failure';
import { healthResponseSchema, type HealthResponse } from './health';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const failureSchema = z.object({
  code: z.string(),
  fields: z.array(z.string()).default([]),
});

/** The only way a frontend reaches the API: typed calls validated against the contracts. */
export default class ApiClient {
  readonly #baseUrl: string;

  readonly #fetch: FetchLike;

  constructor(baseUrl: string, fetchImpl: FetchLike) {
    this.#baseUrl = baseUrl.replace(/\/$/u, '');
    this.#fetch = fetchImpl;
  }

  /** The health answer, also when the API reports the database as unavailable (status 503). */
  async health(): Promise<HealthResponse> {
    const response = await this.#fetch(`${this.#baseUrl}/v1/health`, {
      headers: { accept: 'application/json' },
      credentials: 'include',
    });
    if (!response.ok && response.status !== 503) {
      throw new Error(`Health check failed with HTTP ${response.status}`);
    }
    return healthResponseSchema.parse(await response.json());
  }

  async signUp(input: SignUpRequest): Promise<void> {
    signUpResponseSchema.parse(await this.#post(appAuthPaths.signUp, input));
  }

  async confirm(token: string): Promise<void> {
    confirmResponseSchema.parse(await this.#post(appAuthPaths.confirm, { token }));
  }

  async signIn(input: SignInRequest): Promise<SessionResponse> {
    return sessionResponseSchema.parse(await this.#post(appAuthPaths.signIn, input));
  }

  /** Renews the session from the HttpOnly cookie; the browser sends it, scripts never see it. */
  async renew(): Promise<SessionResponse> {
    return sessionResponseSchema.parse(await this.#post(appAuthPaths.renew, {}));
  }

  async signOut(): Promise<void> {
    await this.#post(appAuthPaths.signOut, {});
  }

  async me(accessToken: string): Promise<MeResponse> {
    return meResponseSchema.parse(await this.#call(appAuthPaths.me, {
      headers: { accept: 'application/json', authorization: `Bearer ${accessToken}` },
    }));
  }

  async adminSignIn(input: AdminSignInRequest): Promise<AdminSignInResponse> {
    return adminSignInResponseSchema.parse(await this.#post(adminAuthPaths.signIn, input));
  }

  async adminEnroll(ticket: string, code: string): Promise<AdminSession> {
    return adminSessionSchema.parse(await this.#post(adminAuthPaths.enroll, { ticket, code }));
  }

  async adminMe(token: string): Promise<AdminMeResponse> {
    return adminMeResponseSchema.parse(await this.#call(adminAuthPaths.me, {
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
    }));
  }

  async adminSignOut(token: string): Promise<void> {
    await this.#post(adminAuthPaths.signOut, {}, { authorization: `Bearer ${token}` });
  }

  #post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<unknown> {
    return this.#call(path, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  }

  async #call(path: string, init: RequestInit): Promise<unknown> {
    const response = await this.#fetch(`${this.#baseUrl}${path}`, { ...init, credentials: 'include' });
    const text = await response.text();
    const body: unknown = text === '' ? null : JSON.parse(text);
    if (!response.ok) {
      const failure = failureSchema.safeParse(body);
      throw failure.success
        ? new ApiFailure(response.status, failure.data.code, failure.data.fields)
        : new ApiFailure(response.status, 'unexpected', []);
    }
    return body;
  }
}
