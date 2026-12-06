import { healthResponseSchema, type HealthResponse } from './health';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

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
}
