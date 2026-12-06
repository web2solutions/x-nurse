import type { DatabaseStatus } from '@x-nurse/adapters';
import type { HealthResponse } from '@x-nurse/contracts';
import type { ApiResponse } from './router';

export type HealthCheck = { check(): Promise<DatabaseStatus> };

/**
 * GET /v1/health answers from the real database, never from a constant. It names no migration:
 * the caller is anonymous.
 */
export default class HealthController {
  readonly #health: HealthCheck;

  constructor(health: HealthCheck) {
    this.#health = health;
  }

  async get(): Promise<ApiResponse> {
    const { database } = await this.#health.check();
    const ok = database === 'ok';
    const body: HealthResponse = { status: ok ? 'ok' : 'degraded', database };
    return { status: ok ? 200 : 503, body };
  }
}
