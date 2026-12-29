import { groupPaths, sharingPaths } from '@x-nurse/contracts';
import { BackendError } from '@x-nurse/application';

export type ApiRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;
  remoteAddress?: string;
  /** Server-only request scope for a verified principal. Never taken from headers or JSON. */
  identify?: (id: string) => void;
  /** Values of the `:name` segments of the matched route. */
  params?: Record<string, string>;
};

export type ApiResponse = {
  /** Internal only. HTTP serialization reads status, headers and body exclusively. */
  security?: { alert: 'failure_burst' } | { alert: 'renewal_reuse'; accountId: string };
  status: number;
  body: unknown;
  headers?: Record<string, string | string[]>;
};

/** The dedicated over-limit answer of 002/FR-021; the caller saved nothing. */
export const rateLimited: ApiResponse = {
  status: 429,
  body: { code: 'rate_limited', fields: [] },
  headers: { 'retry-after': '900' },
};

/** The caller's address as the server saw it; the key of the per-address limits. */
export const addressOf = (request: ApiRequest): string => request.remoteAddress ?? 'unknown';

export type Handler = (request: ApiRequest) => Promise<ApiResponse>;

/** One route as a module gives it: the handler knows no web framework (decision 0059). */
export type Route = {
  readonly method: string;
  readonly path: string;
  readonly handler: Handler;
};

/**
 * Maps a method and a path to its controller; anything else is 404 or 405. A segment written
 * as `:name` matches one path segment and is handed to the controller in `params`.
 */
export default class Router {
  readonly #routes: { segments: string[]; methods: Map<string, Handler> }[] = [];

  add(method: string, path: string, handler: Handler): this {
    const segments = path.split('/');
    let route = this.#routes.find((candidate) => candidate.segments.join('/') === path);
    if (!route) {
      route = { segments, methods: new Map<string, Handler>() };
      this.#routes.push(route);
    }
    if (route.methods.has(method.toUpperCase())) {
      throw new BackendError('internal', 'route.twice', `The route ${method} ${path} is already registered.`);
    }
    route.methods.set(method.toUpperCase(), handler);
    return this;
  }

  /** Every route, in the order it was added, for the server that receives them. */
  routes(): Route[] {
    return this.#routes.flatMap(({ segments, methods }) => (
      [...methods].map(([method, handler]) => ({ method, path: segments.join('/'), handler }))
    ));
  }

  /**
   * The pathname a log may read from a request target (002/NFR-006, 002/AC-032.2).
   * A target that begins with `//` is a path, not a scheme-relative URL, except the bare
   * `//`, which is not a URL. The query string stays out.
   */
  static pathnameForLog(target: string): string | null {
    if (target === '//') {
      return null;
    }
    if (target.startsWith('//')) {
      const rest = (target.slice(2).split('?')[0] ?? '').replace(/^\/+/u, '');
      return rest === '' ? '/' : `/${rest}`;
    }
    if (!URL.canParse(target, 'http://api.local')) {
      return null;
    }
    return new URL(target, 'http://api.local').pathname;
  }

  /**
   * The path as a log may show it (002/NFR-006). What follows the prefix of a route with a
   * `:token` segment is a credential, also when the rest of the path matches no route.
   * Matching uses a fully decoded path. The line itself keeps the original encoding and
   * drops control characters, so a decoded newline cannot split the record.
   */
  loggable(path: string): string {
    const collapsed = Router.#collapse(path);
    const matched = Router.#decodePath(collapsed);
    if (matched === null) {
      return '[redacted]';
    }
    const prefix = this.#routes
      .filter(({ segments }) => segments.includes(':token'))
      .map(({ segments }) => `${segments.slice(0, segments.indexOf(':token')).join('/')}/`)
      .find((start) => matched.startsWith(start));
    if (prefix !== undefined) return `${prefix}[redacted]`;
    // A disabled route still receives old links. Keep the contract path, never the secret.
    const contracts = [
      groupPaths.exportDownload, sharingPaths.publicProtocol, sharingPaths.publicCalendar,
    ];
    const pattern = contracts.find((route) => matched.startsWith(route.split(':token')[0]!));
    return pattern ?? Router.#safeForLog(collapsed);
  }

  /** The route of a path, as it was registered: a log names it, and never the values (038). */
  patternOf(path: string, method: string): string | null {
    return this.#match(path, method.toUpperCase())?.pattern ?? null;
  }

  async handle(request: ApiRequest): Promise<ApiResponse> {
    const method = request.method.toUpperCase();
    const found = this.#match(request.path, method);
    if (!found) {
      return { status: 404, body: { code: 'not_found', fields: [] } };
    }
    const handler = found.methods.get(method);
    if (!handler) {
      return { status: 405, body: { code: 'method_not_allowed', fields: [] } };
    }
    return handler({ ...request, params: found.params });
  }

  /** Exact routes win over routes with parameters; method-serving routes win over literals. */
  #match(path: string, method: string): {
    methods: Map<string, Handler>; params: Record<string, string>; pattern: string;
  } | null {
    const parts = path.split('/');
    const candidates = this.#routes
      .map((route) => {
        if (route.segments.length !== parts.length) {
          return null;
        }
        const params: Record<string, string> = {};
        const fits = route.segments.every((segment, index) => {
          const part = parts[index] ?? '';
          if (segment.startsWith(':')) {
            const value = Router.#decode(part);
            params[segment.slice(1)] = value ?? '';
            return part !== '' && value !== null;
          }
          return segment === part;
        });
        const exact = route.segments.every((segment) => !segment.startsWith(':'));
        return fits ? {
          methods: route.methods, params, exact, pattern: route.segments.join('/'),
        } : null;
      })
      .filter((candidate) => candidate !== null);
    if (candidates.length === 0) {
      return null;
    }
    const serving = candidates.filter((candidate) => candidate.methods.has(method));
    const pool = serving.length > 0 ? serving : candidates;
    return pool.find((candidate) => candidate.exact) ?? pool[0] ?? null;
  }

  static #decode(part: string): string | null {
    try {
      return decodeURIComponent(part);
    } catch {
      // Expected: the caller sent a path that is not encoded well.
      return null;
    }
  }

  static #collapse(path: string): string {
    return path.startsWith('/') ? `/${path.replace(/^\/+/u, '')}` : path;
  }

  /** Decode until stable. Null when a segment is still changing after the bound. */
  static #decodePath(path: string): string | null {
    const decoded = path.split('/').map((segment) => Router.#decodeFully(segment));
    return decoded.includes(null) ? null : decoded.join('/');
  }

  static #decodeFully(part: string, remaining = 8): string | null {
    const next = Router.#decode(part);
    if (next === null) {
      return part;
    }
    if (next === part) {
      return part;
    }
    if (remaining === 0) {
      return null;
    }
    return Router.#decodeFully(next, remaining - 1);
  }

  static #safeForLog(path: string): string {
    return [...path].filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 32 && code !== 127;
    }).join('');
  }
}
