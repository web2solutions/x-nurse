import type { ReadCache, SiteRefresh } from '@x-nurse/application';
import { contentReadOf, contentReads, type ContentRead } from '@x-nurse/contracts';
import { contentWrites, type ContentWrite } from './content-writes';
import type {
  ApiRequest, ApiResponse, Handler, Route,
} from './router';

/** Carries an answer that is not kept, such as a not-found, back to its caller. */
type Outcome = { answer: ApiResponse | null };

/**
 * Puts the read cache in front of the public reads, and the event of the changed content behind
 * the writes (039/FR-006, FR-007). The controllers do not know about it.
 */
export default class ContentRoutes {
  readonly #cache: ReadCache | null;

  readonly #refresh: Pick<SiteRefresh, 'confirm'>;

  constructor(cache: ReadCache | null, refresh: Pick<SiteRefresh, 'confirm'>) {
    this.#cache = cache;
    this.#refresh = refresh;
  }

  wrap(routes: readonly Route[]): Route[] {
    return routes.map((route) => {
      if (route.method === 'GET') {
        return this.#cache !== null && ContentRoutes.#isContentRead(route.path)
          ? { ...route, handler: ContentRoutes.#cached(this.#cache, route.handler) } : route;
      }
      const write = contentWrites.find(({ method, path }) => (
        method === route.method && path === route.path
      ));
      return write ? { ...route, handler: this.#announced(write, route.handler) } : route;
    });
  }

  /** `/v1/public/editorial/:kind` is one route and one read for each kind. */
  static #isContentRead(path: string): boolean {
    return contentReads.some((read) => read.path === path) || path === '/v1/public/editorial/:kind';
  }

  static #cached(cache: ReadCache, handler: Handler): Handler {
    return async (request) => {
      const read = contentReadOf(request.path);
      const name = read && ContentRoutes.#nameOf(read, request);
      if (!read || name === null) return handler(request);
      const outcome: Outcome = { answer: null };
      const text = await cache.read(read.groups, name, async () => {
        const answer = await handler(request);
        const keep = answer.status === 200 && answer.headers === undefined;
        if (!keep) outcome.answer = answer;
        return { text: JSON.stringify({ status: answer.status, body: answer.body }), keep };
      });
      if (outcome.answer) return outcome.answer;
      return ContentRoutes.#answerOf(text);
    };
  }

  /** The body goes out as it was kept: it is not read and written again for each visitor. */
  static #answerOf(text: string): ApiResponse {
    const start = '{"status":200,"body":';
    if (text.startsWith(start)) {
      return { status: 200, body: Buffer.from(text.slice(start.length, -1)) };
    }
    return JSON.parse(text) as ApiResponse;
  }

  /** The name of the kept answer, or null for a request whose answer is not kept. */
  static #nameOf(read: ContentRead, request: ApiRequest): string | null {
    const known = Object.entries(read.query ?? {}).map(([name, values]) => {
      const value = request.query.get(name) ?? '';
      return { name, value, kept: value === '' || values.includes(value) };
    });
    if (request.path.length > 200 || known.some(({ kept }) => !kept)) return null;
    const asked = known.filter(({ value }) => value !== '');
    return [request.path, ...asked.map(({ name, value }) => `${name}=${value}`)].join('?');
  }

  /**
   * The write is already saved. An event that fails waits in the queue of 002/FR-024, and the
   * answer of the write stays the same.
   */
  #announced(write: ContentWrite, handler: Handler): Handler {
    return async (request) => {
      const answer = await handler(request);
      if (answer.status >= 200 && answer.status < 300) {
        await write.groups.reduce(async (previous, group) => {
          await previous;
          await this.#refresh.confirm(group);
        }, Promise.resolve());
      }
      return answer;
    };
  }
}
