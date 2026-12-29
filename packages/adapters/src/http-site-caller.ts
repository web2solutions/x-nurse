import { createHmac, timingSafeEqual } from 'node:crypto';
import type { SiteCaller, SitePagesGenerator, SitePagesOutcome } from '@x-nurse/application';
import { BackendError } from '@x-nurse/domain';

/** One of the bodies that `siteCallSchema` of the contracts accepts. */
type SiteCall = { tags: string[] } | { changed: string[] } | { generate: string } | { state: true };

type Failure = { origin: string; reason: string };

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
export default class HttpSiteCaller implements SiteCaller, SitePagesGenerator<unknown> {
  readonly #fetchImpl: HttpFetch;

  readonly #origins: readonly string[];

  /** The secret that signs new calls: the first of the rotation list. */
  readonly #signSecret: string;

  readonly #secrets: readonly string[];

  readonly #timeoutMs: number;

  /** Every content group of the site, for the pages that an operator asks for. */
  readonly #groups: readonly string[];

  constructor(
    fetchImpl: HttpFetch,
    origins: readonly string[],
    secrets: readonly string[],
    timeoutMs = 10_000,
    groups: readonly string[] = [],
  ) {
    if (origins.length === 0) {
      throw new BackendError('internal', 'config.invalid', 'HttpSiteCaller needs at least one site address.');
    }
    const [newest] = secrets;
    if (!newest) {
      throw new BackendError('internal', 'config.invalid', 'HttpSiteCaller needs at least one refresh secret.');
    }
    this.#fetchImpl = fetchImpl;
    this.#origins = origins;
    this.#signSecret = newest;
    this.#secrets = secrets;
    this.#timeoutMs = timeoutMs;
    this.#groups = groups;
  }

  /**
   * Every instance forgets the reads of the scope, and then the first one, which keeps the pages,
   * makes them. These are two calls: Next forgets only when a call ends (039/AC-002.1).
   */
  async call(scope: string): Promise<void> {
    const failures = await this.#forget([scope]);
    const [first] = this.#origins;
    if (!failures.some(({ origin }) => origin === first)) {
      failures.push(...await this.#confirmed(first!, { changed: [scope] }));
    }
    if (failures.length > 0) {
      throw new BackendError('dependency', 'site.refused', failures.map(({ origin, reason }) => `${origin}: ${reason}`).join('; '));
    }
  }

  /** The state of the generated pages, which the API checks. The first instance keeps them. */
  async state(): Promise<unknown> {
    const answer = await this.#send(this.#origins[0]!, { state: true });
    if (answer.status !== 200) throw new BackendError('dependency', 'site.refused', `site pages answered ${answer.status}`);
    return answer.json();
  }

  /** Makes `all` pages, or one (039/FR-003). */
  async generate(target: string): Promise<SitePagesOutcome> {
    // The operator asks because something is old, so no read that was kept answers now.
    const failures = await this.#forget(this.#groups);
    if (failures.length > 0) return { status: 'conflict', code: 'site_unavailable' };
    const answer = await this.#send(this.#origins[0]!, { generate: target }, 60_000);
    if (answer.status === 202 || answer.status === 204) return { status: 'ok' };
    if (answer.status === 404) return { status: 'not_found' };
    // Expected: an answer without a code is read as a site that is not available.
    const { code } = await answer.json().catch(() => ({})) as { code?: string };
    const known = ['running', 'pages_off', 'page_failed'] as const;
    return { status: 'conflict', code: known.find((one) => one === code) ?? 'site_unavailable' };
  }

  async #forget(tags: readonly string[]): Promise<Failure[]> {
    const calls = this.#origins.map((origin) => this.#confirmed(origin, { tags: [...tags] }));
    return (await Promise.all(calls)).flat();
  }

  /** The failure of a call that must end with a 204, or nothing. */
  async #confirmed(origin: string, call: SiteCall): Promise<Failure[]> {
    try {
      const { status } = await this.#send(origin, call);
      return status === 204 ? [] : [{ origin, reason: `site refresh answered ${status}` }];
    } catch (error) {
      // Expected: the queue repeats it, and the backoffice shows it as pending.
      return [{ origin, reason: error instanceof Error ? error.message : 'unknown error' }];
    }
  }

  #send(origin: string, call: SiteCall, timeoutMs = this.#timeoutMs): Promise<Response> {
    const body = JSON.stringify(call);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    return this.#fetchImpl(`${origin}/internal/refresh`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-timestamp': timestamp,
        'x-signature': HttpSiteCaller.#sign(this.#signSecret, timestamp, body),
      },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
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
