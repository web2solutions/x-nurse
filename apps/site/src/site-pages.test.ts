import {
  afterAll,
  beforeAll,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import { ApiClient } from '@x-nurse/contracts';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { createElement, isValidElement, type ReactNode } from 'react';
import { UiLocaleProvider } from '@x-nurse/ui';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { SiteLocaleProvider } from './components/site-locale-provider';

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
  permanentRedirect: (target: string) => {
    throw new Error(`permanentRedirect ${target}`);
  },
}));

function pageFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return pageFiles(file);
    return entry.isFile() && entry.name === 'page.tsx' ? [file] : [];
  });
}

async function each<T>(items: T[], visit: (item: T) => Promise<void>): Promise<void> {
  const [head, ...tail] = items;
  if (head === undefined) return;
  await visit(head);
  await each(tail, visit);
}

async function settle(): Promise<void> {
  await FrontEndCoverage.pause(80);
}

/** Client widgets follow the mocked request locale (032/FR-003). */
function inPortuguese(view: ReactNode): ReactNode {
  return createElement(
    SiteLocaleProvider,
    { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
  );
}

describe('024/FR-006 public site pages against the live API', () => {
  beforeAll(async () => {
    process.env.SITE_PUBLIC_READS_CACHE = 'off';
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('catalog');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  const visitPages = async (files: string[]): Promise<void> => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { SheetOpening } = await import('./components/guides/sheet-opening');
    const slugs: Record<string, string> = {
      peptideos: 'bpc-157',
      esteroides: 'cobertura-esteroide',
      sarms: 'cobertura-sarm',
      suplementos: 'cobertura-suplemento',
      'controle-de-danos': 'cobertura-insumo',
      insumos: 'cobertura-insumo',
      stacks: 'base-diaria',
      guia: api.articleSlug,
    };
    const pair = 'bpc-157-vs-tb-500';
    const redirects: Record<string, string> = {
      'guia/insumos/page.tsx': '/pt/guide/harm-control',
      'insumos/page.tsx': '/pt/harm-control',
      'insumos/[slug]/page.tsx': '/pt/harm-control/cobertura-insumo',
      'insumos/comparar/[pair]/page.tsx': `/pt/harm-control/compare/${pair}`,
    };
    await each(files, async (file) => {
      const relative = path.relative(path.join(process.cwd(), 'apps/site/src/app'), file);
      const [section = ''] = relative.split(path.sep);
      const props = {
        params: Promise.resolve({
          slug: slugs[section],
          id: section === 'alimentos'
            ? '00000000-0000-4000-8000-000000000803'
            : '00000000-0000-4000-8000-000000000809',
          pair,
          token: 'missing',
          name: 'supino%20reto',
        }),
        searchParams: Promise.resolve({}),
      };
      const page: {
        default: (values: typeof props) => ReactNode;
        generateMetadata?: (values: typeof props) => Promise<{ title?: string }>;
      } = await import(file);
      const destination = redirects[relative];
      if (destination) {
        await expect(Promise.resolve().then(() => page.default(props))).rejects
          .toThrow(`permanentRedirect ${destination}`);
        return;
      }
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      try {
        if (page.generateMetadata) {
          const meta = await page.generateMetadata(props);
          expect(meta.title, relative).toBeString();
        }
        const view = await page.default(props);
        expect(isValidElement(view), relative).toBe(true);
        const resolved = await FrontEndCoverage.resolveServerTree(view, [SheetOpening]);
        await act(async () => {
          root.render(inPortuguese(resolved));
        });
        await FrontEndCoverage.waitUntilSettled(host, act);
        expect(host.querySelector('h1, h2')?.textContent?.trim(), relative).toMatch(/\S/u);
        await FrontEndCoverage.interact(host, act, 24);
      } catch (error) {
        throw new Error(`Rendering ${relative} failed`, { cause: error });
      } finally {
        await act(async () => {
          root.unmount();
        });
        host.remove();
      }
    });
  };

  test('024/AC-006.2 renders and exercises the first public site pages', async () => {
    const files = pageFiles(path.join(process.cwd(), 'apps/site/src/app')).sort();
    await visitPages(files.slice(0, Math.ceil(files.length / 2)));
  }, 600_000);

  test('024/AC-006.2 renders and exercises the remaining public site pages', async () => {
    const files = pageFiles(path.join(process.cwd(), 'apps/site/src/app')).sort();
    await visitPages(files.slice(Math.ceil(files.length / 2)));
  }, 600_000);

  test('024/AC-006.2 renders the published peptide guide and its widgets', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { ProductPage } = await import('./components/product-page');
    const view = await FrontEndCoverage.resolveServerTree(
      await ProductPage({ slug: 'bpc-157', section: 'peptideos' }),
    );
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(inPortuguese(view));
    });
    await act(async () => {
      await settle();
    });
    await FrontEndCoverage.waitUntilText(host, act, /BPC-157/u, 40000);
    await FrontEndCoverage.interact(host, act, 24);
    expect(host.textContent).toContain('BPC-157');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }, 360_000);

  test('005/FR-008 shows curated pairs in a category without a domain illustration', async () => {
    const guides = await import('./lib/domain-guides');
    const { CatalogPage } = await import('./components/catalog-page');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const operator = new ApiClient(api.origin, (input, init) => fetch(input, init));
    const category = '00000000-0000-4000-8000-000000000801';
    const [pair] = await operator.adminAddPair(api.operatorToken, category, [
      '00000000-0000-4000-8000-000000000802',
      '00000000-0000-4000-8000-000000000806',
    ]);
    if (!pair) throw new Error('Expected a saved comparison pair.');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    // Exercise the plain layout independently of which domains currently ship artwork.
    const illustrated = spyOn(guides, 'hasWorld').mockReturnValue(false);
    try {
      const view = await CatalogPage({ type: 'peptide', params: { categoria: 'peptideos' } });
      await act(async () => { root.render(inPortuguese(view)); });
      const comparison = host.querySelector('[data-testid="suggested-pairs"] a');
      expect(comparison?.textContent).toMatch(/BPC-157 vs TB-500/u);
<<<<<<< HEAD
      expect(comparison?.getAttribute('href')).toBe('/pt/peptides/compare/bpc-157-vs-tb-500');
      expect(host.querySelector('h1')?.textContent).toContain('Peptídeos');
=======
      expect(comparison?.getAttribute('href')).toBe('/peptideos/comparar/bpc-157-vs-tb-500');
      expect(host.querySelector('h1')?.textContent).toMatch(/peptídeos?/iu);
>>>>>>> 66737ffe (fix(005): match the peptide heading and the skin test fixtures)
      expect(host.querySelectorAll('dl[aria-label="Números do catálogo"] dt').length).toBe(4);
      expect(host.textContent).toContain('2 publicados');
      await operator.adminRemovePair(api.operatorToken, category, pair.id);
      const refreshed = await CatalogPage({ type: 'peptide', params: { categoria: 'peptideos' } });
      await act(async () => { root.render(inPortuguese(refreshed)); });
      expect(host.querySelectorAll('[data-testid="suggested-pairs"]').length).toBe(0);
    } finally {
      illustrated.mockRestore();
      await act(async () => { root.unmount(); });
      host.remove();
    }
  }, 120_000);

  test('024/AC-006.2 renders catalog filters, the peptide guide sheet, and an empty search', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { CatalogPage } = await import('./components/catalog-page');
    const { PeptideGuideView } = await import('./components/peptide-guide');
    const { catalog } = await import('./lib/catalog');
    const queries = [
      {},
      { q: 'bpc' },
      { q: 'zzzz-sem-resultado' },
      { vista: 'tabela', ordem: 'nome' },
      { objetivo: 'recuperacao' },
      { sequencia: '1' },
    ];
    await each(queries, async (params) => {
      const view = await FrontEndCoverage.resolveServerTree(
        await CatalogPage({ type: 'peptide', params }),
      );
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(inPortuguese(view));
      });
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(host.querySelector('h1')?.textContent).toMatch(/peptídeos?/iu);
      if (params.q === 'zzzz-sem-resultado') {
        expect(host.querySelector('a[href="/peptideos/bpc-157"]')).toBeNull();
      }
      await FrontEndCoverage.interact(host, act, 16);
      await act(async () => {
        root.unmount();
      });
      host.remove();
    });
    const product = await catalog.publicProduct('bpc-157');
    const guide = product?.guide;
    expect(guide).toBeTruthy();
    if (guide) {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(inPortuguese(createElement(PeptideGuideView, { guide })));
      });
      expect(host.querySelector('[data-testid="guide-scalar-aminoAcidSequence"]')?.textContent)
        .toContain('Gly-Glu-Pro');
      const incomplete = {
        ...guide,
        scalars: {},
        texts: {
          description: { pt: 'Texto em português', en: null },
          storage: { en: 'Storage details', pt: null },
        },
        syringe: null,
        protocolTiers: [],
        blendComponents: [],
        reconstitution: [],
      };
      await act(async () => {
        root.render(inPortuguese(createElement(PeptideGuideView, { guide: incomplete })));
      });
      expect(host.querySelectorAll('h3')).toHaveLength(2);
      expect(host.querySelector('[data-testid="guide-text-description"]')?.textContent)
        .toContain('Texto em português');
      expect(host.querySelector('[data-testid="guide-text-storage"]')?.textContent)
        .toContain('Storage details');
      const emptySections = 'table, dl, [data-testid="guide-protocol-tiers"]';
      expect(host.querySelectorAll(emptySections)).toHaveLength(0);
      const structured = {
        ...guide,
        syringe: null,
        scalars: {
          ...guide.scalars,
          synonyms: JSON.stringify([
            { routePt: 'oral', available: true, details: { forms: ['A', 'B'] } },
            { routePt: 'tópica', available: false, details: { forms: [] } },
          ]),
        },
        blendComponents: [{ slug: 'tb-500', name: 'TB-500' }],
        gaps: ['scalars.halfLife'],
      };
      await act(async () => {
        root.render(inPortuguese(createElement(PeptideGuideView, { guide: structured })));
      });
      expect(host.querySelector('[data-testid="guide-blends"] li')?.textContent).toBe('TB-500');
      expect(host.querySelector('[data-testid="guide-gap-scalars.halfLife"]')?.textContent)
        .toContain('Meia-vida');
      const synonyms = host.querySelector('[data-testid="guide-scalar-synonyms"]');
      expect(synonyms?.textContent).toContain('1 · Via (PT)');
      expect(synonyms?.textContent).toContain('tópica');
      expect(synonyms?.textContent).toContain('Não consta no guia');
      await act(async () => {
        root.unmount();
      });
      host.remove();
    }
  }, 360_000);

  test('024/AC-006.2 renders the other catalog openings and walks the application wizard', async () => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { CatalogPage } = await import('./components/catalog-page');
    const { ProductPage } = await import('./components/product-page');
    const catalogs = [
      { type: 'steroid' as const, params: { vista: 'tabela' } },
      { type: 'SARM' as const, params: {} },
      { type: 'supplement' as const, params: { objetivo: 'recuperacao' } },
      { type: 'supply' as const, params: {} },
    ];
    await each(catalogs, async (catalog) => {
      const view = await FrontEndCoverage.resolveServerTree(await CatalogPage(catalog));
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      await act(async () => {
        root.render(inPortuguese(view));
      });
      await FrontEndCoverage.waitUntilSelector(host, act, 'h1');
      const headings = {
        steroid: 'Esteroides', SARM: 'SARMs', supplement: 'Suplementos', supply: 'Controle de danos',
      };
      expect(host.querySelector('h1')?.textContent?.toLocaleLowerCase('pt-BR'))
        .toContain(headings[catalog.type].toLocaleLowerCase('pt-BR'));
      if (catalog.type === 'steroid') expect(host.textContent).toContain('Toque em uma ampola');
      if (catalog.type === 'SARM') expect(host.textContent).toContain('Meia-vida de 24 h');
      if (catalog.type === 'supplement') {
        const active = host.querySelector('nav[aria-label="Objetivo"] a[aria-current="true"]');
        expect(active?.textContent).toContain('Recuperação');
      }
      await FrontEndCoverage.interact(host, act, 12);
      await act(async () => {
        root.unmount();
      });
      host.remove();
    });
    const { SheetOpening } = await import('./components/guides/sheet-opening');
    const sheets = [
      { slug: 'bpc-157', section: 'peptideos' as const },
      { slug: 'cobertura-esteroide', section: 'esteroides' as const },
      { slug: 'cobertura-sarm', section: 'sarms' as const },
      { slug: 'cobertura-suplemento', section: 'suplementos' as const },
      { slug: 'cobertura-insumo', section: 'controle-de-danos' as const },
    ];
    await each(sheets, async (sheet) => {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      try {
        window.history.replaceState(null, '', '/');
        const product = await ProductPage(sheet);
        const view = await FrontEndCoverage.resolveServerTree(product, [SheetOpening]);
        await act(async () => {
          root.render(inPortuguese(view));
        });
        await FrontEndCoverage.waitUntilText(
          host,
          act,
          /BPC|Esteroide|SARM|Suplemento|Insumo|cobertura/iu,
          40000,
        );
        if (sheet.slug === 'bpc-157') {
          expect(host.querySelector('h1')?.textContent).toBe('BPC-157');
          const wizard = host.querySelector('[data-testid="step-wizard"]');
          if (!wizard) throw new Error('Missing application wizard.');
          await each(['Preparo', 'Aplicação', 'Dosagem'], async (label) => {
            const next = [...wizard.querySelectorAll('button')]
              .find((button) => button.textContent?.includes('Próximo'));
            if (!next) throw new Error(`Missing next step for ${label}.`);
            await act(async () => {
              next.click();
            });
            expect(wizard.querySelector('h3')?.textContent).toContain(label);
          });
        } else {
          expect(host.querySelector('h1')?.textContent).toContain('de cobertura');
        }
        await FrontEndCoverage.interact(host, act, 16);
      } finally {
        await act(async () => {
          root.unmount();
        });
        host.remove();
      }
    });
  }, 300_000);
});
