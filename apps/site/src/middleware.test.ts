import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { NextRequest } from 'next/server';
import { middleware } from './middleware';

// Decision 0034: the API answers without a Vercel login, so the site proxy does not
// send a protection bypass even when a leftover env value is present.
describe('site /v1 proxy', () => {
  const realFetch = globalThis.fetch;
  const calls: { input: unknown; init?: RequestInit }[] = [];

  beforeEach(() => {
    calls.length = 0;
    globalThis.fetch = ((input: unknown, init?: RequestInit) => {
      calls.push({ input, init });
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }));
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.API_PROTECTION_BYPASS;
  });

  it('forwards /v1 to the API without a Vercel protection bypass', async () => {
    process.env.API_PROTECTION_BYPASS = 'unused-wall-secret';
    const response = await middleware(new NextRequest('https://x-coach.app/v1/health'));
    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(String(calls[0]?.input)).toBe('http://127.0.0.1:8788/v1/health');
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.has('x-vercel-protection-bypass')).toBe(false);
  });
});

describe('site language prefix (032/FR-004, FR-005)', () => {
  it('redirects a first visit from the browser language', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/peptideos', {
      headers: { 'accept-language': 'pt-BR' },
    }));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://x-coach.app/pt/peptides');
  });

  it('rewrites a prefixed English path to the Portuguese filesystem page', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/en/peptides'));
    expect(response.headers.get('x-middleware-rewrite')).toContain('/peptideos');
  });

  it('rewrites a prefixed Portuguese public path without a redirect loop', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/pt/peptides/e2e-peptide'));
    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-rewrite')).toContain('/peptideos/e2e-peptide');
    expect(response.headers.get('x-middleware-request-x-site-path')).toBe('/pt/peptides/e2e-peptide');
  });

  it('032/FR-004 keeps the language prefix when insumos redirects to harm control', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/pt/insumos'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://x-coach.app/pt/harm-control');
  });

  it('039/AC-001.3 gives each language its own search index, and one address to a structure', async () => {
    const index = await middleware(new NextRequest('https://x-coach.app/en/busca.json', {
      headers: { 'accept-language': 'pt-BR' },
    }));
    expect(index.headers.get('x-middleware-rewrite')).toBe('https://x-coach.app/busca.json');
    expect(index.headers.get('x-middleware-request-x-site-locale')).toBe('en');
    const structure = await middleware(new NextRequest('https://x-coach.app/molecula/bpc-157'));
    expect(structure.status).toBe(200);
    expect(structure.headers.get('location')).toBeNull();
  });

  it.each(['pt', 'en'])('039/AC-001.3 rewrites the %s generated reading with its explicit locale', async (locale) => {
    const response = await middleware(new NextRequest(
      `https://x-coach.app/${locale}/peptides/texto/bpc-157.json`,
      { headers: { 'accept-language': locale === 'pt' ? 'en' : 'pt' } },
    ));
    expect(response.headers.get('x-middleware-rewrite'))
      .toBe('https://x-coach.app/peptideos/texto/bpc-157.json');
    expect(response.headers.get('x-middleware-request-x-site-locale')).toBe(locale);
  });

  it('032/FR-004 keeps the rewrite when the second middleware pass sees the stamped locale', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/peptideos', {
      headers: { 'accept-language': 'en', 'x-site-locale': 'pt', 'x-site-path': '/pt/peptides' },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
  });

  it('032/FR-005 stamps the browser language on an unprefixed share link', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/p/protocolo/e2e-token', {
      headers: { 'accept-language': 'pt-BR' },
    }));
    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-request-x-site-locale')).toBe('pt');
  });

  it('032/AC-005.1 prefers Accept-Language over a referer prefix on first visit', async () => {
    const response = await middleware(new NextRequest('https://x-coach.app/peptideos', {
      headers: {
        'accept-language': 'pt-BR',
        referer: 'https://x-coach.app/en/glossary',
      },
    }));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://x-coach.app/pt/peptides');
  });
});
