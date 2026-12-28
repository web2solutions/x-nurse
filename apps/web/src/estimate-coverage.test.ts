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

async function click(host: HTMLElement, selector: string) {
  const target = await waitFor(host, selector);
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll('button')].find((node) => (
    node.textContent?.trim() === label
  ));
  if (!button) throw new Error(`No button named ${label}`);
  await act(async () => button.click());
}

async function fill(host: HTMLElement, selector: string, value: string) {
  const input = await waitFor(host, selector);
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) {
    throw new Error(`Not an input: ${selector}`);
  }
  await act(async () => FrontEndCoverage.writeField(input, value));
}

const text = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern, 15000)
);

describe('009 coverage of the cycle estimate page', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start('care');
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('009 calculates a catalog estimate and opens a stored stack', async () => {
    await api.seedEstimateCoverage();
    const board = await fetch(`${api.origin}/v1/app/cycle-estimate`, {
      headers: { authorization: `Bearer ${api.memberToken}` },
    });
    const body = await board.json() as {
      compounds?: { slug?: string; levels?: unknown[] }[];
      protocols?: { productId?: string | null; durationText?: string; doseText?: string }[];
    };
    const compound = body.compounds?.find((row) => row.slug === 'bpc-157');
    const protocol = body.protocols?.find((row) => row.productId === '00000000-0000-4000-8000-000000000802');
    if (!compound?.levels?.length || !protocol?.durationText) {
      throw new Error(`Board not ready: ${JSON.stringify({ levels: compound?.levels, protocol, status: board.status })}`);
    }
    await visit('/estimativa', async (host) => {
      await text(host, /Estimativa de ciclo/u);
      await FrontEndCoverage.waitUntilSettled(host, act);
      await click(host, '[role="combobox"]');
      const options = [...document.body.querySelectorAll('[role="option"]')]
        .map((node) => node.textContent?.trim() ?? '');
      if (!options.includes('BPC-157')) {
        throw new Error(`Missing BPC-157. Options: ${options.join(' | ')}. Page: ${(host.textContent ?? '').slice(0, 400)}`);
      }
      await press(host, 'BPC-157');
      await fill(host, 'input[name="dose"]', '500 mcg');
      await click(host, 'input[name="frequency"] + [role="combobox"]');
      await click(host, '[role="option"][data-value="diária"]');
      await fill(host, 'input[name="duration"]', '28 dias');
      await fill(host, 'input[name="vial"]', '10 mg');
      await fill(host, 'input[name="price"]', '50');
      await text(host, /Faixa calculada|Não foi possível calcular/u);
      await press(host, 'Estimar');
      await text(host, /Faixa calculada/u);
      await text(host, /Comparação/u);
      await press(host, 'Stack BPC cobertura');
      await text(host, /A frequência não está na lista/u);
      const reopen = [...host.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === 'Reabrir');
      if (reopen instanceof HTMLElement) await act(async () => reopen.click());
      expect(host.textContent).toContain('Faixa calculada');
    });
  }, 120_000);
});
