import { Elysia } from 'elysia';
import type RequestPipeline from './request-pipeline';
import type { Route } from './router';
import Server, { type Address } from './server';

export type ElysiaServerOptions = {
  readonly stopLimitMs?: number;
};

/**
 * The `Server` port over Elysia and `Bun.serve` (decision 0059), the only file that knows the
 * framework. Elysia has one route for everything and gives it to the pipeline: the order of the
 * matches, the 404 and 405 answers, and the paths a log may show are rules of 002.
 */
export default class ElysiaServer extends Server {
  /**
   * How long a stop waits for open requests (035/FR-016). The longest valid one is a meal photo:
   * two readers in sequence, 35 s. PM2 kills after 50 s, so this limit always comes first.
   */
  static readonly stopLimitMs = 45_000;

  /**
   * Bun also ends a request without traffic after this time, and its default is 10 s: it must
   * pass the 60 s that nginx waits for an answer. It also outlives the idle window of the
   * clients: undici drops a socket after 4 s, and a server that closes first kills a queued
   * request (CI flake on 005/AC-019.1).
   */
  static readonly idleTimeoutSeconds = 75;

  readonly #pipeline: RequestPipeline;

  readonly #stopLimitMs: number;

  #listening: Bun.Server<undefined> | undefined;

  constructor(pipeline: RequestPipeline, options: ElysiaServerOptions = {}) {
    super();
    this.#pipeline = pipeline;
    this.#stopLimitMs = options.stopLimitMs ?? ElysiaServer.stopLimitMs;
  }

  register(routes: readonly Route[]): this {
    this.#pipeline.add(routes);
    return this;
  }

  async start(address: Address): Promise<Address> {
    // The pipeline reads the body itself, with the limit of each route.
    const app = new Elysia().all('*', ({ request }) => (
      this.#pipeline.respond(request, this.#listening?.requestIP(request)?.address)
    ), { parse: 'none' });
    // Not `app.listen`: it shares a port in use without a word (`reusePort`). Here a port in use
    // is an error, unless the instances of PM2 ask to share it.
    this.#listening = Bun.serve({
      hostname: address.host,
      port: address.port,
      reusePort: address.shared ?? false,
      idleTimeout: ElysiaServer.idleTimeoutSeconds,
      // The pipeline answers a large body with its own 413, headers, and log.
      maxRequestBodySize: Number.MAX_SAFE_INTEGER,
      fetch: (request) => app.handle(request),
    });
    return { host: address.host, port: this.#listening.port ?? address.port };
  }

  async stop(): Promise<void> {
    const server = this.#listening;
    if (!server) return;
    const limit = setTimeout(() => { server.stop(true); }, this.#stopLimitMs);
    try {
      await server.stop(false);
    } finally {
      clearTimeout(limit);
      // The open requests are answered. What is left are idle connections, which would reach
      // an application that is closing.
      await server.stop(true);
    }
  }
}
