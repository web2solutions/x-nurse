import { NextResponse, type NextRequest } from 'next/server';

/** Read on each call: the server sets it when it starts, not when the site is built. */
const apiOrigin = () => process.env.API_ORIGIN?.trim() || 'http://127.0.0.1:8788';

/** Drop encodings that fetch already decoded, and keep every Set-Cookie. */
function proxyHeaders(upstream: Headers): Headers {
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

/** Browser calls stay on this host, and the API answers behind it (decision 0034, 035/FR-001). */
export async function middleware(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname !== '/v1' && !url.pathname.startsWith('/v1/')) return NextResponse.next();
  const target = new URL(url.pathname + url.search, apiOrigin());
  const headers = new Headers(request.headers);
  headers.delete('host');
  const init: RequestInit & { duplex?: 'half' } = {
    method: request.method,
    headers,
    redirect: 'manual',
  };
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
