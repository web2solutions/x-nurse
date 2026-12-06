import type { DatabaseStatus } from '@x-nurse/adapters';
import type { HealthResponse } from '@x-nurse/contracts';
import type { ApiResponse } from './router';

export type HealthCheck = { check(): Promise<DatabaseStatus> };

/** GET /v1/health answers from the real database, never from a constant. */
export default class HealthController {
  readonly #health: HealthCheck;

  constructor(health: HealthCheck) {
    this.#health = health;
  }

  async get(): Promise<ApiResponse> {
    const status = await this.#health.check();
    if (status.database === 'ok') {
      const body: HealthResponse = { status: 'ok', database: 'ok', migration: status.migration };
      return { status: 200, body };
    }
    const body: HealthResponse = { status: 'degraded', database: 'unavailable', migration: null };
    return { status: 503, body };
  }
}
