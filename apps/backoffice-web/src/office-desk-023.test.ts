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
import { DomainDashboardPage } from './pages/domain-dashboard';
import { HarmControlAdminPage } from './pages/harm-control';
import { NutritionAdminPage } from './pages/nutrition';
import { ProductEditorPage } from './pages/product-editor';
import { TrainingExercisesPage, TrainingProgramsPage } from './pages/training';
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
  const named = () => {
    const target = [...host.querySelectorAll('button')]
      .find((node) => node.textContent?.trim() === label);
    if (!target) throw new Error(`No button named ${label}`);
    return target;
  };
  await FrontEndCoverage.waitUntilSelector(host, act, 'button');
  const target = named();
  await act(async () => target.click());
}

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

async function openRow(host: HTMLElement, row: string) {
  await waitFor(host, row);
  await click(host, `${row} button[aria-label="Abrir linha"]`);
}

describe('009/FR-023 domain desks on the isolated API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-023.1 shows each contributing provenance value with its source key', async () => {
    const issues = await client.adminProvenanceIssues(api.operatorToken);
    const route = issues.find((issue) => issue.slug === 'bpc-157' && issue.field === 'primaryRoute');
    await visit('/farmacologia/peptideos?aba=proveniencia', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, '[data-testid="catalog-open-issues"]');
      if (route?.productId) {
        const provenance = await client.adminProductProvenance(api.operatorToken, route.productId);
        const values = provenance.values.filter((value) => value.field === 'primaryRoute');
        expect(values.length).toBeGreaterThan(1);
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
      } else {
        await waitText(host, /Importado de cobertura/u);
        const open = [...host.querySelectorAll('button')]
          .find((item) => item.textContent?.includes('Importado de cobertura'));
        if (!(open instanceof HTMLElement)) throw new Error('Missing coverage provenance row.');
        await act(async () => open.click());
        await waitFor(host, '[data-testid="product-fact-panel"]');
        await waitText(host, /src-cover-a/u);
        expect(host.textContent).toContain('src-cover-b');
        expect(host.textContent).toContain('Importado de cobertura');
      }
      expect(host.textContent).toContain('Usar este valor');
    });
  });

  test('009/AC-023.2 keeps the use panel off the provenance tab', async () => {
    await visit(`/catalogo/${peptide}`, createElement(ProductEditorPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Proveniência');
      await waitText(host, /Histórico de publicações/u);
      expect(host.querySelector('[data-testid="catalog-use"]')).toBeNull();
      expect(host.textContent).toMatch(/Publicado\. Nenhuma versão de publicação está gravada\.|Versão/u);
    });
  });

  test('009/AC-023.3 names the peptide example dose on the row edit', async () => {
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      const search = control(host, 'input[type="search"]');
      if (!(search instanceof HTMLInputElement)) throw new Error('Missing catalog search.');
      await act(async () => FrontEndCoverage.writeField(search, 'BPC-157'));
      await waitText(host, /BPC-157/u);
      const row = [...host.querySelectorAll('tr')].find((item) => item.textContent?.includes('BPC-157'));
      const open = row?.querySelector('button[aria-label="Abrir linha"]');
      if (!(open instanceof HTMLElement)) throw new Error('Missing the BPC-157 row.');
      await act(async () => open.click());
      await press(host, 'Edição');
      await waitText(host, /Dose de exemplo/u);
      expect(host.textContent).toContain('Frasco e reconstituição');
      expect(host.querySelector('[data-testid="peptide-prep-fields"]')).not.toBeNull();
      expect(host.querySelector('input[name="reconstitution-0-vial"]')).not.toBeNull();
    });
  });

  test('009/AC-023.4 shows stored fiber and omits estimated nutrients that already have a value', async () => {
    await visit('/nutricao/alimentos?q=Arroz', createElement(NutritionAdminPage), async (host) => {
      await waitText(host, /Arroz branco/u);
      await click(host, 'button[aria-label="Abrir linha"]');
      await waitText(host, /Fibra/u);
      expect(host.textContent).toContain('0.4');
      await press(host, 'Proveniência');
      await waitFor(host, '[data-testid="food-fact-calories"]');
      expect(host.querySelector('[data-testid^="estimate-value-"]')).toBeNull();
      const collagen = host.querySelector('[data-testid="food-fact-collagen"]');
      if (!(collagen instanceof HTMLElement)) throw new Error('Missing collagen fact.');
      await act(async () => collagen.click());
      await waitFor(host, '[data-testid^="estimate-value-"]');
      expect(host.textContent).toContain('Colágeno');
    });
  });

  test('009/AC-023.5 opens the exercise row with the stored muscle and equipment labels', async () => {
    const exercises = await client.adminTrainingExercises(api.operatorToken);
    const named = exercises.find((exercise) => exercise.name === 'Levantamento terra')
      ?? exercises.find((exercise) => exercise.name === 'Supino reto');
    if (!named) throw new Error('Missing training exercise.');
    await visit(`/medicina-esportiva/exercicios?q=${encodeURIComponent(named.name)}`, createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, new RegExp(named.name, 'u'));
      if (named.name === 'Levantamento terra') {
        expect(host.textContent).toContain('Costas');
        expect(host.textContent).toContain('Barra');
      }
      await openRow(host, `[data-testid="admin-exercise-${named.id}"]`);
      expect(host.textContent).toContain('Dados');
      expect(host.textContent).toContain('Edição');
      await press(host, 'Edição');
      await waitFor(host, `[data-testid="muscle-${named.id}"]`);
    });
  });

  test('009/AC-023.6 lists each program day with exercise, sets, and repetitions', async () => {
    const programs = await client.adminTrainingPrograms(api.operatorToken);
    const program = programs.find((item) => item.days.some((day) => day.lines.length > 0));
    if (!program) throw new Error('Missing training program.');
    const line = program.days.flatMap((day) => day.lines)[0];
    if (!line) throw new Error('Missing program line.');
    await visit('/medicina-esportiva/programas', createElement(TrainingProgramsPage), async (host) => {
      await waitText(host, new RegExp(program.title, 'u'));
      await openRow(host, `[data-testid="admin-program-${program.id}"]`);
      expect(host.textContent).toContain(line.exerciseName);
      expect(host.textContent).toContain(`${line.setCount} séries`);
      expect(host.textContent).toContain(
        line.repLow === line.repHigh ? `${line.repLow} repetições` : `${line.repLow}–${line.repHigh} repetições`,
      );
    });
  });

  test('009/AC-023.7 names the context product and chooses it by name', async () => {
    const contexts = await client.adminHarmControl(api.operatorToken);
    const products = await client.adminProducts(api.operatorToken);
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Contextos gravados/u);
      await press(host, 'Gravar contexto');
      await waitText(host, /BPC-157/u);
      const select = control(host, 'form select');
      expect(select.textContent).toContain('BPC-157');
      expect([...select.querySelectorAll('option')].some((option) => option.textContent === 'BPC-157')).toBe(true);
      const stored = contexts[0];
      if (stored) {
        const named = products.find((product) => product.slug === stored.productSlug);
        const name = named?.name ?? stored.productSlug;
        expect(host.textContent).toContain(name);
      }
    });
  });

  test('009/AC-023.8 labels sports dashboard muscle and equipment in Portuguese', async () => {
    const bi = await client.adminBiSports(api.operatorToken);
    const exercises = await client.adminTrainingExercises(api.operatorToken);
    await visit('/medicina-esportiva', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Já na sessão/u);
      const deadlift = bi.exercises.find((row) => row.name === 'Levantamento terra');
      if (deadlift) {
        expect(host.textContent).toContain('Levantamento terra');
        expect(host.textContent).toContain('Costas');
        expect(host.textContent).toContain('Barra');
        return;
      }
      const used = bi.exercises[0];
      if (!used) throw new Error('Missing a session exercise.');
      const stored = exercises.find((exercise) => exercise.name === used.name);
      expect(host.textContent).toContain(used.name);
      if (stored?.primaryMuscle === 'back') expect(host.textContent).toContain('Costas');
      if (stored?.equipment === 'barbell') expect(host.textContent).toContain('Barra');
    });
  });
});
