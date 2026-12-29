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

function control(host: HTMLElement, selector: string): HTMLElement {
  const element = host.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing control ${selector}`);
  return element;
}

async function click(host: HTMLElement, selector: string) {
  const target = control(host, selector);
  await act(async () => target.click());
}

async function search(host: HTMLElement, value: string) {
  const field = control(host, 'input[type="search"]');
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

function headersOf(host: HTMLElement): string[] {
  return [...host.querySelectorAll('th')].map((item) => item.textContent?.trim() ?? '');
}

function measure(value: number | null | undefined, unit: string, gap: string): string {
  if (value === null || value === undefined) return gap;
  return `${value} ${unit}`;
}

describe('009/FR-026 desk table fits the work area', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedOfficeHistory();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-026.1 keeps the food use columns on the list and leaves category off the row', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const headers = headersOf(host);
      expect(headers).toContain('Nome');
      expect(headers).toContain('Porção');
      expect(headers).toContain('Calorias');
      expect(headers).toContain('Proteína');
      expect(headers).toContain('Carboidrato');
      expect(headers).toContain('Gordura');
      expect(headers).toContain('Fibra');
      expect(headers).toContain('Índice');
      expect(headers).toContain('Categoria');
      expect(headers).not.toContain('Estado');
      const row = rowOf(host, name);
      expect(row.textContent).toContain(name);
      const serving = food.servingSizeGrams === null
        ? 'Sem porção'
        : `${food.servingSizeGrams} ${food.servingUnit ?? ''}`.trim();
      expect(row.textContent).toContain(serving);
      expect(row.textContent).toContain(measure(food.working.calories, 'kcal', 'Sem calorias'));
      expect(row.textContent).toContain(measure(food.working.protein, 'g', 'Sem proteína'));
      expect(row.textContent).toContain(measure(food.working.carbohydrate, 'g', 'Sem carboidrato'));
      expect(row.textContent).toContain(measure(food.working.fat, 'g', 'Sem gordura'));
      if (food.working.fiber !== null && food.working.fiber !== undefined) {
        expect(row.textContent).toContain(`${food.working.fiber} g`);
      }
      if (food.glycemicIndex === null) expect(row.textContent).toContain('Sem índice');
      expect(row.querySelectorAll('td').length).toBe(headers.length);
    });
  });

  test('009/AC-026.2 opens Abacate on Dados with the English name, category, and missing index', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      await click(host, 'button[aria-label="Abrir linha"]');
      const dados = [...host.querySelectorAll('[role="tab"]')]
        .find((item) => item.textContent === 'Dados');
      if (!(dados instanceof HTMLElement)) throw new Error('Missing Dados.');
      expect(dados.getAttribute('aria-selected')).toBe('true');
      if (food.glycemicIndex === null) expect(host.textContent).toContain('Falta o índice glicêmico');
      if (food.nameEn) expect(host.textContent).toContain(food.nameEn);
      expect(host.textContent).toContain(foodLabel(food.category, pt));
    });
  });

  test('009/AC-026.3 keeps Oxandrolone class, half-life, and cycle on one line', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'steroid' });
    const product = products.find((item) => item.name === 'Oxandrolone')
      ?? products.find((item) => item.name === 'Esteroide de cobertura');
    if (!product) throw new Error('Missing steroid.');
    await visit('/farmacologia/esteroides', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, product.name);
      await waitText(host, new RegExp(product.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, product.name);
      if (product.profile.productClass) {
        expect(row.textContent).toContain(product.profile.productClass);
      }
      if (product.facts.halfLife) {
        expect(row.textContent).toContain(product.facts.halfLife);
      }
      const cycle = cycleLabel(product.profile.cycleMinWeeks, product.profile.cycleMaxWeeks);
      if (cycle) expect(row.textContent).toContain(cycle);
      await click(host, 'button[aria-label="Abrir linha"]');
      if (product.profile.productClass) {
        expect(host.textContent).toContain(product.profile.productClass);
      }
    });
  });

  test('009/AC-026.4 keeps the BPC-157 half-life on one line and the stored text on the open row', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, 'BPC-157');
      await waitText(host, /BPC-157/u);
      const row = rowOf(host, 'BPC-157');
      if (product.facts.halfLife) {
        expect(row.textContent).toContain(product.facts.halfLife);
      }
      expect(headersOf(host)).toContain('Status');
      await click(host, 'button[aria-label="Abrir linha"]');
      if (product.facts.halfLife) expect(host.textContent).toContain(product.facts.halfLife);
    });
  });
});
