import {
  afterAll, beforeAll, describe, expect, mock, test,
} from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

mock.module('server-only', () => ({}));

mock.module('./lib/site-request-locale', () => ({
  requestLocale: async () => 'pt' as const,
  requestPath: async () => '/pt',
}));

mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', variable: '--font', style: { fontFamily: 'font' } }),
}));

mock.module('next/navigation', () => ({
  useRouter: () => ({
    push: () => undefined,
    replace: () => undefined,
    prefetch: () => undefined,
    back: () => undefined,
  }),
  usePathname: () => {
    const pathName = (globalThis as Record<string, unknown>).XNU_PATH;
    return typeof pathName === 'string' ? pathName : '/';
  },
  useSearchParams: () => {
    const search = (globalThis as Record<string, unknown>).XNU_SEARCH;
    return new URLSearchParams(typeof search === 'string' ? search : '');
  },
  notFound: () => {
    throw new Error('notFound');
  },
  redirect: () => {
    throw new Error('redirect');
  },
  permanentRedirect: () => {
    throw new Error('permanentRedirect');
  },
}));

describe('024/FR-006 public site coverage', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    await api.start('catalog');
    FrontEndCoverage.ensureDom();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/T-007 024/AC-006.1 shows catalog links and search on the public 404', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { default: Layout } = await import('./app/layout');
    const { default: NotFound } = await import('./app/not-found');
    const markup = renderToStaticMarkup(await Layout({ children: await NotFound() }));
    expect(markup).toContain('<html lang="pt-BR">');
    expect(markup).toContain('Página não encontrada');
    expect(markup).toMatch(/href="\/pt\/peptides"|href="\/pt\/peptideos"/);
    expect(markup).toMatch(/href="\/pt\/calculators"|href="\/pt\/calculadoras"/);
    expect(markup).toContain('href="#conteudo"');
  });

  test('024/T-007 024/AC-006.1 the browser API proxy forwards API requests alone', async () => {
    const { NextRequest } = await import('next/server');
    const { middleware } = await import('./middleware');
    const page = await middleware(new NextRequest(new URL('/guia', api.origin), {
      headers: { 'accept-language': 'pt-BR,pt;q=0.9' },
    }));
    expect(page.status).toBe(307);
    expect(page.headers.get('location')).toMatch(/\/pt\/guia|\/pt\/guide/u);
    const response = await middleware(new NextRequest(new URL('/v1/health', api.origin)));
    expect(response.status).toBe(200);
    expect(response.headers.has('content-length')).toBe(false);
    expect(response.headers.has('content-encoding')).toBe(false);
    const rejected = await middleware(new NextRequest(new URL('/v1/app/auth/sign-in', api.origin), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}',
    }));
    expect(rejected.status).toBe(400);
  });

  test('024/T-007 024/AC-006.1 returns the published sitemap and protects private paths', async () => {
    const { default: sitemap } = await import('./app/sitemap');
    const { default: robots } = await import('./app/robots');
    const routes = (await sitemap()).map(({ url }) => new URL(url).pathname);
    expect(routes).toEqual(expect.arrayContaining([
      '/pt/peptides/bpc-157',
      '/en/peptides/bpc-157',
      '/pt/stacks/base-diaria',
      '/pt/guide/preparo-cobertura',
    ]));
    expect(routes).not.toContain('/internal');
    const policy = robots();
    if (process.env.APP_ENV === 'preview') {
      expect(policy.rules).toEqual({ userAgent: '*', disallow: '/' });
    } else {
      expect(policy.rules).toMatchObject({ disallow: ['/internal', '/p', '/convite'] });
    }
  });

  test('024/T-007 024/AC-006.1 handles published molecules, referral redirects and unsigned refreshes', async () => {
    const { GET: molecule } = await import('./app/molecula/[slug]/route');
    const { GET: invite } = await import('./app/convite/[code]/route');
    const { POST: refresh } = await import('./app/internal/refresh/route');
    const published = await molecule(new Request(api.origin), {
      params: Promise.resolve({ slug: 'bpc-157' }),
    });
    expect(published.status).toBe(200);
    expect(published.headers.get('x-robots-tag')).toBe('noindex');
    expect(await published.text()).toContain('V2000');
    const missing = await molecule(new Request(api.origin), {
      params: Promise.resolve({ slug: 'missing' }),
    });
    expect(missing.status).toBe(404);
    const invitation = await invite(new Request(api.origin), {
      params: Promise.resolve({ code: ' COVERAGE-AFF ' }),
    });
    expect(invitation.status).toBe(307);
    expect(invitation.headers.get('location')).toEndWith('/criar-conta?ref=coverage-aff&via=convite');
    expect(invitation.headers.get('x-robots-tag')).toBe('noindex');
    const previous = process.env.SITE_REFRESH_SECRET;
    try {
      process.env.SITE_REFRESH_SECRET = 'test-only-refresh-secret';
      expect((await refresh(new Request(api.origin, { method: 'POST' }))).status).toBe(401);
    } finally {
      if (previous === undefined) delete process.env.SITE_REFRESH_SECRET;
      else process.env.SITE_REFRESH_SECRET = previous;
    }
  });
});
