import type { IncomingMessage, ServerResponse } from 'node:http';
import { createSequelize } from '@x-nurse/adapters';
import type { Env } from './api-config';
import Application, { type OpenDatabase } from './application';

/** Headers a rewrite may use to keep the caller's path when the function URL differs. */
const pathHeaders = ['x-forwarded-uri', 'x-invoke-path', 'x-vercel-original-url'];

/** Vercel sets this header itself and overwrites a value the client sends (002/FR-021). */
const vercelAddressHeader = 'x-vercel-forwarded-for';

function absolutePath(value: string, fallback: string | undefined): string {
  try {
    const parsed = new URL(value);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback ?? '/';
  }
}

/**
 * The path the router should see. A rewrite can leave the function URL in
 * `request.url`; the original path arrives in one of the forwarding headers,
 * either as a path or as an absolute URL.
 */
export function requestPath(
  url: string | undefined,
  headers: IncomingMessage['headers'],
): string {
  const forwarded = pathHeaders
    .map((name) => headers[name])
    .map((value) => (Array.isArray(value) ? value[0] : value))
    .find((value) => typeof value === 'string' && value !== '');
  const picked = forwarded ?? url ?? '/';
  const path = picked.startsWith('/') ? picked : absolutePath(picked, url);
  // The function lives under /api; the router paths start at /v1.
  return path.replace(/^\/api(?=\/v1(?:\/|$|\?))/, '');
}

/** One application per function instance. A failed open is not cached. */
export default class PreviewServer {
  static #pending: Promise<Application> | undefined;

  static reset(): void {
    PreviewServer.#pending = undefined;
  }

  static application(
    env: Env,
    open: OpenDatabase = (url) => createSequelize(url, { max: 1 }),
  ): Promise<Application> {
    if (PreviewServer.#pending === undefined) {
      // The rejection handler must not clear a newer open. A failed open runs
      // its catch only after this assignment, so a synchronous throw is not cached.
      const pending = PreviewServer.#open(env, open).catch((error: unknown) => {
        if (PreviewServer.#pending === pending) {
          PreviewServer.#pending = undefined;
        }
        throw error;
      });
      PreviewServer.#pending = pending;
    }
    return PreviewServer.#pending;
  }

  static async handle(
    request: IncomingMessage,
    response: ServerResponse,
    env: Env = process.env,
  ): Promise<void> {
    const path = requestPath(request.url, request.headers);
    if (path !== request.url) {
      request.url = path;
    }
    const application = await PreviewServer.application(env);
    await application.server.respond(request, response);
  }

  static async #open(env: Env, open: OpenDatabase): Promise<Application> {
    const application = new Application(
      { CLIENT_ADDRESS_HEADER: vercelAddressHeader, ...env },
      { open },
    );
    await application.verify();
    return application;
  }
}
