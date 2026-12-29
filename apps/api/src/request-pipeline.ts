import ClientAddress from './client-address';
import CorrelationId from './correlation-id';
import CsrfGuard from './csrf-guard';
import FailureAnswer from './failure-answer';
import FailureLine from './failure-line';
import Router from './router';
import type { ApiResponse, Route } from './router';
import type SecurityEvents from './security-events';
import BodyTooLarge from './body-too-large';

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

/** The CSRF check of the pipeline; injectable for tests. */
export type CsrfCheck = (method: string, path: string, headers: Record<string, string>) => boolean;

/** What follows a request from its start to its answer (038). */
export type TracePort = {
  run: (
    asked: { method: string; route: string; correlation: string },
    work: () => Promise<Response>,
  ) => Promise<Response>;
  step: <Result>(what: 'case', name: string, work: () => Promise<Result>) => Promise<Result>;
  fail: (error: unknown) => void;
};

export type RequestPipelineOptions = {
  readonly router: Router;
  readonly allowedOrigins: readonly string[];
  /** Where one line for each request goes; nowhere unless given. */
  readonly log?: (line: string) => void;
  readonly security?: SecurityEvents;
  readonly csrf?: CsrfCheck;
  readonly address?: ClientAddress;
  /** Where unexpected errors go; standard error unless given (002/AC-032.2). */
  readonly report?: (line: string) => void;
  /** Follows every request, and keeps the unexpected errors in place of `report` (038). */
  readonly trace?: TracePort | undefined;
};

/**
 * The ordered checks around every route (decision 0059): correlation, CORS by allowlist, body
 * limit, CSRF, route, security event, headers, and log. It uses the web standard `Request` and
 * `Response`, so it knows no web framework.
 */
export default class RequestPipeline {
  readonly #router: Router;

  readonly #allowedOrigins: ReadonlySet<string>;

  readonly #log: ((line: string) => void) | undefined;

  readonly #security: SecurityEvents | undefined;

  readonly #csrf: CsrfCheck;

  readonly #address: ClientAddress;

  readonly #report: (line: string) => void;

  readonly #trace: TracePort | undefined;

  constructor(options: RequestPipelineOptions) {
    this.#router = options.router;
    this.#allowedOrigins = new Set(options.allowedOrigins);
    this.#log = options.log;
    this.#security = options.security;
    this.#csrf = options.csrf ?? CsrfGuard.allows;
    this.#address = options.address ?? new ClientAddress(null);
    this.#report = options.report ?? ((line) => { process.stderr.write(`${line}\n`); });
    this.#trace = options.trace;
  }

  add(routes: readonly Route[]): void {
    routes.forEach(({ method, path, handler }) => this.#router.add(method, path, handler));
  }

  /** Always answers: an unexpected error is reported and becomes a 500 without its detail. */
  async respond(request: Request, socketAddress: string | undefined): Promise<Response> {
    const correlation = new CorrelationId(request.headers.get(CorrelationId.header) ?? undefined);
    const work = () => this.#answerTo(request, socketAddress, correlation);
    return this.#trace ? this.#trace.run({
      method: request.method, route: this.#routeOf(request), correlation: correlation.value,
    }, work) : work();
  }

  async #answerTo(
    request: Request,
    socketAddress: string | undefined,
    correlation: CorrelationId,
  ): Promise<Response> {
    try {
      return await this.#serve(request, socketAddress, correlation);
    } catch (error) {
      const answer = FailureAnswer.of(error);
      // Without them the browser hides the answer, and the customer reads no code (038/AC-015.1).
      const headers = { ...this.#cors(request.headers.get('origin')), ...correlation.headers() };
      // Expected: a refusal is no failure, so nothing is kept (038/FR-003).
      if (answer.status < 500) {
        return RequestPipeline.#answer(answer, headers);
      }
      if (this.#trace) {
        this.#trace.fail(error);
      } else {
        this.#report(
          `request failed ${correlation.value} ${request.method} ${this.#pathOf(request)} ${FailureLine.of(error)}`,
        );
      }
      return RequestPipeline.#answer(answer, headers);
    }
  }

  async #serve(
    request: Request,
    socketAddress: string | undefined,
    correlation: CorrelationId,
  ): Promise<Response> {
    const { method } = request;
    const cors = this.#cors(request.headers.get('origin'));
    if (method === 'OPTIONS') {
      return RequestPipeline.#answer(
        { status: 204, body: null },
        { ...cors, ...correlation.headers() },
      );
    }
    const url = new URL(RequestPipeline.#targetOf(request), 'http://api.local');
    const headers = Object.fromEntries(request.headers);
    const remoteAddress = this.#address.of(headers, socketAddress);
    let principal: string | undefined;
    const record = (answer: ApiResponse, input?: unknown) => this.#security?.record(this.#report, correlation.value, remoteAddress ?? 'unknown', url.pathname, input, answer, principal);
    let body: unknown;
    try {
      const limit = uploadPath.test(url.pathname) ? maxUploadBodyBytes : maxBodyBytes;
      body = await RequestPipeline.#readJson(request, limit);
    } catch (error) {
      // Expected: the caller sent a body that is too large or is not JSON.
      const large = error instanceof BodyTooLarge;
      const status = large ? 413 : 400;
      await record({ status, body: null });
      const code = large ? BodyTooLarge.code : 'validation_failed';
      // The rest of an oversized body is not read; the socket closes after the answer.
      const close: Record<string, string> = large ? { connection: 'close' } : {};
      return RequestPipeline.#answer(
        { status, body: { code, fields: [] } },
        { ...cors, ...close, ...correlation.headers() },
      );
    }
    // XNU-42: the CSRF double-submit guard runs before any cookie route handler.
    if (!this.#csrf(method, url.pathname, headers)) {
      await record({ status: 403, body: null });
      this.#log?.(`${correlation.value} ${method} ${this.#pathOf(request)} 403`);
      return RequestPipeline.#answer(
        { status: 403, body: { code: 'csrf_mismatch', fields: [] } },
        { ...cors, ...correlation.headers() },
      );
    }
    const handle = () => this.#router.handle({
      identify: (id) => { principal = id; },
      method,
      path: url.pathname,
      query: url.searchParams,
      headers,
      body,
      ...(remoteAddress ? { remoteAddress } : {}),
    });
    const answer = await (this.#trace?.step('case', this.#routeOf(request), handle) ?? handle());
    await record(answer, body);
    const response = RequestPipeline.#answer(answer, { ...cors, ...correlation.headers() });
    // Correlation id, method, path, and status only: the body (loads, reps, rest, plates) is
    // never logged and the query string, which can carry an exercise name, stays out too
    // (007/FR-011).
    this.#log?.(`${correlation.value} ${method} ${this.#pathOf(request)} ${answer.status}`);
    return response;
  }

  #cors(origin: string | null): Record<string, string> {
    if (origin === null || !this.#allowedOrigins.has(origin)) {
      return { vary: 'origin' };
    }
    return {
      vary: 'origin',
      'access-control-allow-origin': origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'content-type, authorization, idempotency-key, x-locale, x-csrf-token, x-correlation-id',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      ...(this.#trace ? { 'access-control-expose-headers': 'x-request-code' } : {}),
    };
  }

  /**
   * The path for a failure line, without a token. A target that is not a URL must not break the
   * answer.
   */
  #pathOf(request: Request): string {
    const pathname = Router.pathnameForLog(RequestPipeline.#targetOf(request));
    return pathname === null ? '(invalid target)' : this.#router.loggable(pathname);
  }

  /** The pattern of the route. An address that has none is never written: it can carry anything. */
  #routeOf(request: Request): string {
    const pathname = Router.pathnameForLog(RequestPipeline.#targetOf(request));
    return `${request.method} ${(pathname && this.#router.patternOf(pathname, request.method)) ?? '(no route)'}`;
  }

  /** What the caller asked for, without the host it named: the host is never trusted. */
  static #targetOf(request: Request): string {
    return request.url.replace(/^[a-z][a-z\d+.-]*:\/\/[^/?#]*/iu, '') || '/';
  }

  static #answer(answer: ApiResponse, extra: Record<string, string>): Response {
    const headers = new Headers({ ...securityHeaders, ...extra });
    Object.entries(answer.headers ?? {}).forEach(([name, value]) => {
      headers.delete(name);
      [value].flat().forEach((one) => headers.append(name, one));
    });
    if (answer.status === 204) {
      return new Response(null, { status: 204, headers });
    }
    // A Buffer body is a file download (012/FR-012); the controller set the content type.
    const body = Buffer.isBuffer(answer.body)
      ? new Uint8Array(answer.body)
      : JSON.stringify(answer.body);
    return new Response(body, { status: answer.status, headers });
  }

  static async #readJson(request: Request, limit: number): Promise<unknown> {
    const text = (await RequestPipeline.#readBody(request, limit)).toString('utf8').trim();
    return text === '' ? undefined : JSON.parse(text);
  }

  static async #readBody(request: Request, limit: number): Promise<Buffer> {
    const chunks: Uint8Array[] = [];
    let size = 0;
    await request.body?.pipeTo(new WritableStream<Uint8Array>({
      write(chunk) {
        size += chunk.length;
        if (size > limit) {
          throw new BodyTooLarge();
        }
        chunks.push(chunk);
      },
    }));
    return Buffer.concat(chunks);
  }
}
