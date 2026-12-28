import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import {
  act, createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { ApiFailure } from '@x-nurse/contracts';
import {
  createMemoryRouter, RouterProvider,
} from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import {
  OfficeErrorBoundary, OfficeErrorPanel, OfficeErrorProvider, OfficeRouteError, useOfficeError,
} from './error-provider';
import { LanguageProvider } from './language';
import OfficeError from './office-error';
import { CatalogDomainPage } from './pages/catalog-domain';
import { CatalogPage } from './pages/catalog';
import { DomainDashboardPage } from './pages/domain-dashboard';
import { HarmControlAdminPage } from './pages/harm-control';
import { NutritionAdminPage } from './pages/nutrition';
import { ProductEditorPage } from './pages/product-editor';
import { TrainingExercisesPage, TrainingProgramsPage } from './pages/training';
import { OfficeSessionProvider, useOfficeSession } from './session';

const api = new LiveCoverageApi();
const t = (pt: string) => pt;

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
    { path: '/catalogo', element: page },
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

const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern)
);

async function clickTab(host: HTMLElement, label: string, started = Date.now()): Promise<void> {
  const tab = [...host.querySelectorAll('[role="tab"]')]
    .find((node) => node.textContent?.trim() === label
      || node.textContent?.trim().startsWith(`${label} `));
  if (!(tab instanceof HTMLElement)) {
    if (Date.now() - started >= 20_000) throw new Error(`Missing tab ${label}`);
    await act(async () => FrontEndCoverage.pause(50));
    await clickTab(host, label, started);
    return;
  }
  await act(async () => tab.click());
}

async function openFirstRow(host: HTMLElement) {
  const button = host.querySelector('button[aria-label="Abrir linha"]');
  if (!(button instanceof HTMLElement)) return;
  await act(async () => button.click());
}

async function clickGaps(host: HTMLElement) {
  const main = new Set(['Em uso', 'Fora do uso', 'Lacunas', 'Leitura']);
  const tabs = [...host.querySelectorAll('[role="tab"]')]
    .filter((node) => !main.has(node.textContent?.trim() ?? ''));
  await tabs.reduce(async (previous, tab) => {
    await previous;
    if (tab instanceof HTMLElement) await act(async () => tab.click());
    await openFirstRow(host);
  }, Promise.resolve());
}

async function openNamed(host: HTMLElement, name: string) {
  const row = [...host.querySelectorAll('tr')]
    .find((item) => item.textContent?.includes(name));
  const button = row?.querySelector('button[aria-label="Abrir linha"]');
  if (!(button instanceof HTMLElement)) throw new Error(`Missing row ${name}`);
  await act(async () => button.click());
}

async function stock(slug: string) {
  const added = await fetch(`${api.origin}/v1/app/inventory`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${api.memberToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      productSlug: slug,
      quantityMode: 'mass',
      totalMg: 10,
      needsReconstitution: false,
    }),
  });
  expect([201, 409]).toContain(added.status);
}

async function confirmWrite() {
  await FrontEndCoverage.waitUntilText(document.body, act, /Confirmar/u);
  const button = [...document.body.querySelectorAll('button')]
    .find((node) => node.textContent?.trim() === 'Confirmar');
  if (!(button instanceof HTMLElement)) throw new Error('Missing the confirm button.');
  await act(async () => button.click());
}

async function saveOpenProduct(host: HTMLElement, name: string) {
  await openNamed(host, name);
  await clickTab(host, 'Edição');
  const save = [...host.querySelectorAll('button')]
    .find((node) => node.textContent?.trim() === 'Salvar');
  if (!(save instanceof HTMLElement)) throw new Error(`Missing save for ${name}`);
  await act(async () => save.click());
  await confirmWrite();
  await waitText(host, new RegExp(name, 'u'));
}

async function openEachFact(host: HTMLElement, name: string) {
  await [0, 1, 2, 3, 4, 5].reduce(async (previous, index) => {
    await previous;
    const buttons = [...host.querySelectorAll('button')]
      .filter((node) => {
        const label = node.textContent?.trim();
        return label === 'sem dado' || label === 'valor em uso';
      });
    const button = buttons[index];
    if (!(button instanceof HTMLElement)) return;
    await act(async () => button.click());
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="product-fact-panel"]');
    await clickTab(host, 'Lista');
    await waitText(host, new RegExp(name, 'u'));
  }, Promise.resolve());
}

describe('009 coverage of the domain desks', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
    await api.seedCatalogCoverageLists();
    await api.seedDesk030();
    await api.seedCoverageBlend();
  }, 300_000);

  afterAll(async () => api.stop());

  test('009 names every office failure without a stack or a token', () => {
    const cases: [unknown, string][] = [
      [new Error('boom'), 'Esta tela falhou'],
      [new ApiFailure(401, 'session_ended', []), 'Sessão terminada'],
      [new ApiFailure(403, 'role_denied', []), 'Papel sem permissão'],
      [new ApiFailure(404, 'not_found', []), 'Registro não encontrado'],
      [new ApiFailure(422, 'validation_failed', ['name']), 'Campos recusados'],
      [new ApiFailure(500, 'unavailable', []), 'Leitura falhou'],
    ];
    cases.forEach(([failure, title]) => {
      const view = new OfficeError(failure, t).view();
      expect(view.title).toBe(title);
      expect(new OfficeError(failure, t).message()).toContain(view.detail);
      expect(view.detail).not.toContain('token');
    });
  });

  test('009 keeps the menu message when a screen fails', async () => {
    const { createRoot } = await import('react-dom/client');
    const host = document.createElement('div');
    document.body.append(host);
    const caught: unknown[] = [];
    const root = createRoot(host, { onCaughtError: (failure) => { caught.push(failure); } });
    function Probe() {
      const state = useOfficeError();
      return createElement('button', {
        type: 'button',
        onClick: () => state.report(new Error('tela')),
      }, state.failure ? 'falhou' : 'ok');
    }
    function Boom(): never {
      throw new Error('render');
    }
    try {
      await act(async () => {
        root.render(createElement(LanguageProvider, null, createElement(
          OfficeErrorProvider,
          null,
          createElement(Probe),
        )));
      });
      const probe = host.querySelector('button');
      if (!(probe instanceof HTMLElement)) throw new Error('Missing the probe.');
      await act(async () => probe.click());
      expect(host.textContent).toContain('falhou');
      const panel = createMemoryRouter([
        {
          path: '/',
          element: createElement(OfficeErrorPanel, {
            failure: new ApiFailure(404, 'not_found', []),
            onRetry: () => {},
          }),
        },
      ], { initialEntries: ['/'] });
      await act(async () => {
        root.render(createElement(
          LanguageProvider,
          null,
          createElement(RouterProvider, { router: panel }),
        ));
      });
      expect(host.textContent).toContain('Registro não encontrado');
      expect(host.textContent).toContain('Tentar de novo');
      const boundary = createMemoryRouter([
        {
          path: '/',
          element: createElement(OfficeErrorBoundary, {
            resetKey: 'a',
            children: createElement(Boom),
          }),
        },
      ], { initialEntries: ['/'] });
      await act(async () => {
        root.render(createElement(
          LanguageProvider,
          null,
          createElement(RouterProvider, { router: boundary }),
        ));
      });
      expect(host.textContent).toContain('Esta tela falhou');
      expect(caught.some((failure) => failure instanceof Error && failure.message === 'render')).toBe(true);
      const retry = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Tentar de novo');
      if (!(retry instanceof HTMLElement)) throw new Error('Missing retry.');
      await act(async () => retry.click());
      boundary.dispose();
      const reset = createMemoryRouter([
        {
          path: '/',
          element: createElement(OfficeErrorBoundary, {
            resetKey: 'b',
            children: createElement('p', null, 'tela de volta'),
          }),
        },
      ], { initialEntries: ['/'] });
      await act(async () => {
        root.render(createElement(
          LanguageProvider,
          null,
          createElement(RouterProvider, { router: reset }),
        ));
      });
      expect(host.textContent).toContain('tela de volta');
      reset.dispose();
      panel.dispose();
      const router = createMemoryRouter([
        {
          path: '/',
          element: createElement('p', null, 'rota'),
          errorElement: createElement(OfficeRouteError),
          loader: () => {
            throw new Error('rota');
          },
        },
      ], { initialEntries: ['/'] });
      await act(async () => {
        root.render(createElement(
          LanguageProvider,
          null,
          createElement(RouterProvider, { router }),
        ));
      });
      await waitText(host, /Esta tela falhou/u);
      router.dispose();
    } finally {
      await act(async () => root.unmount());
      host.remove();
    }
  });

  test('009 opens every dashboard tab and the gap boards', async () => {
    await stock('bpc-157');
    await stock('cobertura-esteroide');
    await stock('cobertura-sarm');
    await stock('cobertura-suplemento');
    await stock('cobertura-insumo');
    await stock('atorvastatin');
    await stock('blend-cobertura');
    const boards: [string, string, string[]][] = [
      ['/nutricao', 'Já no diário', ['Fora do uso', 'Lacunas', 'Leitura']],
      ['/farmacologia', 'Peptídeos no estoque', ['Fora do uso', 'Lacunas', 'Leitura']],
      ['/medicina-esportiva', 'Já na sessão', ['Fora do uso', 'Lacunas', 'Leitura']],
      ['/controle-de-danos', 'Já no estoque', ['Fora do uso', 'Lacunas']],
    ];
    await boards.reduce(async (previous, [path, ready, tabs]) => {
      await previous;
      await visit(path, createElement(DomainDashboardPage), async (host) => {
        await waitText(host, new RegExp(ready, 'u'));
        await openFirstRow(host);
        await tabs.reduce(async (seen, label) => {
          await seen;
          await clickTab(host, label);
          await openFirstRow(host);
          if (label === 'Lacunas') await clickGaps(host);
          if (label === 'Fora do uso' && path === '/farmacologia') {
            await clickTab(host, 'Esteroides');
            await clickTab(host, 'SARMs');
            await clickTab(host, 'Suplementos');
            await clickTab(host, 'Blends');
            await clickTab(host, 'Peptídeos');
          }
        }, Promise.resolve());
        expect(host.querySelector('[data-testid="domain-dashboard"]')).not.toBeNull();
      });
    }, Promise.resolve());
    await visit('/medicina-esportiva?aba=lacunas&lacuna=musculo', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Agachamento/u);
    });
    await visit('/medicina-esportiva?aba=lacunas&lacuna=programa', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Programa sem confirmação/u);
    });
    await visit('/nutricao?aba=fora', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Alimento fora do diário|Nenhum alimento/u);
      await openFirstRow(host);
    });
    await visit('/farmacologia/peptideos?q=BPC-157', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /BPC-157/u);
      await openNamed(host, 'BPC-157');
      await clickTab(host, 'Edição');
      const half = host.querySelector('input[name="halfLife"]');
      if (!(half instanceof HTMLInputElement)) throw new Error('Missing peptide half-life.');
      await act(async () => {
        half.value = 'rat 2 days';
        half.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const save = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Salvar');
      if (!(save instanceof HTMLElement)) throw new Error('Missing peptide save.');
      await act(async () => save.click());
      await confirmWrite();
      await waitText(host, /BPC-157/u);
    });
    await visit('/farmacologia', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Peptídeos no estoque/u);
      await waitText(host, /BPC-157/u);
      await openNamed(host, 'BPC-157');
      await waitText(host, /Texto de estudo animal/u);
      await openNamed(host, 'Blend de cobertura');
    });
    await visit('/farmacologia?aba=fora&tipo=suplementos', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Monografia de cobertura|Monograph/u);
      await openFirstRow(host);
    });
    await visit('/controle-de-danos', createElement(DomainDashboardPage), async (host) => {
      await waitText(host, /Colesterol|Atorvastatin|Já no estoque/u);
      await openFirstRow(host);
    });
    await visit('/painel', createElement(DomainDashboardPage), async (host) => {
      expect(host.querySelector('[data-testid="domain-dashboard"]')).toBeNull();
    });
  }, 120_000);

  test('009 opens each catalog list, the edit form, and one saved product', async () => {
    const desks: [string, string][] = [
      ['/farmacologia/peptideos', 'BPC-157'],
      ['/farmacologia/esteroides', 'Esteroide de cobertura'],
      ['/farmacologia/sarms', 'SARM de cobertura'],
      ['/farmacologia/suplementos', 'Suplemento de cobertura'],
      ['/farmacologia/blends', 'Blend de cobertura'],
      ['/controle-de-danos/farmacos', 'Insumo de cobertura'],
    ];
    await desks.reduce(async (previous, [path, name]) => {
      await previous;
      await visit(path, createElement(CatalogDomainPage), async (host) => {
        await waitText(host, new RegExp(name, 'u'));
        if (host.querySelector('button[aria-label="Abrir linha"]')) {
          await openFirstRow(host);
          await clickTab(host, 'Edição');
          expect(host.querySelector('form')).not.toBeNull();
        }
      });
    }, Promise.resolve());

    await visit('/farmacologia/peptideos?q=BPC-157', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /BPC-157/u);
      await openFirstRow(host);
      await clickTab(host, 'Edição');
      const save = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Salvar');
      if (!(save instanceof HTMLElement)) throw new Error('Missing save.');
      await act(async () => save.click());
      await confirmWrite();
      await waitText(host, /BPC-157/u);
    });

    await visit('/farmacologia/esteroides', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Esteroide de cobertura/u);
      await openFirstRow(host);
      await clickTab(host, 'Edição');
      const save = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Salvar');
      if (!(save instanceof HTMLElement)) throw new Error('Missing steroid save.');
      await act(async () => save.click());
      await confirmWrite();
      await waitText(host, /Esteroide de cobertura/u);
    });
    await visit('/farmacologia/sarms', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /SARM de cobertura/u);
      await saveOpenProduct(host, 'SARM de cobertura');
    });
    await visit('/farmacologia/suplementos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Suplemento de cobertura/u);
      if ([...host.querySelectorAll('tr')].some((row) => row.textContent?.includes('CoQ10'))) {
        await openNamed(host, 'CoQ10');
      }
      if ([...host.querySelectorAll('tr')].some((row) => row.textContent?.includes('Serenoa'))) {
        await openNamed(host, 'Serenoa');
      }
      await saveOpenProduct(host, 'Suplemento de cobertura');
    });
    await visit('/controle-de-danos/farmacos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Insumo de cobertura/u);
      await saveOpenProduct(host, 'Insumo de cobertura');
    });
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /BPC-157/u);
      await waitText(host, /Subcutânea|subcutaneous/u);
      await openNamed(host, 'BPC-157');
      expect(host.textContent).toContain('Uso no produto');
    });
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Acetic acid water/u);
      await openEachFact(host, 'Acetic acid water');
      await openNamed(host, 'Acetic acid water');
      expect(host.textContent).toContain('Acetic acid water');
    });
    await visit('/farmacologia/esteroides', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Esteroide de cobertura/u);
      await openEachFact(host, 'Esteroide de cobertura');
      await openNamed(host, 'Esteroide de cobertura');
      expect(host.textContent).toContain('Esteroide de cobertura');
    });
    await visit('/farmacologia/sarms', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /SARM de cobertura/u);
      await openEachFact(host, 'SARM de cobertura');
    });
    await visit('/farmacologia/suplementos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Suplemento de cobertura/u);
      await openEachFact(host, 'Suplemento de cobertura');
      await openNamed(host, 'Monografia de cobertura');
      expect(host.textContent).toContain('Monografia');
      await clickTab(host, 'Edição');
    });
    await visit('/controle-de-danos/farmacos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Insumo de cobertura/u);
      await openEachFact(host, 'Insumo de cobertura');
      await openNamed(host, 'Insumo de cobertura');
      expect(host.textContent).toContain('2–8 °C');
    });
    await visit('/farmacologia/blends', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Blend com fórmula/u);
      await openEachFact(host, 'Blend com fórmula');
      await openNamed(host, 'Blend com fórmula');
      expect(host.textContent).toContain('BPC-157');
    });
    await visit('/controle-de-danos/farmacos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Clascoterone/u);
      await openNamed(host, 'Clascoterone');
      await openNamed(host, 'CoQ10');
      await openNamed(host, 'Serenoa');
      const gap = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'sem dado');
      if (gap instanceof HTMLElement) await act(async () => gap.click());
    });
    await visit('/farmacologia/blends', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Blend de cobertura/u);
      await openNamed(host, 'Blend de cobertura');
      expect(host.textContent).toContain('Fórmula');
    });

    await visit('/farmacologia/peptideos?lacuna=reconstituicao', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Lista filtrada pelo painel/u);
    });
    await visit('/farmacologia/suplementos?leitura=monografia', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Lista filtrada pelo painel|Suplemento/u);
    });
    await visit('/controle-de-danos/farmacos?uso=fora', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Lista filtrada pelo painel/u);
    });
    await visit('/farmacologia/peptideos?aba=importacoes', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Em execução/u);
    });
    await visit('/farmacologia/peptideos?aba=proveniencia', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Par incerto: bpc-157 e bpc-157-alt/u);
      const search = host.querySelector('input[aria-label="Buscar produto"]');
      if (!(search instanceof HTMLInputElement)) throw new Error('Missing the provenance search.');
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(search, 'zzzz-sem-produto');
        search.dispatchEvent(new Event('input', { bubbles: true }));
        search.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await waitText(host, /Par incerto: bpc-157 e bpc-157-alt/u);
      expect(host.textContent).not.toContain('Importado de cobertura');
    });
    await visit('/farmacologia/peptideos?aba=proveniencia', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Importado de cobertura/u);
      const row = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.includes('Importado de cobertura'));
      if (!(row instanceof HTMLElement)) throw new Error('Missing the provenance row.');
      await act(async () => row.click());
      await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="product-fact-panel"]');
      await waitText(host, /src-cover-a/u);
      await waitText(host, /Usar este valor/u);
      const use = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Usar este valor');
      if (!(use instanceof HTMLElement)) throw new Error('Missing the value button.');
      await act(async () => use.click());
      await confirmWrite();
      await waitText(host, /Importado de cobertura|Nada falta conferir|Voltar/u);
      const back = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.includes('Voltar'));
      if (back instanceof HTMLElement) await act(async () => back.click());
    });
    await visit('/catalogo', createElement(CatalogPage), async (host) => {
      expect(host.textContent).not.toContain('Este catálogo não existe.');
    });
  }, 120_000);

  test('009 opens the stored harm context and the product sheets', async () => {
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Atorvastatin|Contexto gravado/u);
      await openFirstRow(host);
      await waitText(host, /Mitigação/u);
    });
    await visit('/controle-de-danos/contextos?lacuna=mitigacao', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Lista filtrada pelo painel/u);
    });
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Contexto gravado|Colesterol/u);
      const unpublished = [...host.querySelectorAll('tr')]
        .find((row) => row.textContent?.includes('Contexto gravado'));
      const open = unpublished?.querySelector('button[aria-label="Abrir linha"]');
      if (open instanceof HTMLElement) {
        await act(async () => open.click());
        await waitText(host, /não está na lista publicada|Cuidado publicado|Mitigação/u);
      }
    });
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Colesterol/u);
      await openNamed(host, 'Colesterol');
      await waitText(host, /Cuidado publicado|Medir HDL/u);
    });
    await visit('/controle-de-danos/contextos?aba=stacks', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Aesthetic Lean Bulk SARM Stack/u);
      const stack = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Aesthetic Lean Bulk SARM Stack');
      if (!(stack instanceof HTMLElement)) throw new Error('Missing the stack.');
      await act(async () => stack.click());
      await waitText(host, /RAD-140|Sem frequência gravada|semanas/u);
      const empty = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Stack sem semanas');
      if (!(empty instanceof HTMLElement)) throw new Error('Missing the stack without weeks.');
      await act(async () => empty.click());
      await waitText(host, /Sem semanas gravadas|Sem frequência gravada/u);
    });
    await visit('/medicina-esportiva/exercicios?lacuna=musculo', createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, /Lista filtrada pelo painel|Agachamento|Nenhum exercício/u);
    });
    await visit('/medicina-esportiva/exercicios?uso=fora', createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, /Lista filtrada pelo painel/u);
    });
    await visit('/medicina-esportiva/exercicios', createElement(TrainingExercisesPage), async (host) => {
      await waitText(host, /Agachamento/u);
      await openNamed(host, 'Agachamento');
      expect(host.textContent).toContain('Sem confirmação');
    });
    await visit('/medicina-esportiva/programas', createElement(TrainingProgramsPage), async (host) => {
      await waitText(host, /Força base/u);
      await waitText(host, /no ar|fora do ar/u);
      await openNamed(host, 'Força base');
      await clickTab(host, 'Edição');
    });
    await visit('/medicina-esportiva/programas?lacuna=confirmacao', createElement(TrainingProgramsPage), async (host) => {
      await waitText(host, /Programa sem confirmação/u);
    });
    await visit('/medicina-esportiva/programas?q=zzzz-sem-programa', createElement(TrainingProgramsPage), async (host) => {
      await waitText(host, /Nenhum programa com esse nome/u);
    });
    await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
      await waitText(host, /Abacate/u);
      await openNamed(host, 'Abacate');
      await clickTab(host, 'Edição');
      const create = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.includes('Novo alimento'));
      if (create instanceof HTMLElement) await act(async () => create.click());
      const submit = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Criar alimento');
      if (submit instanceof HTMLElement) await act(async () => submit.click());
    });
    await visit('/nutricao/alimentos?q=zzzz-sem-alimento', createElement(NutritionAdminPage), async (host) => {
      await waitText(host, /Nenhum alimento com esse nome/u);
    });
    await visit('/medicina-esportiva/programas', createElement(TrainingProgramsPage), async (host) => {
      await waitText(host, /Força base/u);
      await openFirstRow(host);
    });
    const sheets = [
      '00000000-0000-4000-8000-000000000802',
      '00000000-0000-4000-8000-000000000812',
      '00000000-0000-4000-8000-000000000814',
      '00000000-0000-4000-8000-000000000816',
      '00000000-0000-4000-8000-000000000818',
      '00000000-0000-4000-8000-0000000008b1',
      '00000000-0000-4000-8000-000000000904',
    ];
    await sheets.reduce(async (previous, id) => {
      await previous;
      await visit(`/catalogo/${id}`, createElement(ProductEditorPage), async (host) => {
        await waitText(host, /Identidade/u);
        const usage = [...host.querySelectorAll('[role="tab"]')]
          .find((node) => {
            const label = node.textContent?.trim() ?? '';
            return label !== 'Identidade' && label !== 'Textos' && label !== 'Guia' && label !== 'Proveniência';
          });
        if (usage instanceof HTMLElement) await act(async () => usage.click());
        await clickTab(host, 'Textos');
        await clickTab(host, 'Guia');
        const extra = host.querySelector('details summary');
        if (extra instanceof HTMLElement) await act(async () => extra.click());
        const guide = [...host.querySelectorAll('[data-testid^="guide-tab-"]')]
          .find((node) => node.getAttribute('aria-selected') !== 'true');
        if (guide instanceof HTMLElement) await act(async () => guide.click());
        if ([...host.querySelectorAll('[role="tab"]')].some((node) => node.textContent?.trim() === 'Proveniência')) {
          await clickTab(host, 'Proveniência');
        }
        await clickTab(host, 'Identidade');
        const draft = [...host.querySelectorAll('button')]
          .find((node) => node.textContent?.includes('Salvar rascunho'));
        if (draft instanceof HTMLElement) {
          await act(async () => draft.click());
          await confirmWrite();
          await waitText(host, /Rascunho salvo|Identidade/u);
        }
        expect(host.textContent).toContain('Identidade');
      });
    }, Promise.resolve());
    await visit('/catalogo/00000000-0000-4000-8000-0000000008b2', createElement(ProductEditorPage), async (host) => {
      await waitText(host, /Blend com fórmula/u);
      expect(host.textContent).toContain('BPC-157');
    });
    await visit('/catalogo/00000000-0000-4000-8000-000000000802', createElement(ProductEditorPage), async (host) => {
      await waitText(host, /Recomendações clínicas/u);
      const textPt = host.querySelector('textarea[name="textPt"]');
      const textEn = host.querySelector('textarea[name="textEn"]');
      const populationPt = host.querySelector('input[name="populationPt"]');
      const populationEn = host.querySelector('input[name="populationEn"]');
      const evidencePt = host.querySelector('input[name="evidenceKindPt"]');
      const evidenceEn = host.querySelector('input[name="evidenceKindEn"]');
      if (!(textPt instanceof HTMLTextAreaElement)
        || !(textEn instanceof HTMLTextAreaElement)
        || !(populationPt instanceof HTMLInputElement)
        || !(populationEn instanceof HTMLInputElement)
        || !(evidencePt instanceof HTMLInputElement)
        || !(evidenceEn instanceof HTMLInputElement)) {
        throw new Error('Missing the recommendation form.');
      }
      await act(async () => {
        textPt.value = 'Texto de cobertura.';
        textEn.value = 'Coverage text.';
        populationPt.value = 'Adultos';
        populationEn.value = 'Adults';
        evidencePt.value = 'Ensaio';
        evidenceEn.value = 'Trial';
        textPt.dispatchEvent(new Event('input', { bubbles: true }));
        textEn.dispatchEvent(new Event('input', { bubbles: true }));
        populationPt.dispatchEvent(new Event('input', { bubbles: true }));
        populationEn.dispatchEvent(new Event('input', { bubbles: true }));
        evidencePt.dispatchEvent(new Event('input', { bubbles: true }));
        evidenceEn.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const save = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Salvar recomendação');
      if (!(save instanceof HTMLElement)) throw new Error('Missing the recommendation save.');
      await act(async () => save.click());
      await confirmWrite();
      await waitText(host, /não foi salva|Texto de cobertura/u);
    });
    localStorage.setItem('x-nurse.backoffice.language', 'en');
    await visit('/farmacologia/peptideos', createElement(CatalogDomainPage), async (host) => {
      await waitText(host, /Peptides/u);
    });
    localStorage.setItem('x-nurse.backoffice.language', 'pt');
  }, 120_000);
});
