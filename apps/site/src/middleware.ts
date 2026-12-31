import { locales } from '@x-nurse/i18n';
import { NextResponse, type NextRequest } from 'next/server';
import SiteLocale from './lib/site-locale';

/** Read on each call: the server sets it when it starts, not when the site is built. */
const apiOrigin = () => process.env.API_ORIGIN?.trim() || 'http://127.0.0.1:8788';

const comparisonPair = /^(\/(?:peptideos|suplementos|esteroides|sarms|controle-de-danos))\/comparar\/[^/]+$/u;

/** Drop encodings the platform already decoded, and keep every Set-Cookie. */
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

async function proxyApi(request: NextRequest): Promise<Response> {
  const url = new URL(request.url);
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

function skipLocale(pathname: string): boolean {
  // Generated readings carry language, unlike ordinary static assets.
  if (/^\/(?:en|pt)\/peptides\/texto\/[\w-]+\.json$/u.test(pathname)) return false;
  return pathname.startsWith('/_next')
    || pathname.startsWith('/app')
    || pathname.startsWith('/internal')
    || pathname.startsWith('/p/')
    // The structures have no words: one address serves both languages (039/FR-001).
    || pathname.startsWith('/molecula/')
    || pathname === '/pagina-ausente-idioma'
    || pathname === '/robots.txt'
    || pathname === '/sitemap.xml'
    || [
      '/entrar', '/criar-conta', '/confirmar', '/confirmar-exclusao',
      '/esqueci-a-senha', '/recuperar-senha',
    ].includes(pathname)
    || pathname.includes('.');
}

/** Browser calls stay on this host. The API answers without a Vercel login (decision 0034). */
export async function middleware(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname === '/v1' || url.pathname.startsWith('/v1/')) {
    return proxyApi(request);
  }
  const indexed = locales.find((one) => SiteLocale.searchIndex(one) === url.pathname);
  if (indexed) {
    const headers = new Headers(request.headers);
    headers.set(SiteLocale.header, indexed);
    return NextResponse.rewrite(new URL('/busca.json', request.url), { request: { headers } });
  }
  if (skipLocale(url.pathname)) {
    // Share links stay unprefixed (012). Stamp the browser language so the page
    // still follows 032/FR-005 instead of falling through to English.
    const stamped = request.headers.get(SiteLocale.header);
    if (stamped && SiteLocale.isLocale(stamped)) {
      return NextResponse.next();
    }
    const headers = new Headers(request.headers);
    headers.set(SiteLocale.header, SiteLocale.firstVisit(request.headers.get('accept-language')));
    headers.set('x-site-path', url.pathname);
    headers.set('x-site-search', url.search);
    return NextResponse.next({ request: { headers } });
  }
  const locale = SiteLocale.localeOf(url.pathname);
  if (locale) {
    const rest = url.pathname.split('/').filter(Boolean).slice(1);
    if (rest[0] === 'insumos' || (rest[0] === 'guide' && rest[1] === 'insumos')
      || (rest[0] === 'guia' && rest[1] === 'insumos')) {
      const target = new URL(SiteLocale.publicPath(locale, url.pathname) + url.search, request.url);
      return NextResponse.redirect(target);
    }
  }
  if (!locale) {
    // Next.js runs middleware again on the rewritten filesystem path. The first
    // pass already stamped the language; without this the public prefix loops.
    const stamped = request.headers.get(SiteLocale.header);
    if (stamped && SiteLocale.isLocale(stamped)) {
      return NextResponse.next();
    }
    const first = url.pathname.split('/').filter(Boolean)[0] ?? '';
    if (/^[a-z]{2}$/u.test(first) && first !== 'p') {
      return NextResponse.rewrite(new URL('/pagina-ausente-idioma', request.url));
    }
    const chosen = SiteLocale.firstVisit(request.headers.get('accept-language'));
    const target = new URL(SiteLocale.publicPath(chosen, url.pathname) + url.search, request.url);
    return NextResponse.redirect(target);
  }
  // Every pair of a section is one page; the browser reads the pair from the address (AC-001.2).
  const internal = SiteLocale.internalPath(url.pathname).replace(comparisonPair, '$1/comparar');
  const rewritten = new URL(internal + url.search, request.url);
  const headers = new Headers(request.headers);
  headers.set(SiteLocale.header, locale);
  headers.set('x-site-path', url.pathname);
  headers.set('x-site-search', url.search);
  const response = NextResponse.rewrite(rewritten, { request: { headers } });
  return response;
}

export const config = {
  matcher: ['/v1', '/v1/:path*', '/((?!_next/static|_next/image|favicon.ico).*)'],
};
