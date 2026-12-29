import {
  afterAll, beforeAll, describe, expect, test,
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
import { NutritionAdminPage } from './pages/nutrition';
import { ProductEditorPage } from './pages/product-editor';
import { OfficeSessionProvider, useOfficeSession } from './session';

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

async function visit(
  path: string,
  page: ReactElement,
  exercise: (host: HTMLElement, router: ReturnType<typeof createMemoryRouter>) => Promise<void>,
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([
    { path: '/catalogo/:id', element: page },
    { path: '*', element: page },
  ], { initialEntries: [path] });
  try {
    await act(async () => {
      root.render(createElement(LanguageProvider, null, createElement(
        OfficeSessionProvider,
        null,
        createElement(Operator, null, createElement(RouterProvider, { router })),
      )));
    });
    await exercise(host, router);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
  }
}

async function search(host: HTMLElement, value: string) {
  const field = host.querySelector('input[type="search"]');
  if (!(field instanceof HTMLInputElement)) throw new Error('Missing search.');
  await act(async () => FrontEndCoverage.writeField(field, value));
}

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

function rowOf(host: HTMLElement, name: string): HTMLTableRowElement {
  const row = [...host.querySelectorAll('tr')].find((item) => item.textContent?.includes(name));
  if (!(row instanceof HTMLTableRowElement)) throw new Error(`Missing the ${name} row.`);
  return row;
}

describe('009/FR-028 one-fact provenance panel', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedOfficeHistory();
  }, 300_000);

  afterAll(async () => api.stop());

  (['success', 'failure'] as const).forEach((outcome) => {
    test(`009/T-040 a late peptide ${outcome} cannot replace the blend domain`, async () => {
      const source = await client.adminProduct(api.operatorToken, '00000000-0000-4000-8000-000000000802');
      if (!source.categoryId) throw new Error('Missing stored source category');
      const blend = await client.adminCreateProduct(api.operatorToken, {
        name: `Scoped blend ${outcome}`,
        slug: `scoped-blend-${outcome}`,
        type: 'blend',
        categoryId: source.categoryId,
        facts: source.facts,
        texts: {},
      });
      const original = globalThis.fetch;
      let release = () => {};
      const gate = new Promise<void>((resolve) => { release = resolve; });
      let waiting = 0;
      const deliver = async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await original(input, init);
        const address = input instanceof Request ? input.url : String(input);
        const url = new URL(address, window.location.href);
        if (url.pathname === '/v1/admin/catalog/products' && url.searchParams.get('type') === 'peptide') {
          waiting += 1;
          await gate;
          if (outcome === 'failure') throw new TypeError('Expected delayed transport failure');
        }
        return response;
      };
      globalThis.fetch = Object.assign(deliver, { preconnect: original.preconnect });
      try {
        await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host, router) => {
          for (let attempt = 0; attempt < 100 && waiting === 0; attempt += 1) {
            // eslint-disable-next-line no-await-in-loop
            await act(async () => FrontEndCoverage.pause(10));
          }
          expect(waiting).toBeGreaterThan(0);
          await act(async () => { await router.navigate('/farmacologia/blends'); });
          await waitText(host, new RegExp(blend.name, 'u'));
          await search(host, blend.name);
          await act(async () => { release(); await FrontEndCoverage.pause(60); });
          expect(rowOf(host, blend.name).textContent).toContain(blend.name);
          expect(host.querySelector('[role="alert"]')).toBeNull();
        });
      } finally {
        release();
        globalThis.fetch = original;
      }
    });
  });

  test('009/T-045 reports and retries category usage without unmounting the catalog', async () => {
    const original = globalThis.fetch;
    let failUsage = true;
    let releaseBi = () => {};
    const biGate = new Promise<void>((resolve) => { releaseBi = resolve; });
    const deliver = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await original(input, init);
      const address = input instanceof Request ? input.url : String(input);
      const url = new URL(address, window.location.href);
      if (failUsage && url.pathname === '/v1/admin/catalog/products' && !url.searchParams.has('type')) {
        throw new TypeError('Expected category usage transport failure');
      }
      if (url.pathname === '/v1/admin/bi/pharmacology') await biGate;
      return response;
    };
    globalThis.fetch = Object.assign(deliver, { preconnect: original.preconnect });
    try {
      await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
        await waitFor(host, '[data-testid="catalog-category-error"]');
        await waitFor(host, '[data-testid="catalog-table"]');
        const table = host.querySelector('[data-testid="catalog-table"]');
        const retry = host.querySelector('[data-testid="catalog-category-error"] button');
        if (!(retry instanceof HTMLButtonElement)) throw new Error('Missing category retry');
        expect(retry.disabled).toBe(true);
        releaseBi();
        await waitFor(host, '[data-testid="catalog-category-error"] button:not(:disabled)');
        expect(retry.disabled).toBe(false);
        failUsage = false;
        await act(async () => { retry.click(); });
        for (let attempt = 0; attempt < 500 && host.querySelector('[data-testid="catalog-category-error"]'); attempt += 1) {
          // eslint-disable-next-line no-await-in-loop
          await act(async () => FrontEndCoverage.pause(20));
        }
        expect(host.querySelector('[data-testid="catalog-category-error"]')).toBeNull();
        expect(host.querySelector('[data-testid="catalog-table"]')).toBe(table);
      });
    } finally {
      releaseBi();
      globalThis.fetch = original;
    }
  });

  (['eligible', 'ineligible', 'confirmation'] as const).forEach((outcome) => {
    test(`009/T-053 retains a category draft through failed and ${outcome} metadata recovery`, async () => {
      const source = await client.adminProduct(api.operatorToken, '00000000-0000-4000-8000-000000000802');
      if (!source.categoryId) throw new Error('Missing stored category');
      const unused = await client.adminCreateCategory(api.operatorToken, {
        slug: `category-draft-${outcome}`, namePt: `Categoria ${outcome}`, nameEn: `Category ${outcome}`, color: null,
      });
      const newer = outcome === 'eligible' ? await client.adminCreateCategory(api.operatorToken, {
        slug: 'category-newer-eligible', namePt: 'Categoria posterior', nameEn: 'Later category', color: null,
      }) : null;
      const product = await client.adminCreateProduct(api.operatorToken, {
        name: `Category draft ${outcome}`,
        slug: `category-draft-${outcome}`,
        type: 'peptide',
        categoryId: source.categoryId,
        facts: source.facts,
        texts: {},
      });
      const original = globalThis.fetch;
      let failBi = true;
      let failUsage = false;
      let usageWaiting = false;
      let writes = 0;
      let releaseUsage = () => {};
      const usageGate = new Promise<void>((resolve) => { releaseUsage = resolve; });
      let holdWrite = false;
      let writeWaiting = false;
      let releaseWrite = () => {};
      const writeGate = new Promise<void>((resolve) => { releaseWrite = resolve; });
      const deliver = async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await original(input, init);
        const address = input instanceof Request ? input.url : String(input);
        const url = new URL(address, window.location.href);
        const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
        if (method === 'PUT' && url.pathname === `/v1/admin/catalog/products/${product.id}`) {
          writes += 1;
          if (holdWrite) { writeWaiting = true; await writeGate; }
        }
        if (failBi && url.pathname === '/v1/admin/bi/pharmacology') {
          throw new TypeError('Expected BI transport failure');
        }
        if (failUsage && method === 'GET' && url.pathname === '/v1/admin/catalog/products' && !url.searchParams.has('type')) {
          if (outcome === 'confirmation') { usageWaiting = true; await usageGate; }
          throw new TypeError('Expected category usage transport failure');
        }
        return response;
      };
      globalThis.fetch = Object.assign(deliver, { preconnect: original.preconnect });
      try {
        await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
          await waitText(host, /Tentar de novo/u);
          await search(host, product.name);
          const expand = rowOf(host, product.name).querySelector('button[aria-expanded]');
          if (!(expand instanceof HTMLButtonElement)) throw new Error('Missing row expansion');
          await act(async () => expand.click());
          const edit = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Edição');
          if (!edit) throw new Error('Missing row edit tab');
          await act(async () => edit.click());
          const category = host.querySelector('select[name="categoryId"]');
          const name = host.querySelector('input[name="name"]');
          const form = host.querySelector('form');
          const table = host.querySelector('[data-testid="catalog-table"]');
          if (!(category instanceof HTMLSelectElement)
            || !(name instanceof HTMLInputElement) || !form) {
            throw new Error('Missing category form');
          }
          await act(async () => {
            category.value = unused.id;
            category.dispatchEvent(new window.Event('change', { bubbles: true }));
            FrontEndCoverage.writeField(name, `${product.name} unsaved`);
          });
          expect(category.value).toBe(unused.id);
          failBi = false;
          failUsage = true;
          const retry = [...host.querySelectorAll('button')].find((button) => button.textContent === 'Tentar de novo');
          if (!retry) throw new Error('Missing desk retry');
          await act(async () => retry.click());
          if (outcome === 'confirmation') {
            for (let attempt = 0; attempt < 100 && !usageWaiting; attempt += 1) {
              // eslint-disable-next-line no-await-in-loop
              await act(async () => FrontEndCoverage.pause(10));
            }
            expect(usageWaiting).toBe(true);
            await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
            await waitFor(document.body, '[role="dialog"]');
            await act(async () => releaseUsage());
          }
          await waitFor(host, '[data-testid="catalog-category-error"] button:not(:disabled)');
          expect(category.value).toBe(unused.id);
          expect(host.querySelector('form')).toBe(form);
          expect(host.querySelector('[data-testid="catalog-table"]')).toBe(table);
          expect(name.value).toBe(`${product.name} unsaved`);
          const save = form.querySelector('button[type="submit"]');
          if (!(save instanceof HTMLButtonElement)) throw new Error('Missing row save');
          expect(save.disabled).toBe(true);
          if (outcome === 'confirmation') {
            const confirm = [...document.querySelectorAll('[role="dialog"] button')]
              .find((button) => button.textContent?.trim() === 'Confirmar');
            if (!(confirm instanceof HTMLButtonElement)) throw new Error('Missing write confirmation');
            await act(async () => confirm.click());
          } else {
            await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
          }
          expect(document.querySelector('[role="dialog"]')).toBeNull();
          expect(writes).toBe(0);
          if (outcome === 'ineligible') {
            await client.adminCreateProduct(api.operatorToken, {
              name: 'Other-domain category owner',
              slug: 'other-domain-category-owner',
              type: 'steroid',
              categoryId: unused.id,
              facts: source.facts,
              texts: {},
            });
          }
          failUsage = false;
          const recover = host.querySelector('[data-testid="catalog-category-error"] button');
          if (!(recover instanceof HTMLButtonElement)) throw new Error('Missing category retry');
          await act(async () => recover.click());
          for (let attempt = 0; attempt < 500 && host.querySelector('[data-testid="catalog-category-error"]'); attempt += 1) {
            // eslint-disable-next-line no-await-in-loop
            await act(async () => FrontEndCoverage.pause(20));
          }
          expect(host.querySelector('[data-testid="catalog-category-error"]')).toBeNull();
          expect(category.value).toBe(unused.id);
          expect(save.disabled).toBe(outcome === 'ineligible');
          expect(category.getAttribute('aria-invalid') === 'true').toBe(outcome === 'ineligible');
          if (outcome === 'ineligible') {
            await act(async () => {
              category.value = source.categoryId ?? '';
              category.dispatchEvent(new window.Event('change', { bubbles: true }));
            });
            expect(save.disabled).toBe(false);
          }
          const stored = await client.adminProduct(api.operatorToken, product.id);
          expect(stored.categoryId).toBe(source.categoryId);
          expect(stored.name).toBe(product.name);
          if (newer) {
            const submit = async () => {
              await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
              await waitFor(document.body, '[role="dialog"]');
              const confirm = [...document.querySelectorAll('[role="dialog"] button')]
                .find((button) => button.textContent?.trim() === 'Confirmar');
              if (!(confirm instanceof HTMLButtonElement)) throw new Error('Missing write confirmation');
              await act(async () => confirm.click());
            };
            holdWrite = true;
            await submit();
            for (let attempt = 0; attempt < 100 && !writeWaiting; attempt += 1) {
              // eslint-disable-next-line no-await-in-loop
              await act(async () => FrontEndCoverage.pause(10));
            }
            expect(writeWaiting).toBe(true);
            await act(async () => {
              category.value = newer.id;
              category.dispatchEvent(new window.Event('change', { bubbles: true }));
              FrontEndCoverage.writeField(name, `${product.name} latest`);
            });
            holdWrite = false;
            await act(async () => releaseWrite());
            await waitText(host, new RegExp(`${product.name} unsaved`, 'u'));
            expect(category.value).toBe(newer.id);
            expect(name.value).toBe(`${product.name} latest`);
            const firstSave = await client.adminProduct(api.operatorToken, product.id);
            expect(firstSave.categoryId).toBe(unused.id);
            expect(firstSave.name).toBe(`${product.name} unsaved`);
            await submit();
            await waitText(host, new RegExp(`${product.name} latest`, 'u'));
            const latest = await client.adminProduct(api.operatorToken, product.id);
            expect(latest.categoryId).toBe(newer.id);
            expect(latest.name).toBe(`${product.name} latest`);
            expect(category.value).toBe(newer.id);
            expect(writes).toBe(2);
          }
        });
      } finally {
        releaseUsage();
        releaseWrite();
        globalThis.fetch = original;
      }
    });
  });

  test('009/AC-028.1 opens the missing glycemic fact outside the scrolling table', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.glycemicIndex === null)
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, name);
      const state = [...row.querySelectorAll('button')].find((item) => item.textContent === 'sem dado');
      if (food.glycemicIndex === null) {
        if (!(state instanceof HTMLElement)) throw new Error('Missing the glycemic gap state.');
        await act(async () => state.click());
      } else {
        const calorie = [...row.querySelectorAll('button')].at(-1);
        if (!(calorie instanceof HTMLElement)) throw new Error('Missing the datum state.');
        await act(async () => calorie.click());
      }
      await waitFor(host, '[data-testid^="provenance-panel-"]');
      const panel = host.querySelector('[data-testid^="provenance-panel-"]');
      const table = host.querySelector('table');
      expect(panel).not.toBeNull();
      expect(table?.contains(panel ?? null)).toBe(false);
      if (food.glycemicIndex === null) {
        expect(host.textContent).toContain(`${name} · Índice glicêmico`);
        expect(host.textContent).toContain('sem dado');
        expect(host.textContent).toContain('Falta o índice glicêmico');
        const provenance = await client.adminFoodProvenance(api.operatorToken, food.id);
        if ((provenance.glycemicOptions ?? []).length === 0) {
          expect(host.textContent).toContain('Nenhuma fonte trouxe este dado.');
        }
      }
    });
  });

  test('009/AC-028.2 opens the calorie fact without an estimate', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, name);
      const calories = [...row.querySelectorAll('td')]
        .find((cell) => cell.textContent?.includes('kcal'));
      const state = calories?.querySelector('button');
      if (!(state instanceof HTMLElement)) throw new Error('Missing the calorie state.');
      await act(async () => state.click());
      await waitFor(host, '[data-testid="prov-field-calories"]');
      expect(host.textContent).toContain(`${name} · Calorias`);
      if (food.working.calories !== null && food.working.calories !== undefined) {
        expect(host.textContent).toContain(`${food.working.calories} kcal`);
      }
      expect(host.querySelector('[data-testid^="estimate-value-"]')).toBeNull();
      expect(host.querySelector('[data-testid="prov-field-protein"]')).toBeNull();
    });
  });

  test('009/AC-028.3 opens the BPC-157 route conflict from the list state', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    const provenance = await client.adminProductProvenance(api.operatorToken, product.id);
    const values = provenance.values.filter((value) => value.field === 'primaryRoute');
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, 'BPC-157');
      await waitText(host, /BPC-157/u);
      const row = rowOf(host, product.name);
      const route = [...row.querySelectorAll('td')]
        .find((cell) => cell.textContent?.includes('Subcutânea') || cell.textContent?.includes('Sem via'));
      const state = route?.querySelector('button');
      if (!(state instanceof HTMLElement)) throw new Error('Missing the route state.');
      await act(async () => state.click());
      await waitFor(host, '[data-testid="product-fact-panel"]');
      expect(host.textContent).toContain(`${product.name} · Via principal`);
      expect(host.querySelector('[data-testid="catalog-table"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="catalog-table"]')?.contains(row)).toBe(true);
      if (product.facts.primaryRoute) {
        expect(row.textContent).toContain('Subcutânea');
      }
      values.forEach((value) => {
        expect(host.textContent).toContain(value.value);
        expect(host.textContent).toContain(value.sourceKey);
      });
      if (values.length > 1) {
        expect(host.textContent).toContain('cópia importada');
        expect(host.textContent).toContain('em uso');
        expect(host.textContent).toContain('outra fonte');
      }
      if (!product.facts.primaryRoute) {
        expect(host.textContent).toContain('Falta a via');
      }
    });
  });

  test('009/AC-028.4 opens the full BPC-157 half-life fact', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, 'BPC-157');
      await waitText(host, /BPC-157/u);
      const row = rowOf(host, product.name);
      const half = [...row.querySelectorAll('td')]
        .find((cell) => (
          (product.facts.halfLife !== null
            && cell.textContent?.includes(product.facts.halfLife))
          || cell.textContent?.includes('Sem meia-vida')
        ));
      const state = half?.querySelector('button');
      if (!(state instanceof HTMLElement)) throw new Error('Missing the half-life state.');
      await act(async () => state.click());
      await waitFor(host, '[data-testid="product-fact-panel"]');
      if (product.facts.halfLife) expect(host.textContent).toContain(product.facts.halfLife);
      else expect(host.textContent).toContain('Falta a meia-vida');
    });
  });

  test('009/AC-028.5 lists products on the peptide provenance tab', async () => {
    await visit('/farmacologia/peptideos?aba=proveniencia', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, '[data-testid^="provenance-product-"]');
      expect(host.querySelector('[data-testid="product-fact-panel"]')).toBeNull();
      const rows = host.querySelectorAll('[data-testid^="provenance-product-"]');
      expect(rows.length).toBeGreaterThan(0);
      const first = rows[0];
      if (!(first instanceof HTMLElement)) throw new Error('Missing a provenance product.');
      const name = first.textContent?.trim().split(' ')[0] ?? '';
      const find = host.querySelector('input[aria-label="Buscar produto"]');
      if (!(find instanceof HTMLInputElement)) throw new Error('Missing product search.');
      await act(async () => FrontEndCoverage.writeField(find, name));
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
    });
  });

  test('009/AC-028.6 shows one sheet fact and keeps save off the provenance tab', async () => {
    await visit('/catalogo/00000000-0000-4000-8000-000000000802', createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[data-testid="product-status"]');
      await waitText(host, /Proveniência/u);
      const tab = [...host.querySelectorAll('[role="tab"]')]
        .find((item) => item.textContent?.trim() === 'Proveniência');
      if (!(tab instanceof HTMLElement)) throw new Error('Missing Proveniência.');
      await act(async () => tab.click());
      await waitFor(host, '[data-testid="product-provenance"]');
      await waitFor(host, '[data-testid="product-fact-panel"]');
      expect(host.querySelectorAll('[data-testid="product-fact-panel"]')).toHaveLength(1);
      expect(host.querySelector('[data-testid="product-fact-list"]')).not.toBeNull();
      expect(host.textContent).toContain('Citações');
      expect(host.textContent).toContain('Histórico de publicações');
      expect(host.textContent).not.toContain('Salvar rascunho');
    });
  });
});
