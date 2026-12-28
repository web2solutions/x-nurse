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
import { reconstitutionLabel } from './pages/catalog-domains';
import { frequencyLabel, routeLabel } from './pages/desk-labels';
import { HarmControlAdminPage } from './pages/harm-control';
import { NutritionAdminPage } from './pages/nutrition';
import { TrainingExercisesPage } from './pages/training';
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

function measure(value: number | null | undefined, unit: string, gap: string): string {
  if (value === null || value === undefined) return gap;
  return `${value} ${unit}`;
}

describe('009/FR-025 list cell of each desk', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedOfficeHistory();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-025.1 shows the food use facts with units and keeps provenance on the open row', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const food = foods.find((item) => item.namePt === 'Abacate')
      ?? foods.find((item) => item.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing food.');
    const name = food.namePt || food.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, name);
      expect(row.textContent).toContain(measure(food.working.calories, 'kcal', 'Sem calorias'));
      expect(row.textContent).toContain(measure(food.working.protein, 'g', 'Sem proteína'));
      expect(row.textContent).toContain(measure(food.working.carbohydrate, 'g', 'Sem carboidrato'));
      expect(row.textContent).toContain(measure(food.working.fat, 'g', 'Sem gordura'));
      if (food.working.fiber !== null && food.working.fiber !== undefined) {
        expect(row.textContent).toContain(`${food.working.fiber} g`);
      }
      if (food.glycemicIndex === null) expect(row.textContent).toContain('Sem índice');
      if (food.nameEn) expect(row.textContent).not.toContain(food.nameEn);
      expect(row.textContent).not.toContain('ativo');
      expect(row.textContent).not.toContain('Proveniência');
      expect(row.textContent).not.toContain('Aposentar');
      expect(host.querySelector(`[data-testid="provenance-${food.id}"]`)).toBeNull();
      expect(host.querySelector(`[data-testid="retire-food-${food.id}"]`)).toBeNull();
      await click(host, 'button[aria-label="Abrir linha"]');
      if (food.glycemicIndex === null) expect(host.textContent).toContain('Falta o índice glicêmico');
      expect(host.querySelector(`[data-testid="provenance-${food.id}"]`)).not.toBeNull();
      expect(host.querySelector(`[data-testid="retire-food-${food.id}"]`)).not.toBeNull();
    });
    if (food.nameEn) {
      await visit(`/nutricao/alimentos?q=${encodeURIComponent(food.nameEn)}`, createElement(NutritionAdminPage), async (host) => {
        await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      });
    }
  });

  test('009/AC-025.2 shows the peptide use facts and the stored lifecycle', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'peptide' });
    const product = products.find((item) => item.name === 'BPC-157');
    if (!product) throw new Error('Missing BPC-157.');
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, 'BPC-157');
      await waitText(host, /BPC-157/u);
      const row = rowOf(host, 'BPC-157');
      if (product.facts.vialSize) expect(row.textContent).toContain(product.facts.vialSize);
      else expect(row.textContent).toContain('Sem frasco');
      if (product.facts.primaryRoute) {
        expect(row.textContent).toContain(routeLabel(product.facts.primaryRoute, pt));
      } else {
        expect(row.textContent).toContain('Sem via');
      }
      if (product.facts.halfLife) expect(row.textContent).toContain(product.facts.halfLife);
      else expect(row.textContent).toContain('Sem meia-vida');
      expect(row.textContent).toContain(reconstitutionLabel(product, pt));
      expect(row.textContent).toContain('Publicado');
    });
  });

  test('009/AC-025.3 reads a stored frequency in Portuguese and keeps the stored key on the open row', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'steroid' });
    const product = products.find((item) => item.name === 'Oxandrolone')
      ?? products.find((item) => item.profile.doseFrequency === 'twice-daily')
      ?? products.find((item) => item.name === 'Esteroide de cobertura');
    if (!product) throw new Error('Missing steroid.');
    await visit('/farmacologia/esteroides', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await search(host, product.name);
      await waitText(host, new RegExp(product.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, product.name);
      const stored = product.profile.doseFrequency;
      if (stored) {
        expect(row.textContent).toContain(frequencyLabel(stored, pt));
        if (frequencyLabel(stored, pt) !== stored) expect(row.textContent).not.toContain(stored);
      }
      if (product.facts.primaryRoute === 'IM' || product.facts.primaryRoute === 'im') {
        expect(row.textContent).toContain('Intramuscular');
      }
      expect(row.textContent).toContain('Publicado');
      await click(host, 'button[aria-label="Abrir linha"]');
      if (stored) expect(host.textContent).toContain(stored);
      if (product.facts.primaryRoute) {
        expect(host.textContent).toContain(product.facts.primaryRoute);
      }
    });
  });

  test('009/AC-025.4 shows Portuguese muscle and equipment and hides the normalized key', async () => {
    const exercises = await client.adminTrainingExercises(api.operatorToken);
    const exercise = exercises.find((item) => item.name === 'Levantamento terra')
      ?? exercises.find((item) => item.name === 'Flexão fechada')
      ?? exercises.find((item) => item.name === 'Supino reto');
    if (!exercise) throw new Error('Missing exercise.');
    await visit(`/medicina-esportiva/exercicios?q=${encodeURIComponent(exercise.name)}`, createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, new RegExp(exercise.name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      const row = rowOf(host, exercise.name);
      if (exercise.name === 'Levantamento terra') {
        expect(row.textContent).toContain('Costas');
        expect(row.textContent).toContain('Barra');
      }
      if (exercise.conflictingMuscle) expect(row.textContent).toContain('Conflito');
      else if (!exercise.muscleConfirmed) expect(row.textContent).toContain('Sem confirmação');
      expect(row.textContent).not.toContain(exercise.normalizedName);
      expect(row.textContent).not.toContain('ativo');
    });
  });

  test('009/AC-025.5 names a context with no stored mitigation', async () => {
    const contexts = await client.adminHarmControl(api.operatorToken);
    const existing = contexts.find((item) => item.productSlug === 'atorvastatin' && !item.mitigation)
      ?? contexts.find((item) => !item.mitigation);
    if (!existing) {
      await client.adminAddHarmControl(api.operatorToken, {
        productSlug: 'bpc-157',
        collateral: 'Contexto sem mitigação',
        cycle: null,
        complaint: null,
        sex: null,
        mitigation: null,
      });
    }
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitFor(host, '[data-testid="harm-context-table"]');
      await waitText(host, /Sem mitigação gravada/u);
    });
  });
});
