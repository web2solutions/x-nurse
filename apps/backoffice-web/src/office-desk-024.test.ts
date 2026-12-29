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
import { HarmControlAdminPage } from './pages/harm-control';
import { NutritionAdminPage } from './pages/nutrition';
import { TrainingExercisesPage } from './pages/training';
import { OfficeSessionProvider, useOfficeSession } from './session';

const api = new LiveCoverageApi();
const peptide = '00000000-0000-4000-8000-000000000802';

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

async function press(host: HTMLElement, label: string) {
  await FrontEndCoverage.waitUntilSelector(host, act, 'button');
  const target = [...host.querySelectorAll('button')]
    .find((node) => node.textContent?.trim() === label);
  if (!target) throw new Error(`No button named ${label}`);
  await act(async () => target.click());
}

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

function folded(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLocaleLowerCase('pt-BR');
}

describe('009/FR-024 desk shell, rich grid, and plain Portuguese', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-024.1 reads a stored subcutaneous route as Subcutânea and keeps the stored route on the open row', async () => {
    const product = await client.adminProduct(api.operatorToken, peptide);
    await visit('/farmacologia/peptideos?q=BPC-157', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /BPC-157/u);
      const row = [...host.querySelectorAll('tr')].find((item) => item.textContent?.includes('BPC-157'));
      if (!row) throw new Error('Missing the BPC-157 row.');
      const stored = product.facts.primaryRoute ?? '';
      if (['subq', 'subcutaneous', 'subcutanea'].includes(folded(stored))) {
        expect(row.textContent).toContain('Subcutânea');
        expect(row.textContent).not.toContain(stored);
      } else if (stored.trim() === '') {
        expect(row.textContent).toContain('Sem via');
      }
      await click(host, 'button[aria-label="Abrir linha"]');
      if (stored.trim() !== '') expect(host.textContent).toContain(stored);
    });
  });

  test('009/AC-024.2 names a missing glycemic index and keeps a stored zero-like fat', async () => {
    const foods = await client.adminNutritionFoods(api.operatorToken);
    const rice = foods.find((food) => food.namePt === 'Arroz branco' || food.nameEn === 'White rice');
    const missing = foods.find((food) => food.glycemicIndex === null);
    await visit('/nutricao/alimentos?q=Arroz', createElement(NutritionAdminPage), async (host) => {
      await waitText(host, /Arroz/u);
      if (rice?.working.fat !== null && rice?.working.fat !== undefined) {
        expect(host.textContent).toContain(String(rice.working.fat));
      }
      const riceRow = [...host.querySelectorAll('tr')]
        .find((item) => item.textContent?.includes('Arroz'));
      expect(riceRow?.textContent ?? '').not.toContain('Lacuna');
    });
    if (!missing) return;
    const name = missing.namePt || missing.nameEn || '';
    await visit(`/nutricao/alimentos?q=${encodeURIComponent(name)}`, createElement(NutritionAdminPage), async (host) => {
      await waitText(host, new RegExp(name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'u'));
      expect(host.textContent).toContain('Sem índice');
      await click(host, 'button[aria-label="Abrir linha"]');
      expect(host.textContent).toContain('Falta o índice glicêmico');
    });
  });

  test('009/AC-024.3 names the stored conflict, the imported copy, the source key, and the value in use', async () => {
    const issues = await client.adminProvenanceIssues(api.operatorToken);
    const route = issues.find((issue) => issue.slug === 'bpc-157' && issue.field === 'primaryRoute');
    await visit('/farmacologia/peptideos?aba=proveniencia', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, '[data-testid="catalog-open-issues"]');
      if (route?.productId) {
        const provenance = await client.adminProductProvenance(api.operatorToken, route.productId);
        const values = provenance.values.filter((value) => value.field === 'primaryRoute');
        await waitText(host, /BPC-157/u);
        const open = host.querySelector(`[data-testid="provenance-product-${route.productId}"]`);
        if (!(open instanceof HTMLElement)) throw new Error('Missing BPC-157 provenance row.');
        await act(async () => open.click());
        const routeFact = host.querySelector('[data-testid="provenance-fact-primaryRoute"]');
        if (routeFact instanceof HTMLElement) await act(async () => routeFact.click());
        await waitFor(host, '[data-testid="product-fact-panel"]');
        values.forEach((value) => {
          expect(host.textContent).toContain(value.value);
          expect(host.textContent).toContain(value.sourceKey);
        });
        expect(host.textContent).toContain('cópia importada');
        expect(host.textContent).toContain('em uso');
        expect(host.querySelector('[data-testid="desk-counts"]')).not.toBeNull();
        expect(host.textContent).not.toMatch(/Falta (description|summary)\./u);
        return;
      }
      await waitText(host, /Importado de cobertura/u);
      const open = [...host.querySelectorAll('button')]
        .find((item) => item.textContent?.includes('Importado de cobertura'));
      if (!(open instanceof HTMLElement)) throw new Error('Missing coverage provenance row.');
      await act(async () => open.click());
      await waitFor(host, '[data-testid="product-fact-panel"]');
      await waitText(host, /src-cover-a/u);
      expect(host.textContent).toContain('src-cover-b');
      expect(host.textContent).toContain('cópia importada');
      expect(host.textContent).toContain('em uso');
      expect(host.textContent).toContain('outra fonte');
      expect(host.querySelector('[data-testid="desk-counts"]')).not.toBeNull();
      expect(host.textContent).not.toMatch(/Falta (description|summary)\./u);
    });
  });

  test('009/AC-024.4 opens the exercise library and keeps the launch switch on Lançamento', async () => {
    await visit('/medicina-esportiva/exercicios', createElement(TrainingExercisesPage), async (host) => {
      await waitFor(host, '[data-testid="exercise-table"]');
      expect(host.querySelector('[data-testid="launch-panel"]')).toBeNull();
      await press(host, 'Lançamento');
      await waitFor(host, '[data-testid="launch-panel"]');
      expect(host.querySelector('[data-testid="exercise-table"]')).toBeNull();
    });
  });

  test('009/AC-024.5 shows the context table before the form', async () => {
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitFor(host, '[data-testid="harm-context-table"]');
      expect(host.querySelector('form')).toBeNull();
      const table = control(host, '[data-testid="harm-context-table"]');
      await press(host, 'Gravar contexto');
      await waitFor(host, 'form');
      const form = control(host, 'form');
      const order = [...host.querySelectorAll('[data-testid="harm-context-table"], form')];
      expect(order[0]).toBe(table);
      expect(order[1]).toBe(form);
    });
  });
});
