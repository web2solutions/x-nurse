import {
  afterAll,
  beforeAll,
  describe,
  expect,
  test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const customerRoutes = [
  '/entrar', '/hoje', '/feed', '/noticias', '/alertas', '/agenda', '/estoque',
  '/configuracoes', '/feedback', '/indicar', '/grupo', '/perfil', '/protocolos',
  '/proposta', '/progresso', '/exames', '/pedidos', '/compartilhar', '/treinos',
  '/treinos/novo-plano', '/treinos/plano', '/treinos/planos', '/treinos/exercicios',
  '/treinos/evolucao', '/treinos/historico', '/treinos/social', '/treinos/ajustes',
  '/treinos/ranking', '/aparencia', '/blogs', '/estimativa', '/comparar',
  '/atendimento', '/nutricao', '/nutricao/plano', '/nutricao/alimentos',
  '/nutricao/dietas', '/nutricao/evolucao', '/nutricao/avaliacao', '/nutricao/acessos',
  '/profissional/entrar', '/profissional', '/profissional/cadastro',
  '/profissional/esqueci-a-senha', '/profissional/senha', '/profissional/convite',
  '/criar-conta', '/confirmar', '/esqueci-a-senha', '/recuperar-senha',
  '/p/protocolo/token', '/p/agenda/token', '/confirmar-email', '/confirmar-exclusao',
  '/convite/missing', '/treinos/programas/00000000-0000-4000-8000-000000000809',
];

const api = new LiveCoverageApi();

async function each<T>(items: T[], visit: (item: T) => Promise<void>): Promise<void> {
  const [head, ...tail] = items;
  if (head === undefined) return;
  await visit(head);
  await each(tail, visit);
}

describe('024/FR-006 customer pages against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start('nutrition');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  const visit = async (routes: string[]): Promise<void> => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { App } = await import('./app');
    await each(routes, async (path) => {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      try {
        await act(async () => {
          root.render(createElement(
            MemoryRouter,
            { initialEntries: [path] },
            createElement(
              QueryClientProvider,
              { client },
              createElement(App),
            ),
          ));
        });
        await act(async () => {
          await FrontEndCoverage.pause(120);
        });
        await FrontEndCoverage.waitUntilSettled(host, act);
        expect(host.querySelector('[data-testid="not-found"]'), path).toBeNull();
        expect(host.textContent, path).not.toContain('Atualizamos nossos termos');
        if (path.startsWith('/p/')) {
          expect(host.querySelector('[data-testid$="-missing"]'), path).not.toBeNull();
        } else {
          const heading = 'h1, h2, [role="heading"]';
          await FrontEndCoverage.waitUntilSelector(host, act, heading, 5000);
          expect(host.querySelector(heading)?.textContent?.trim(), path).toMatch(/\S/u);
        }
        await FrontEndCoverage.interact(host, act, path.includes('atendimento') ? 8 : 24);
      } finally {
        await act(async () => {
          root.unmount();
        });
        client.clear();
        host.remove();
      }
    });
  };

  customerRoutes.forEach((path) => {
    test(`024/AC-006.2 renders and exercises the customer route ${path}`, async () => {
      await visit([path]);
    }, 120_000);
  });

  test('024/AC-006.2 renders and exercises the seeded customer records', async () => {
    await visit([
      `/treinos/sessao/${api.sessionId}`,
      '/treinos/exercicios/supino-reto',
      `/treinos/planos/${api.routineId}`,
      `/treinos/rotinas/${api.routineId}`,
      `/atendimento/${api.attendanceId}`,
      '/nutricao/dietas/cetogenica',
      '/nutricao/dietas/jejum-intermitente',
      '/nutricao/dietas/atkins',
      `/nutricao/receitas/${api.recipeId}`,
      '/nutricao/avaliacao?parte=medidas',
      '/nutricao/avaliacao?parte=ficha',
      '/hoje',
      '/estimativa',
      '/protocolos',
    ]);
    expect(api.sessionId).not.toBe('');
    expect(api.recipeId).not.toBe('');
  }, 600_000);

  test('024/AC-006.2 renders customer routes when the API refuses the read', async () => {
    api.connectBrowser('refuse-reads');
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { App } = await import('./app');
    await each(['/hoje', '/exames', '/nutricao', '/treinos', '/estoque'], async (path) => {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      await act(async () => {
        root.render(createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(
            QueryClientProvider,
            { client },
            createElement(App),
          ),
        ));
      });
      await act(async () => {
        await FrontEndCoverage.pause(250);
      });
      await FrontEndCoverage.waitUntilSettled(host, act);
      await FrontEndCoverage.waitUntilSelector(host, act, '[role="alert"]');
      expect(host.querySelector('[role="alert"]')?.textContent, path).toMatch(/\S/u);
      expect(host.textContent, path).not.toContain('Atualizamos nossos termos');
      await FrontEndCoverage.interact(host, act, 16);
      await act(async () => {
        root.unmount();
      });
      client.clear();
      host.remove();
    });
    api.connectBrowser();
  }, 360_000);
});
