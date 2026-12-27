import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SiteCaller } from '@x-nurse/application';

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * The signed call from the API to the public site's `POST /internal/refresh` (002/FR-024;
 * 005/FR-019). The body carries the refresh scopes as tags; `X-Signature` is
 * HMAC-SHA256(secret, timestamp + body) over the newest rotation secret, so the site can time-
 * limit and replay-stop the call. A non-204 answer or a timeout throws, which arms the retry
 * queue; the 10-second bound is the caller's AbortSignal (FR-024's window).
 *
 * Every instance of the site keeps its own cache marks (035/AC-016.3), so all of them get the call
 * at the same time. One that fails does not keep the change from the others, and the call still
 * throws: a retry repeats it on all, which changes nothing where it already worked.
 */
export default class HttpSiteCaller implements SiteCaller {
  readonly #fetchImpl: HttpFetch;

  readonly #origins: readonly string[];

  /** The secret that signs new calls: the first of the rotation list. */
  readonly #signSecret: string;

  readonly #secrets: readonly string[];

  readonly #timeoutMs: number;

  constructor(
    fetchImpl: HttpFetch,
    origins: readonly string[],
    secrets: readonly string[],
    timeoutMs = 10_000,
  ) {
    if (origins.length === 0) {
      throw new Error('HttpSiteCaller needs at least one site address.');
    }
    const [newest] = secrets;
    if (!newest) {
      throw new Error('HttpSiteCaller needs at least one refresh secret.');
    }
    this.#fetchImpl = fetchImpl;
    this.#origins = origins;
    this.#signSecret = newest;
    this.#secrets = secrets;
    this.#timeoutMs = timeoutMs;
  }

  async call(scope: string): Promise<void> {
    const body = JSON.stringify({ tags: [scope] });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = HttpSiteCaller.#sign(this.#signSecret, timestamp, body);
    const headers = {
      'content-type': 'application/json',
      'x-timestamp': timestamp,
      'x-signature': signature,
    };
    const failures = await Promise.all(this.#origins.map(async (origin) => {
      try {
        await this.#refresh(origin, { method: 'POST', headers, body });
        return [];
      } catch (error) {
        return [`${origin}: ${error instanceof Error ? error.message : 'unknown error'}`];
      }
    }));
    if (failures.flat().length > 0) {
      throw new Error(failures.flat().join('; '));
    }
  }

  async #refresh(origin: string, init: RequestInit): Promise<void> {
    const answer = await this.#fetchImpl(`${origin}/internal/refresh`, {
      ...init, signal: AbortSignal.timeout(this.#timeoutMs),
    });
    if (answer.status !== 204) {
      throw new Error(`site refresh answered ${answer.status}`);
    }
  }

  /** The exact signature the site recomputes; exported for the route handler and tests. */
  static sign(secret: string, timestamp: string, body: string): string {
    return HttpSiteCaller.#sign(secret, timestamp, body);
  }

  /** True when any rotation secret validates the signature (constant-time compare). */
  static verify(
    secrets: readonly string[],
    timestamp: string,
    body: string,
    signature: string,
  ): boolean {
    return secrets.some((secret) => {
      const expected = Buffer.from(HttpSiteCaller.#sign(secret, timestamp, body), 'hex');
      const actual = Buffer.from(signature, 'hex');
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    });
  }

  static #sign(secret: string, timestamp: string, body: string): string {
    return createHmac('sha256', secret).update(timestamp + body).digest('hex');
  }
}
