import { siteCallSchema } from '@x-nurse/contracts';
import type StaticPages from '../../../lib/pages/static-pages';

/**
 * The signed refresh hook the API calls after a public-content write (002/FR-024, 005/FR-019).
 * The call confirms with 204 only when HMAC-SHA256(secret, timestamp + body) verifies against
 * a rotation secret and the timestamp is at most 60 seconds old; then every affected tag is
 * expired immediately (`{ expire: 0 }`: the hook is a webhook, so it cannot use the
 * Server-Action-only updateTag), and the next read of a cached page is a blocking re-fetch —
 * the "shows it on the next load" of AC-019.1. Public reads are cached under those same tags
 * (005/T-026, see lib/catalog.ts); reads also self-revalidate after 60 seconds, the bound
 * FR-019 sets for a missed refresh. Where the pages are kept as files, the changed ones are made
 * before the answer (039/AC-002.1). The sinks are injected, so the handler is testable alone.
 */

const maxSkewSeconds = 60;

function secrets(): string[] {
  return (process.env.SITE_REFRESH_SECRET ?? '').split(',').map((secret) => secret.trim())
    .filter((secret) => secret.length > 0);
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/u.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(32);
  for (let index = 0; index < 32; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

/** Web Crypto's HMAC verify is constant-time; no timingSafeEqual oracle. */
async function authorized(timestamp: string, body: string, signature: string): Promise<boolean> {
  const at = Number(timestamp);
  if (!Number.isInteger(at) || timestamp.length > 20) {
    return false;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - at) > maxSkewSeconds) {
    return false;
  }
  const bytes = hexToBytes(signature);
  if (bytes === null) {
    return false;
  }
  const payload = new TextEncoder().encode(timestamp + body);
  const checks = secrets().map(async (secret) => {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    return crypto.subtle.verify('HMAC', key, bytes as BufferSource, payload);
  });
  return (await Promise.all(checks)).some(Boolean);
}

/** The part of the page generator that the hook uses; null where the pages are not kept. */
export type RefreshPages = Pick<StaticPages, 'all' | 'changed' | 'list' | 'one' | 'state'>;

export type RefreshSinks = {
  /** Forgets the reads of one content group. */
  revalidate: (tag: string) => void;
  pages: RefreshPages | null;
};

const refused = (status: number) => new Response(null, { status });

/** One page or all of them, on the word of an operator (039/FR-003). */
async function generate(target: string, pages: RefreshPages | null): Promise<Response> {
  if (!pages) return Response.json({ code: 'pages_off' }, { status: 409 });
  if (target !== 'all' && !(await pages.list()).includes(target)) {
    return Response.json({ code: 'not_found' }, { status: 404 });
  }
  if (target === 'all') {
    return await pages.all('operator') ? refused(202)
      : Response.json({ code: 'running' }, { status: 409 });
  }
  const reason = await pages.one(target);
  return reason === null ? refused(204)
    : Response.json({ code: 'page_failed', reason }, { status: 502 });
}

export default async function handleRefresh(
  request: Request,
  sinks: RefreshSinks,
): Promise<Response> {
  if (secrets().length === 0) return refused(500);
  const timestamp = request.headers.get('x-timestamp') ?? '';
  const signature = request.headers.get('x-signature') ?? '';
  const raw = await request.text();
  if (!await authorized(timestamp, raw, signature)) return refused(401);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return refused(400);
  }
  const asked = siteCallSchema.safeParse(body);
  if (!asked.success) return refused(400);
  if ('state' in asked.data) {
    const { pages } = sinks;
    return Response.json(pages
      ? { kept: true, ...pages.state(), addresses: await pages.list() } : { kept: false });
  }
  if ('generate' in asked.data) return generate(asked.data.generate, sinks.pages);
  if ('tags' in asked.data) {
    // Next forgets them after this answer, so a page made here would still show the old content.
    asked.data.tags.forEach(sinks.revalidate);
    return refused(204);
  }
  try {
    // The answer is the confirmation of the backoffice, so the pages come before it.
    await sinks.pages?.changed(asked.data.changed);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    return Response.json({ code: 'page_failed', reason }, { status: 502 });
  }
  return refused(204);
}
