import {
  createServer, type IncomingMessage, type Server, type ServerResponse,
} from 'node:http';
import type Router from './router';
import type { ApiResponse } from './router';

const maxBodyBytes = 1024 * 1024;

// 8 MiB: the JSON envelope of a 5 MB base64 file (012/NFR-005) fits with room to spare.
// Only the upload routes get the larger envelope; everything else keeps the 1 MiB cap.
const maxUploadBodyBytes = 8 * 1024 * 1024;
const uploadPath = /^\/v1\/app\/(?:exams|progress\/[^/]+\/photos)$/u;

const securityHeaders: Record<string, string> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};

const tooLarge = 'payload_too_large';

/** Node HTTP adapter: JSON in and out, CORS by allowlist, security headers on every answer. */
export default class ApiServer {
  readonly #router: Router;

  readonly #allowedOrigins: ReadonlySet<string>;

  readonly #log: ((line: string) => void) | undefined;

  constructor(router: Router, allowedOrigins: readonly string[], log?: (line: string) => void) {
    this.#router = router;
    this.#allowedOrigins = new Set(allowedOrigins);
    this.#log = log;
  }

  create(): Server {
    const server = createServer((request, response) => {
      this.#serve(request, response).catch(() => {
        if (response.headersSent) {
          response.destroy();
          return;
        }
        ApiServer.#send(response, { status: 500, body: { code: 'internal', fields: [] } }, {});
      });
    });
    // Outlive the client's idle keep-alive window: undici drops a socket after 4s idle,
    // so Node's 5s default can close first and kill a queued request with UND_ERR_SOCKET
    // ("fetch failed / other side closed", CI flake on 005/AC-019.1). headersTimeout must
    // stay above keepAliveTimeout (Node http contract).
    server.keepAliveTimeout = 75_000;
    server.headersTimeout = 76_000;
    return server;
  }

  async #serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const cors = this.#cors(request);
    if (request.method === 'OPTIONS') {
      response.writeHead(204, { ...securityHeaders, ...cors });
      response.end();
      return;
    }
    const url = new URL(request.url ?? '/', 'http://api.local');
    let body: unknown;
    try {
      const limit = uploadPath.test(url.pathname) ? maxUploadBodyBytes : maxBodyBytes;
      body = await ApiServer.#readJson(request, limit);
    } catch (error) {
      const large = error instanceof Error && error.message === tooLarge;
      const status = large ? 413 : 400;
      const code = large ? tooLarge : 'validation_failed';
      // The rest of an oversized body is drained, not read; the socket closes after the answer.
      const close: Record<string, string> = large ? { connection: 'close' } : {};
      ApiServer.#send(response, { status, body: { code, fields: [] } }, { ...cors, ...close });
      return;
    }
    const headers: Record<string, string> = {};
    Object.entries(request.headers).forEach(([name, value]) => {
      if (typeof value === 'string') {
        headers[name] = value;
      }
    });
    const answer = await this.#router.handle({
      method: request.method ?? 'GET',
      path: url.pathname,
      query: url.searchParams,
      headers,
      body,
      ...(request.socket.remoteAddress ? { remoteAddress: request.socket.remoteAddress } : {}),
    });
    ApiServer.#send(response, answer, cors);
    // Method, path, and status only: the body (loads, reps, rest, plates) is never logged
    // and the query string, which can carry an exercise name, stays out too (007/FR-011).
    this.#log?.(`${request.method ?? 'GET'} ${url.pathname} ${answer.status}`);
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
      'access-control-allow-headers': 'content-type, authorization, idempotency-key, x-locale',
      'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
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
