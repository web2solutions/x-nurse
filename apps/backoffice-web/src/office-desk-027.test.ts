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
import foodLabel from './food-labels';
import { LanguageProvider } from './language';
import { CatalogDomainPage } from './pages/catalog-domain';
import { cycleLabel } from './pages/catalog-domains';
import { foodDatumLabel, foodDatumState } from './pages/desk-labels';
import { NutritionAdminPage } from './pages/nutrition';
import { OfficeSessionProvider, useOfficeSession } from './session';

const api = new LiveCoverageApi();
const pt = (portuguese: string) => portuguese;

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
  exercise: (host: HTMLElement) => Promise<void>,
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([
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
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
  }
}

async function click(host: HTMLElement, selector: string) {
  const target = host.querySelector(selector);
  if (!(target instanceof HTMLElement)) throw new Error(`Missing control ${selector}`);
  await act(async () => target.click());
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

describe('009/FR-027 datum state stays visible', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedOfficeHistory();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-027.1 shows the food category, the calorie state, and a missing index', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, name);
      expect(row.textContent).toContain(foodLabel(food.category, pt));
      if (food.working.calories !== null && food.working.calories !== undefined) {
        expect(row.textContent).toContain(`${food.working.calories} kcal`);
      }
      const calorieState = foodDatumState(
        'calories',
        food.working.calories,
        food.snapshot.calories,
        food.confirmedFields,
      );
      expect(row.textContent).toContain(foodDatumLabel(calorieState, pt));
      if (food.glycemicIndex === null) {
        expect(row.textContent).toContain('Sem índice');
        expect(row.textContent).toContain('sem dado');
      }
    });
  });

  test('009/AC-027.2 opens provenance from the missing index state', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.glycemicIndex === null)
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      await click(host, 'button[aria-label="Abrir linha"]');
      if (food.glycemicIndex === null) expect(host.textContent).toContain('Falta o índice glicêmico');
      const calorieState = foodDatumState(
        'calories',
        food.working.calories,
        food.snapshot.calories,
        food.confirmedFields,
      );
      expect(host.textContent).toContain(foodDatumLabel(calorieState, pt));
      const wanted = food.glycemicIndex === null ? 'sem dado' : foodDatumLabel(calorieState, pt);
      const stateButton = [...host.querySelectorAll('button')]
        .find((item) => item.textContent === wanted);
      if (!(stateButton instanceof HTMLElement)) throw new Error('Missing the datum state.');
      await act(async () => stateButton.click());
      await waitFor(host, '[data-testid^="provenance-panel-"]');
      if (food.glycemicIndex === null) {
        expect(host.textContent).toContain(`${name} · Índice glicêmico`);
      }
    });
  });

  test('009/AC-027.3 shows the full steroid class, half-life, cycle, and lifecycle', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'steroid' });
    const product = products.find((item) => item.name === 'Oxandrolone')
      ?? products.find((item) => item.name === 'Esteroide de cobertura');
    if (!product) throw new Error('Missing steroid.');
    await visit('/farmacologia/esteroides', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, product.name);
      const named = new RegExp(product.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u');
      await waitText(host, named);
      const row = rowOf(host, product.name);
      if (product.profile.productClass) {
        expect(row.textContent).toContain(product.profile.productClass);
      }
      if (product.facts.halfLife) expect(row.textContent).toContain(product.facts.halfLife);
      const cycle = cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks);
      if (cycle) expect(row.textContent).toContain(cycle);
      expect(row.textContent).toMatch(/Publicado|Rascunho|Arquivado/u);
    });
  });

  test('009/AC-027.4 shows the full BPC-157 half-life on the list', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, 'BPC-157');
      await waitText(host, /BPC-157/u);
      const row = rowOf(host, 'BPC-157');
      if (product.facts.halfLife) expect(row.textContent).toContain(product.facts.halfLife);
      expect(row.textContent).toMatch(/Publicado|Rascunho|Arquivado/u);
    });
  });
});
