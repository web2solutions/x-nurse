import {
  afterAll, beforeAll, describe, expect, mock, spyOn, test,
} from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { register } from './instrumentation';
import { catalog } from './lib/catalog';
import type { PageList } from './lib/pages/static-pages';
import { sitePages, startSitePages } from './lib/pages/site-pages';

// Before the pages are read: a module of the server refuses to load outside it.
mock.module('server-only', () => ({}));
const { GET: addresses } = await import('./app/internal/addresses/route');
const { GET: searchIndex } = await import('./app/busca.json/route');

const api = new LiveCoverageApi();
const signals = ['SIGINT', 'SIGTERM'] as const;

async function until(done: () => boolean, tries = 400): Promise<void> {
  if (done()) return;
  if (tries === 0) throw new Error('The pages were not made in time.');
  await Bun.sleep(25);
  await until(done, tries - 1);
}

describe('039/FR-001 the pages of the site, from the live API to the files', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    await api.start('catalog');
    await api.seedSiteDetails();
    await api.seedFoodComparisons();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('lists one address for each published item, with what it shows', async () => {
    const answer = await addresses();
    expect(answer.status).toBe(200);
    const { pages, frame } = await answer.json() as PageList;
    const byPath = new Map(pages.map((page) => [page.path, page]));
    expect(byPath.size).toBe(pages.length);
    expect(byPath.get('/pt')).toEqual({ path: '/pt', groups: ['*'], version: null });
    expect(byPath.get('/en/peptides')?.version).toBeNull();
    expect(byPath.get('/pt/peptides/bpc-157')?.groups).toContain('catalog');
    // 039/AC-001.1, AC-001.3: lazy readings are generated files in both languages.
    expect(byPath.get('/pt/peptides/texto/bpc-157.json')?.groups).toEqual(['catalog']);
    expect(byPath.get('/en/peptides/texto/bpc-157.json')?.version).toBe(
      byPath.get('/pt/peptides/bpc-157')?.version,
    );
    expect(byPath.get('/en/stacks/sequencia-publicada')?.groups).toEqual(['stacks', 'catalog']);
    expect(byPath.get('/pt/foods/00000000-0000-4000-8000-000000000830')?.groups)
      .toEqual(['nutrition', 'catalog']);
    expect(byPath.get('/en/programs/00000000-0000-4000-8000-000000000809')?.groups).toEqual(['training']);
    // The language is in the address, so both languages have the same pages (AC-001.3).
    const own = (locale: string) => pages.filter(({ path: one }) => one.split('/')[1] === locale)
      .map(({ path: one }) => one.slice(3));
    expect(own('en')).toEqual(own('pt'));
    expect(pages.filter(({ version }) => version !== null).length).toBeGreaterThan(5);
    expect(JSON.parse(frame)).toMatchObject({ catalogs: expect.any(Array) });
    // The same content has the same version, so a change elsewhere makes no page again.
    expect(((await (await addresses()).json()) as PageList).pages).toEqual(pages);
  }, 60_000);

  test('AC-004.1 — gives no list when a read of the API fails', async () => {
    const read = spyOn(catalog, 'publicStacks').mockRejectedValueOnce(new Error('no answer'));
    try {
      const answer = await addresses();
      expect(answer.status).toBe(503);
      expect(await answer.json()).toEqual({ code: 'unavailable' });
    } finally {
      read.mockRestore();
    }
  }, 60_000);

  test('FR-004 — a structure whose read fails is not an item without one', async () => {
    const { GET: molecule } = await import('./app/molecula/[slug]/route');
    const ask = (slug: string) => molecule(new Request(api.origin), {
      params: Promise.resolve({ slug }),
    });
    const found = await ask('bpc-157');
    expect(found.headers.get('cache-control')).toBe('no-cache');
    expect((await ask('not-published')).status).toBe(404);
    const read = spyOn(catalog, 'publicProduct').mockRejectedValueOnce(new Error('no answer'));
    try {
      expect((await ask('bpc-157')).status).toBe(503);
    } finally {
      read.mockRestore();
    }
  }, 60_000);

  test('FR-005 — gives the search one index of every published item', async () => {
    const answer = await searchIndex();
    // Outside a request there is no language, so the index is the English one.
    expect(answer.headers.get('cache-control')).toBe('no-cache');
    const found = (await answer.json() as { href: string }[]).map(({ href }) => href);
    expect(found).toContain('/en/peptides/bpc-157');
  }, 60_000);

  test('makes the files at the start of the server, once for each process', async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), 'site-pages-'));
    const saved = { ...process.env };
    const listeners = signals.map((signal) => process.listeners(signal));
    const connected = globalThis.fetch;
    let ready = false;
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: async (request) => {
        const { pathname } = new URL(request.url);
        // Next answers only after the start of the server ended.
        if (!ready) {
          ready = pathname === '/robots.txt';
          return new Response(null, { status: 503 });
        }
        if (pathname === '/internal/addresses') return addresses();
        return new Response(`page ${pathname}`, { status: pathname.endsWith('/404') ? 404 : 200 });
      },
    });
    // The site asks itself for its pages; every other request goes to the API.
    globalThis.fetch = Object.assign((
      input: Parameters<typeof fetch>[0],
      init?: RequestInit,
    ) => (String(input).startsWith(server.url.origin)
      ? Bun.fetch(input, init) : connected(input, init)), { preconnect: connected.preconnect });
    try {
      delete process.env.NEXT_RUNTIME;
      process.env.SITE_PAGES_DIR = folder;
      process.env.PORT = String(server.port);
      await register();
      expect(sitePages()).toBeNull();
      process.env.NEXT_RUNTIME = 'nodejs';
      await register();
      await until(() => sitePages()?.state().complete === true);
      const made = sitePages()!;
      expect(made.state()).toMatchObject({ failures: [], last: { reason: 'start' } });
      expect(await readFile(path.join(folder, 'pt/peptides/bpc-157.html'), 'utf8'))
        .toBe('page /pt/peptides/bpc-157');
      await startSitePages(folder, String(server.port));
      expect(sitePages()).toBe(made);
      made.stop();
    } finally {
      globalThis.fetch = connected;
      process.env = saved;
      signals.forEach((signal, index) => process.listeners(signal)
        .filter((listener) => !listeners[index]!.includes(listener))
        .forEach((listener) => process.removeListener(signal, listener)));
      delete (globalThis as unknown as Record<symbol, unknown>)[Symbol.for('x-coach.static-pages')];
      await server.stop(true);
      await rm(folder, { recursive: true, force: true });
    }
  }, 60_000);
});
