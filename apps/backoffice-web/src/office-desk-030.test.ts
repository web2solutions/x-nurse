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
import { AuditPage } from './pages/audit';
import { CatalogDomainPage } from './pages/catalog-domain';
import { HarmControlAdminPage } from './pages/harm-control';
import { NutritionAdminPage } from './pages/nutrition';
import { TrainingExercisesPage, TrainingProgramsPage } from './pages/training';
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

const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

function rowOf(host: HTMLElement, name: string): HTMLElement {
  const row = [...host.querySelectorAll('tr, li')].find((item) => item.textContent?.includes(name));
  if (!(row instanceof HTMLElement)) throw new Error(`Missing the ${name} row.`);
  return row;
}

async function openRow(host: HTMLElement, name: string) {
  const row = rowOf(host, name);
  const button = row.querySelector('button[aria-label="Abrir linha"]');
  if (!(button instanceof HTMLElement)) throw new Error(`Missing the open control for ${name}.`);
  await act(async () => button.click());
}

describe('009/FR-030 stored record on each desk', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedDesk030();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009/AC-030.1 names every missing Atorvastatin fact', async () => {
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Atorvastatin/u);
      const row = rowOf(host, 'Atorvastatin');
      expect(row.textContent).toContain('Sem ciclo gravado');
      expect(row.textContent).toContain('Sem queixa gravada');
      expect(row.textContent).toContain('Sem sexo gravado');
      expect(row.textContent).toContain('Sem mitigação gravada');
      expect(row.textContent).not.toContain('—');
    });
  });

  test('009/AC-030.2 shows the stored CoQ10 and Serenoa facts', async () => {
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /CoQ10/u);
      expect(rowOf(host, 'CoQ10').textContent).toContain('Durante o ciclo');
      const serenoa = [...host.querySelectorAll('tr')].filter((row) => row.textContent?.includes('Serenoa'));
      expect(serenoa.some((row) => row.textContent?.includes('Próstata'))).toBe(true);
      expect(serenoa.some((row) => (
        row.textContent?.includes('Virilização') && row.textContent.includes('Feminino')
      ))).toBe(true);
    });
  });

  test('009/AC-030.3 shows the stored stack and opens RAD-140', async () => {
    await visit('/controle-de-danos/contextos?aba=stacks', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Aesthetic Lean Bulk SARM Stack/u);
      const row = rowOf(host, 'Aesthetic Lean Bulk SARM Stack');
      expect(row.textContent).toContain('Lean bulk com SARMs.');
      expect(row.textContent).toContain('Moderate');
      expect(row.textContent).toContain('Semanas 1 a 12');
      expect(row.textContent).toContain('Sem marca');
      const open = [...row.querySelectorAll('button')].find((item) => (
        item.textContent?.includes('Aesthetic Lean Bulk SARM Stack')
      ));
      if (!(open instanceof HTMLElement)) throw new Error('Missing the stack open button.');
      await act(async () => open.click());
      await waitText(host, /RAD-140/u);
      expect(host.textContent).toContain('15 mg');
      expect(host.textContent).toContain('AM daily');
    });
  });

  test('009/AC-030.4 shows the published Colesterol care and leaves mitigation empty', async () => {
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Contextos gravados/u);
      const open = [...host.querySelectorAll('button')].find((item) => item.textContent === 'Gravar contexto');
      if (!(open instanceof HTMLElement)) throw new Error('Missing Gravar contexto.');
      await act(async () => open.click());
      await waitFor(host, 'form');
      const collateral = host.querySelectorAll('form select')[1];
      if (!(collateral instanceof HTMLSelectElement)) throw new Error('Missing the collateral choice.');
      await act(async () => {
        collateral.value = 'Colesterol';
        collateral.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
      expect(collateral.value).toBe('Colesterol');
      await waitText(host, /O HDL cai e o LDL sobe/u);
      expect(host.textContent).toContain('Medir HDL e LDL periodicamente.');
      const mitigation = host.querySelector('form textarea');
      if (!(mitigation instanceof HTMLTextAreaElement)) throw new Error('Missing mitigation.');
      expect(mitigation.value).toBe('');
    });
  });

  test('009/AC-030.5 names the Clascoterone half-life and hides the drug list', async () => {
    const products = await client.adminProducts(api.operatorToken, { type: 'supply' });
    const drug = products.find((product) => product.slug === 'clascoterone');
    if (!drug) throw new Error('Missing Clascoterone.');
    await visit('/controle-de-danos/farmacos?aba=proveniencia', createElement(CatalogDomainPage), async (host) => {
      await waitFor(host, `[data-testid="provenance-product-${drug.id}"]`);
      const row = host.querySelector(`[data-testid="provenance-product-${drug.id}"]`);
      expect(row?.textContent).toContain('Meia-vida');
      expect(row?.textContent).toContain('sem dado');
      if (!(row instanceof HTMLElement)) throw new Error('Missing the Clascoterone provenance row.');
      await act(async () => row.click());
      await waitFor(host, '[data-testid="product-fact-panel"]');
      expect(host.textContent).toContain('Clascoterone · Meia-vida');
      expect(host.textContent).toContain('Falta a meia-vida');
      expect(host.textContent).toContain('Nenhuma fonte trouxe este dado');
      expect(host.querySelector('[data-testid="catalog-open-issues"]')).toBeNull();
    });
  });

  test('009/AC-030.6 names Abacate without a bare dash', async () => {
    await visit('/nutricao/alimentos?q=Abacate', createElement(NutritionAdminPage), async (host) => {
      await waitText(host, /Abacate/u);
      const row = rowOf(host, 'Abacate');
      expect(row.textContent).toContain('Sem índice');
      expect(row.textContent).not.toContain('—');
      await openRow(host, 'Abacate');
      await waitText(host, /Nome em português/u);
      expect(host.textContent).toContain('Falta o índice glicêmico');
      expect(host.textContent).toContain('Abacate');
      expect(host.textContent).toContain('Avocado');
      expect(host.textContent).toContain('6.7');
    });
  });

  test('009/AC-030.7 shows the BPC-157 use facts and the acetic gaps', async () => {
    await visit('/farmacologia/peptideos?q=BPC-157', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /BPC-157/u);
      await openRow(host, 'BPC-157');
      await waitText(host, /Gly-Glu-Pro-Pro-Pro-Gly-Lys-Pro-Ala-Asp-Asp-Ala-Gly-Leu-Val/u);
      expect(host.textContent).toContain('unidades');
    });
    await visit('/farmacologia/peptideos?q=Acetic', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Acetic acid water/u);
      const row = rowOf(host, 'Acetic acid water');
      expect(row.textContent).toContain('Sem via');
      expect(row.textContent).toContain('Sem meia-vida');
    });
  });

  test('009/AC-030.8 shows the Agachamento keys and the program day', async () => {
    await visit('/medicina-esportiva/exercicios?q=Agachamento', createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, /Agachamento/u);
      await openRow(host, 'Agachamento');
      await waitText(host, /Chave do músculo/u);
      expect(host.textContent).toContain('legs');
      expect(host.textContent).toContain('barbell');
    });
    await visit('/medicina-esportiva/programas?q=For%C3%A7a', createElement(TrainingProgramsPage), async (host) => {
      await waitText(host, /Força base 5×5/u);
      await openRow(host, 'Força base 5×5');
      await waitText(host, /Dia A/u);
      expect(host.textContent).toContain('Agachamento');
      expect(host.textContent).toContain('5 séries');
    });
  });

  test('009/AC-030.9 names a missing audit justification', async () => {
    await visit('/auditoria', createElement(AuditPage), async (host) => {
      await waitFor(host, 'table');
      const row = host.querySelector('tbody tr');
      if (!(row instanceof HTMLElement)) throw new Error('Missing an audit row.');
      await act(async () => row.click());
      await waitText(host, /Justificativa/u);
      expect(host.textContent).not.toMatch(/Justificativa\s*—/u);
    });
  });

  test('009/AC-030.10 keeps the signed-in desk after the session is already open', async () => {
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Contextos gravados/u);
      expect(host.textContent).not.toContain('Entrar');
    });
  });
});
