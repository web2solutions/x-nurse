import {
  afterAll, beforeAll, describe, expect, spyOn, test,
} from 'bun:test';
import {
  act, createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { api as client } from './api';
import { LanguageProvider } from './language';
import { CatalogDomainPage } from './pages/catalog-domain';
import { CategoriesPage } from './pages/categories';
import { EditorialPage } from './pages/editorial';
import { NutritionAdminPage } from './pages/nutrition';
import { ProductEditorPage } from './pages/product-editor';
import { OfficeSignIn } from './pages/sign-in';
import { OfficeSessionProvider, RequireOperator, useOfficeSession } from './session';

const api = new LiveCoverageApi();

function Operator({ children }: { children?: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    start({
      status: 'signed_in',
      token: api.operatorToken,
      email: 'root@example.test',
      roles: ['super admin'],
    });
  }, [start]);
  return session ? children : null;
}

type Hold = {
  arm: () => void;
  reached: Promise<void>;
  release: () => void;
  restore: () => void;
};

function holdPath(match: (path: string) => boolean): Hold {
  const send = globalThis.fetch;
  let release: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let armed = false;
  let reached: (() => void) | null = null;
  const arrival = new Promise<void>((resolve) => { reached = resolve; });
  const held = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://127.0.0.1');
    if (armed && match(url.pathname)) {
      reached?.();
      await gate;
    }
    return send(input, init);
  };
  globalThis.fetch = Object.assign(held, { preconnect: send.preconnect });
  return {
    reached: arrival,
    arm: () => {
      armed = true;
    },
    release: () => {
      release?.();
    },
    restore: () => {
      globalThis.fetch = send;
    },
  };
}

async function visit(
  path: string,
  page: ReactElement,
  exercise: (host: HTMLElement) => Promise<void>,
  session: 'operator' | 'renew' = 'operator',
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = session === 'renew'
    ? createMemoryRouter([
      {
        element: createElement(RequireOperator),
        children: [
          { path: '/catalogo/:id', element: page },
          { path: '*', element: page },
        ],
      },
      { path: '/entrar', element: createElement('p', null, 'entrar') },
    ], { initialEntries: [path] })
    : createMemoryRouter([
      { path: '/catalogo/:id', element: page },
      { path: '*', element: page },
    ], { initialEntries: [path] });
  try {
    await act(async () => {
      const tree = session === 'renew'
        ? createElement(RouterProvider, { router })
        : createElement(Operator, null, createElement(RouterProvider, { router }));
      root.render(createElement(LanguageProvider, null, createElement(
        OfficeSessionProvider,
        null,
        tree,
      )));
    });
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
  }
}

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

async function waitForRead(read: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      read,
      new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Expected the controlled read within 20 seconds.')), 20_000);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function waitGone(host: HTMLElement, selector: string, started = Date.now()): Promise<void> {
  if (!host.querySelector(selector)) return;
  if (Date.now() - started >= 20_000) throw new Error(`Still showing ${selector}.`);
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
  });
  await waitGone(host, selector, started);
}

describe('009/FR-029 skeleton and progress while a read is in flight', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedOfficeHistory();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-029.1 shows the food skeleton and names the read', async () => {
    const hold = holdPath((path) => path === '/v1/admin/nutrition/foods');
    hold.arm();
    try {
      await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
        await waitFor(host, '[data-testid="desk-skeleton"]');
        expect(host.textContent).toContain('Carregando alimentos');
        expect(host.querySelector('[data-testid="load-bar"]')).not.toBeNull();
        expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBeNull();
        expect(host.textContent).not.toContain('Abacate');
        hold.release();
        await waitText(host, /de \d+ alimentos/u);
        expect(host.querySelector('[data-testid="desk-skeleton"]')).toBeNull();
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/AC-029.2 shows the peptide skeleton and names the read', async () => {
    const hold = holdPath((path) => path === '/v1/admin/catalog/products');
    hold.arm();
    try {
      await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
        await waitFor(host, '[data-testid="desk-skeleton"]');
        expect(host.textContent).toContain('Carregando peptídeos');
        expect(host.querySelector('[data-testid="load-bar"]')).not.toBeNull();
        expect(host.textContent).not.toContain('BPC-157');
        hold.release();
        await waitFor(host, '[data-testid="catalog-table"]');
        expect(host.querySelector('[data-testid="desk-skeleton"]')).toBeNull();
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/AC-029.3 shows the provenance skeleton before the Abacate fact', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.glycemicIndex === null)
      ?? foods[0];
    if (!food) throw new Error('Missing food.');
    const hold = holdPath((path) => path === `/v1/admin/nutrition/foods/${food.id}/provenance`);
    hold.arm();
    try {
      await visit(
        `/nutricao/alimentos?alimento=${food.id}&fato=glycemicIndex`,
        createElement(NutritionAdminPage),
        async (host) => {
          await waitFor(host, '[data-testid="panel-skeleton"]');
          expect(host.textContent).toContain('Carregando proveniência');
          expect(host.textContent).not.toContain('Abacate · Índice glicêmico');
          hold.release();
          await waitFor(host, `[data-testid="provenance-panel-${food.id}"]`);
          expect(host.textContent).toContain(`${food.namePt || food.nameEn} · Índice glicêmico`);
          expect(host.querySelector('[data-testid="panel-skeleton"]')).toBeNull();
        },
      );
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/AC-029.4 shows the sheet skeleton before BPC-157', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    const hold = holdPath((path) => path === `/v1/admin/catalog/products/${product.id}`);
    hold.arm();
    try {
      await visit(`/catalogo/${product.id}`, createElement(ProductEditorPage), async (host) => {
        await waitFor(host, '[data-testid="panel-skeleton"]');
        expect(host.textContent).toContain('Carregando a ficha');
        expect(host.textContent).not.toContain('BPC-157');
        hold.release();
        await waitFor(host, '[data-testid="product-status"]');
        expect(host.textContent).toContain('BPC-157');
        expect(host.textContent).not.toContain('Carregando a ficha');
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/AC-029.5 shows the session skeleton while renewal is in flight', async () => {
    const hold = holdPath((path) => path === '/v1/admin/auth/renew');
    hold.arm();
    try {
      await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
        await waitFor(host, '[data-testid="session-skeleton"]');
        expect(host.textContent).toContain('Abrindo a sessão');
        expect(host.querySelector('input[name=email], input[name=password]')).toBeNull();
        hold.release();
      }, 'renew');
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/AC-029.6 keeps food rows and shows the bar on a later read', async () => {
    const diary = holdPath((path) => path === '/v1/admin/bi/nutrition');
    diary.arm();
    const hold = holdPath((path) => path === '/v1/admin/nutrition/foods');
    const realBi = client.adminBiNutrition.bind(client);
    let completed: (() => void) | null = null;
    const initialBi = new Promise<void>((resolve) => { completed = resolve; });
    const observeBi = spyOn(client, 'adminBiNutrition').mockImplementation(async (token) => {
      try {
        return await realBi(token);
      } finally {
        completed?.();
      }
    });
    try {
      await visit('/nutricao/alimentos?uso=diario', createElement(NutritionAdminPage), async (host) => {
        await waitText(host, /de \d+ alimentos/u);
        const count = host.querySelector('[data-testid="food-count"]')?.textContent ?? '';
        expect(count).toMatch(/de \d+ alimentos/u);
        const clear = [...host.querySelectorAll('a')].find((item) => item.textContent === 'Limpar filtro');
        if (!(clear instanceof HTMLElement)) throw new Error('Missing clear filter.');
        hold.arm();
        await act(async () => clear.click());
        await waitForRead(hold.reached);
        await waitFor(host, '[data-testid="load-bar"]');
        await act(async () => {
          diary.release();
          await waitForRead(initialBi);
        });
        expect(host.querySelector('[data-testid="load-bar"]')).not.toBeNull();
        expect(host.textContent).toContain('Carregando alimentos');
        expect(host.querySelector('[data-testid="desk-skeleton"]')).toBeNull();
        expect(host.querySelector('[data-testid="food-count"]')?.textContent).toMatch(/alimentos/u);
        hold.release();
        await waitGone(host, '[data-testid="load-bar"]');
        expect(host.querySelector('[data-testid="desk-skeleton"]')).toBeNull();
      });
    } finally {
      hold.release();
      hold.restore();
      diary.release();
      diary.restore();
      observeBi.mockRestore();
    }
  });

  test('009/FR-029 removes the skeleton when the food read fails', async () => {
    const send = globalThis.fetch;
    const refuse = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), 'http://127.0.0.1');
      if (url.pathname === '/v1/admin/nutrition/foods') {
        return new Response(JSON.stringify({ code: 'unexpected' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      return send(input, init);
    };
    globalThis.fetch = Object.assign(refuse, { preconnect: send.preconnect });
    try {
      await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
        await waitFor(host, '[data-testid="nutrition-admin-error"]');
        expect(host.querySelector('[data-testid="desk-skeleton"]')).toBeNull();
        expect(host.querySelector('[data-testid="load-bar"]')).toBeNull();
      });
    } finally {
      globalThis.fetch = send;
    }
  });

  test('009/FR-029 shows the pair skeleton before the category pairs arrive', async () => {
    const hold = holdPath((path) => path.startsWith('/v1/admin/comparison-pairs/'));
    try {
      await visit('/categorias', createElement(CategoriesPage), async (host) => {
        await waitFor(host, '[data-testid="categories-table"]');
        const open = host.querySelector('button[aria-label^="Pares de "]');
        if (!(open instanceof HTMLElement)) throw new Error('Missing pairs button.');
        hold.arm();
        await act(async () => open.click());
        await waitFor(host, '[data-testid="pairs-drawer"] [data-testid="panel-skeleton"]');
        expect(host.textContent).toContain('Carregando pares');
        expect(host.textContent).not.toContain('Nenhum par sugerido ainda.');
        expect(host.textContent).not.toContain('0 de 6 pares');
        hold.release();
        await waitGone(host, '[data-testid="pairs-drawer"] [data-testid="panel-skeleton"]');
        expect(host.querySelector('[data-testid="pairs-drawer"]')).not.toBeNull();
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/FR-029 shows the recommendation skeleton before the product recommendations arrive', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    const hold = holdPath((path) => path === `/v1/admin/products/${product.id}/recommendations`);
    hold.arm();
    try {
      await visit(`/catalogo/${product.id}`, createElement(ProductEditorPage), async (host) => {
        await waitFor(host, '[data-testid="product-status"]');
        await waitFor(host, '[data-testid="recommendation-skeleton"]');
        expect(host.textContent).toContain('Carregando recomendações');
        hold.release();
        await waitGone(host, '[data-testid="recommendation-skeleton"]');
        expect(host.textContent).toContain('Recomendações clínicas');
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/FR-029 shows the history skeleton before the publication versions arrive', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    const hold = holdPath((path) => path === `/v1/admin/catalog/products/${product.id}/history`);
    hold.arm();
    try {
      await visit(`/catalogo/${product.id}#proveniencia`, createElement(ProductEditorPage), async (host) => {
        await waitFor(host, '[data-testid="product-status"]');
        await waitText(host, /Carregando o histórico/u);
        expect(host.textContent).not.toContain('Ainda não publicado.');
        expect(host.textContent).not.toContain('Nenhuma versão de publicação está gravada.');
        hold.release();
        await waitGone(host, '[data-testid="product-history-skeleton"]');
        expect(host.textContent).toMatch(/Versão|Nenhuma versão de publicação está gravada|Ainda não publicado/u);
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });

  test('009/FR-029 shows the session skeleton on sign-in while renewal is in flight', async () => {
    const hold = holdPath((path) => path === '/v1/admin/auth/renew');
    hold.arm();
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const router = createMemoryRouter([
      { path: '/entrar', element: createElement(OfficeSignIn) },
      { path: '/painel', element: createElement('p', null, 'painel') },
    ], { initialEntries: ['/entrar'] });
    try {
      await act(async () => {
        root.render(createElement(LanguageProvider, null, createElement(
          OfficeSessionProvider,
          null,
          createElement(RouterProvider, { router }),
        )));
      });
      await waitFor(host, '[data-testid="session-skeleton"]');
      expect(host.textContent).toContain('Abrindo a sessão');
      expect(host.querySelector('input[name=email], input[name=password]')).toBeNull();
      hold.release();
    } finally {
      hold.release();
      hold.restore();
      await act(async () => root.unmount());
      router.dispose();
      host.remove();
    }
  });

  test('009/FR-029 shows the editorial history skeleton before the versions arrive', async () => {
    const hold = holdPath((path) => path.startsWith('/v1/admin/editorial/term/') && path.endsWith('/history'));
    try {
      await visit('/glossario', createElement(EditorialPage, { kind: 'term' }), async (host) => {
        await waitFor(host, '[data-testid="editorial-table"]');
        const row = host.querySelector('[data-testid="editorial-table"] tbody tr');
        if (!(row instanceof HTMLElement)) throw new Error('Missing glossary row.');
        hold.arm();
        await act(async () => row.click());
        await waitText(host, /Carregando o histórico/u);
        expect(host.textContent).not.toContain('Ainda não publicado.');
        hold.release();
        await waitGone(host, '[data-testid="editorial-history-skeleton"]');
      });
    } finally {
      hold.release();
      hold.restore();
    }
  });
});
