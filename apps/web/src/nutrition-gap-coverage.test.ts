import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

async function visit(path: string, exercise: (host: HTMLElement) => Promise<void>) {
  const { createRoot } = await import('react-dom/client');
  const { App } = await import('./app');
  const host = document.createElement('div');
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => {
      root.render(createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(QueryClientProvider, { client: cache }, createElement(App)),
      ));
    });
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    host.remove();
  }
}

function control(host: HTMLElement, selector: string) {
  const target = host.querySelector(selector);
  if (!(target instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  return target;
}

async function waitFor(host: HTMLElement, selector: string) {
  await FrontEndCoverage.waitUntilSelector(host, act, selector);
  return control(host, selector);
}

const text = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern, 15000)
);

describe('009 coverage of nutrition day and recipe cards', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start('nutrition');
    await api.seedCoverageRecipes();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('009 eats a suggested dish and opens one dish through two occasions', async () => {
    await visit('/nutricao', async (host) => {
      await text(host, /Hoje/u);
      await FrontEndCoverage.waitUntilSettled(host, act);
      const eat = [...host.querySelectorAll('button')].find((node) => (
        node.textContent?.includes('Comi isto') && !node.hasAttribute('disabled')
      ));
      if (!(eat instanceof HTMLElement)) {
        throw new Error(`No suggested dish. Page: ${(host.textContent ?? '').slice(0, 500)}`);
      }
      await act(async () => eat.click());
      await text(host, /em |Não foi possível|registrado/u);
      const day = await waitFor(host, '[data-testid="day-pick"]');
      if (!(day instanceof HTMLInputElement)) throw new Error('Missing the open day.');
      const shown = /^(\d{2})\/(\d{2})\/(\d{4})$/u.exec(day.value);
      if (!shown) throw new Error(`Day field is ${day.value}`);
      const previous = new Date(Date.UTC(Number(shown[3]), Number(shown[2]) - 1, Number(shown[1])));
      previous.setUTCDate(previous.getUTCDate() - 1);
      const mask = [
        String(previous.getUTCDate()).padStart(2, '0'),
        String(previous.getUTCMonth() + 1).padStart(2, '0'),
        String(previous.getUTCFullYear()),
      ].join('/');
      await act(async () => {
        FrontEndCoverage.writeField(day, mask);
      });
      await text(host, /segunda|terça|quarta|quinta|sexta|sábado|domingo/iu);
    });

    await visit('/nutricao/alimentos', async (host) => {
      await text(host, /Alimentos/u);
      const recipes = [...host.querySelectorAll('[role="tab"], button')].find((node) => (
        node.textContent?.trim() === 'Receitas'
      ));
      if (!(recipes instanceof HTMLElement)) throw new Error('Missing the recipe tab.');
      await act(async () => recipes.click());
      const search = await waitFor(host, '[data-testid="recipe-filter-search"]');
      if (!(search instanceof HTMLInputElement)) throw new Error('Missing recipe search.');
      await act(async () => FrontEndCoverage.writeField(search, 'Prato cobertura'));
      await FrontEndCoverage.waitUntilSettled(host, act);
      const morning = host.querySelector('[data-testid="catalog-recipe-00000000-0000-4000-8000-0000000008d1"]');
      const lunch = host.querySelector('[data-testid="catalog-recipe-00000000-0000-4000-8000-0000000008d2"]');
      expect(morning?.closest('ul')?.contains(lunch ?? null)).toBe(true);
    });
  }, 120_000);
});
