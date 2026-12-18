import { NextResponse, type NextRequest } from 'next/server';

const API_ORIGIN = 'https://x-coach-api.vercel.app';

/** Drop encodings the platform already decoded, and keep every Set-Cookie. */
function proxyHeaders(upstream: Headers): Headers {
  const headers = new Headers();
  upstream.forEach((value, key) => {
    const name = key.toLowerCase();
    if (name === 'content-encoding' || name === 'content-length' || name === 'transfer-encoding' || name === 'set-cookie') return;
    headers.append(key, value);
  });
  const cookies = typeof upstream.getSetCookie === 'function' ? upstream.getSetCookie() : [];
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return headers;
}

/** Browser calls stay on this host. The API project keeps its own protection wall. */
export async function middleware(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname !== '/v1' && !url.pathname.startsWith('/v1/')) return NextResponse.next();
  const target = new URL(url.pathname + url.search, API_ORIGIN);
  const headers = new Headers(request.headers);
  headers.delete('host');
  const bypass = process.env.API_PROTECTION_BYPASS;
  if (bypass) headers.set('x-vercel-protection-bypass', bypass);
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
