/** Drop encodings that fetch already decoded, and keep every Set-Cookie. */
function proxyHeaders(upstream) {
  const headers = new Headers();
  upstream.forEach((value, key) => {
    const name = key.toLowerCase();
    if (name === 'content-encoding' || name === 'content-length' || name === 'transfer-encoding' || name === 'set-cookie') return;
    headers.append(key, value);
  });
  const cookies = typeof upstream.getSetCookie === 'function' ? upstream.getSetCookie() : [];
  cookies.forEach((cookie) => headers.append('set-cookie', cookie));
  return headers;
}

/**
 * Forwards /v1 to the API of the settings. The browser only talks to this origin (decision
 * 0034). On the owner's server nginx does this work (035).
 */
export default async function middleware(request) {
  const url = new URL(request.url);
  if (url.pathname !== '/v1' && !url.pathname.startsWith('/v1/')) return undefined;
  const origin = process.env.API_ORIGIN?.trim();
  if (!origin) return new Response('API_ORIGIN is not set', { status: 503 });
  const target = new URL(url.pathname + url.search, origin);
  const headers = new Headers(request.headers);
  headers.delete('host');
  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
    init.duplex = 'half';
  }
  const upstream = await fetch(target, init);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: proxyHeaders(upstream.headers),
  });
}

export const config = { matcher: ['/v1', '/v1/:path*'] };
