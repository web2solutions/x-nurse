/**
 * The signed refresh hook the API calls after a public-content write (002/FR-024, 005/FR-019).
 * The call confirms with 204 only when HMAC-SHA256(secret, timestamp + body) verifies against
 * a rotation secret and the timestamp is at most 60 seconds old; then every affected tag is
 * expired immediately (`{ expire: 0 }`: the hook is a webhook, so it cannot use the
 * Server-Action-only updateTag), and the next read of a cached page is a blocking re-fetch —
 * the "shows it on the next load" of AC-019.1. Public reads are cached under those same tags
 * (005/T-026, see lib/catalog.ts); reads also self-revalidate after 60 seconds, the bound
 * FR-019 sets for a missed refresh. The revalidate sink is injected so the handler is testable
 * without touching the cache.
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

export default async function handleRefresh(
  request: Request,
  revalidate: (tag: string) => void,
): Promise<Response> {
  if (secrets().length === 0) {
    return new Response(null, { status: 500 });
  }
  const timestamp = request.headers.get('x-timestamp') ?? '';
  const signature = request.headers.get('x-signature') ?? '';
  const raw = await request.text();
  if (!await authorized(timestamp, raw, signature)) {
    return new Response(null, { status: 401 });
  }
  let parsed: { tags?: unknown };
  try {
    parsed = JSON.parse(raw) as { tags?: unknown };
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!Array.isArray(parsed.tags)
    || !parsed.tags.every((tag) => typeof tag === 'string' && tag.length > 0 && tag.length <= 256)) {
    return new Response(null, { status: 400 });
  }
  (parsed.tags as string[]).forEach(revalidate);
  return new Response(null, { status: 204 });
}
