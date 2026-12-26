import {
  createServer, type IncomingMessage, type Server as NodeServer, type ServerResponse,
} from 'node:http';
import ClientAddress from './client-address';
import CorrelationId from './correlation-id';
import CsrfGuard from './csrf-guard';
import FailureLine from './failure-line';
import Router from './router';
import type { ApiResponse, Route } from './router';
import type SecurityEvents from './security-events';
import Server, { type Address } from './server';

const maxBodyBytes = 1024 * 1024;

// 8 MiB: the JSON envelope of a 5 MB base64 file (012/NFR-005) fits with room to spare.
// Only the upload routes get the larger envelope; everything else keeps the 1 MiB cap.
// inventory/proposals carries the label photo (001/FR-027); the client downscales it
// (XNU-200), and the use case keeps the 5 MB file ceiling.
const maxUploadBodyBytes = 8 * 1024 * 1024;
const uploadPath = /^\/v1\/app\/(?:exams|progress\/[^/]+\/photos|inventory\/proposals)$/u;

const securityHeaders: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  // XNU-42: browsers honor HSTS only over TLS, so sending it on the plain local stack is a
  // no-op there and pins the production origin to HTTPS for two years.
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
};

/** How often a stop closes the connections whose answer is already out. */
const idleSweepMs = 100;

const tooLarge = 'payload_too_large';

/** The CSRF check of the request pipeline; injectable for tests. */
export type CsrfCheck = (method: string, path: string, headers: Record<string, string>) => boolean;

export type ApiServerOptions = {
  readonly security?: SecurityEvents;
  readonly csrf?: CsrfCheck;
  readonly address?: ClientAddress;
  /** Where unexpected errors go; standard error unless given (002/AC-032.2). */
  readonly report?: (line: string) => void;
  readonly stopLimitMs?: number;
};

/**
 * The `Server` port over node:http: JSON in and out, CORS by allowlist, security headers on
 * every answer.
 */
export default class ApiServer extends Server {
  /**
   * How long a stop waits for open requests (035/FR-016). The longest valid one is a meal photo:
   * two readers in sequence, 35 s. PM2 kills after 50 s, so this limit always comes first.
   */
  static readonly stopLimitMs = 45_000;

  readonly #router: Router;

  readonly #allowedOrigins: ReadonlySet<string>;

  readonly #log: ((line: string) => void) | undefined;

  readonly #security: SecurityEvents | undefined;

  readonly #csrf: CsrfCheck;

  readonly #address: ClientAddress;

  readonly #report: (line: string) => void;

  readonly #stopLimitMs: number;

  #listening: { server: NodeServer; ready: Promise<Address> } | undefined;

  constructor(
    router: Router,
    allowedOrigins: readonly string[],
    log?: (line: string) => void,
    options: ApiServerOptions = {},
  ) {
    super();
    this.#router = router;
    this.#allowedOrigins = new Set(allowedOrigins);
    this.#log = log;
    this.#security = options.security;
    this.#csrf = options.csrf ?? CsrfGuard.allows;
    this.#address = options.address ?? new ClientAddress(null);
    this.#report = options.report ?? ((line) => { process.stderr.write(`${line}\n`); });
    this.#stopLimitMs = options.stopLimitMs ?? ApiServer.stopLimitMs;
  }

  register(routes: readonly Route[]): this {
    routes.forEach(({ method, path, handler }) => this.#router.add(method, path, handler));
    return this;
  }

  start(address: Address): Promise<Address> {
    const server = this.create();
    const ready = new Promise<Address>((resolve, reject) => {
      server.once('error', reject);
      server.listen(address.port, address.host, () => {
        const bound = server.address();
        const port = typeof bound === 'object' && bound ? bound.port : address.port;
        resolve({ host: address.host, port });
      });
    });
    this.#listening = { server, ready };
    return ready;
  }

  async stop(): Promise<void> {
    const listening = this.#listening;
    this.#listening = undefined;
    // A server that never took its port has nothing to close.
    if (!await listening?.ready.catch(() => null)) {
      return;
    }
    const { server } = listening!;
    // `close` ends only the connections that are idle at that moment. One that answers later
    // would stay open for the keep-alive window and hold the process.
    const sweep = setInterval(() => server.closeIdleConnections(), idleSweepMs);
    const limit = setTimeout(() => server.closeAllConnections(), this.#stopLimitMs);
    try {
      await new Promise<void>((resolve) => { server.close(() => resolve()); });
    } finally {
      clearInterval(sweep);
      clearTimeout(limit);
    }
  }

  create(): NodeServer {
    const server = createServer((request, response) => {
      this.respond(request, response);
    });
    // Outlive the client's idle keep-alive window: undici drops a socket after 4s idle,
    // so Node's 5s default can close first and kill a queued request with UND_ERR_SOCKET
    // ("fetch failed / other side closed", CI flake on 005/AC-019.1). headersTimeout must
    // stay above keepAliveTimeout (Node http contract).
    server.keepAliveTimeout = 75_000;
    server.headersTimeout = 76_000;
    return server;
  }

  /** One request, the same pipeline the listening server and the Vercel function use. */
  respond(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const inbound = request.headers[CorrelationId.header];
    const correlation = new CorrelationId(typeof inbound === 'string' ? inbound : undefined);
    return this.#serve(request, response, correlation).catch((error: unknown) => {
      this.#report(
        `request failed ${correlation.value} ${request.method ?? 'GET'} ${this.#pathOf(request)} ${FailureLine.of(error)}`,
      );
      if (response.headersSent) {
        response.destroy();
        return;
      }
      ApiServer.#send(
        response,
        { status: 500, body: { code: 'internal', fields: [] } },
        correlation.headers(),
      );
    });
  }

  async #serve(
    request: IncomingMessage,
    response: ServerResponse,
    correlation: CorrelationId,
  ): Promise<void> {
    const cors = this.#cors(request);
    if (request.method === 'OPTIONS') {
      response.writeHead(204, { ...securityHeaders, ...cors, ...correlation.headers() });
      response.end();
      return;
    }
    const url = new URL(request.url ?? '/', 'http://api.local');
    const remoteAddress = this.#address.of(request);
    let principal: string | undefined;
    const record = (answer: ApiResponse, input?: unknown) => this.#security?.record(this.#report, correlation.value, remoteAddress ?? 'unknown', url.pathname, input, answer, principal);
    let body: unknown;
    try {
      const limit = uploadPath.test(url.pathname) ? maxUploadBodyBytes : maxBodyBytes;
      body = await ApiServer.#readJson(request, limit);
    } catch (error) {
      const large = error instanceof Error && error.message === tooLarge;
      const status = large ? 413 : 400;
      await record({ status, body: null });
      const code = large ? tooLarge : 'validation_failed';
      // The rest of an oversized body is drained, not read; the socket closes after the answer.
      const close: Record<string, string> = large ? { connection: 'close' } : {};
      ApiServer.#send(
        response,
        { status, body: { code, fields: [] } },
        { ...cors, ...close, ...correlation.headers() },
      );
      return;
    }
    const headers: Record<string, string> = {};
    Object.entries(request.headers).forEach(([name, value]) => {
      if (typeof value === 'string') {
        headers[name] = value;
      }
    });
    // XNU-42: the CSRF double-submit guard runs before any cookie route handler.
    if (!this.#csrf(request.method ?? 'GET', url.pathname, headers)) {
      await record({ status: 403, body: null });
      ApiServer.#send(
        response,
        { status: 403, body: { code: 'csrf_mismatch', fields: [] } },
        { ...cors, ...correlation.headers() },
      );
      this.#log?.(`${correlation.value} ${request.method ?? 'GET'} ${this.#pathOf(request)} 403`);
      return;
    }
    const answer = await this.#router.handle({
      identify: (id) => { principal = id; },
      method: request.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      headers,
      body,
      ...(remoteAddress ? { remoteAddress } : {}),
    });
    await record(answer, body);
    ApiServer.#send(response, answer, { ...cors, ...correlation.headers() });
    // Correlation id, method, path, and status only: the body (loads, reps, rest, plates) is
    // never logged and the query string, which can carry an exercise name, stays out too
    // (007/FR-011).
    this.#log?.(
      `${correlation.value} ${request.method ?? 'GET'} ${this.#pathOf(request)} ${answer.status}`,
    );
  }

  #cors(request: IncomingMessage): Record<string, string> {
    const { origin } = request.headers;
    if (typeof origin !== 'string' || !this.#allowedOrigins.has(origin)) {
      return { vary: 'origin' };
    }
    return {
      vary: 'origin',
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'content-type, authorization, idempotency-key, x-locale, x-csrf-token, x-correlation-id',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
  }

  /**
   * The path for a failure line, without a token. A target that is not a URL must not break the
   * answer.
   */
  #pathOf(request: IncomingMessage): string {
    const pathname = Router.pathnameForLog(request.url ?? '/');
    return pathname === null ? '(invalid target)' : this.#router.loggable(pathname);
  }

  static #send(response: ServerResponse, answer: ApiResponse, cors: Record<string, string>): void {
    response.writeHead(answer.status, { ...securityHeaders, ...cors, ...answer.headers });
    if (answer.status === 204) {
      response.end();
      return;
    }
    // A Buffer body is a file download (012/FR-012); the controller set the content type.
    if (Buffer.isBuffer(answer.body)) {
      response.end(answer.body);
      return;
    }
    response.end(JSON.stringify(answer.body));
  }

  static #readJson(request: IncomingMessage, limit: number): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const onData = (chunk: Buffer) => {
        size += chunk.length;
        if (size > limit) {
          request.off('data', onData);
          request.resume();
          reject(new Error(tooLarge));
          return;
        }
        chunks.push(chunk);
      };
      request.on('data', onData);
      request.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        if (text === '') {
          resolve(undefined);
          return;
        }
        try {
          resolve(JSON.parse(text));
        } catch (error) {
          reject(error);
        }
      });
      request.on('error', reject);
    });
  }
}
