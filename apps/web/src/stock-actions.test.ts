import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient } from '@x-nurse/contracts';
import { act, createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const live = new LiveCoverageApi();
const api = new ApiClient('', (input, init) => fetch(input, init));
const id = (name: string) => `[data-testid="${name}"]`;
const dialog = '[role="dialog"]';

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

async function untilGone(host: HTMLElement, selector: string, start = Date.now()): Promise<void> {
  if (!host.querySelector(selector)) return;
  if (Date.now() - start >= 20000) throw new Error(`Still displayed: ${selector}`);
  await act(async () => FrontEndCoverage.pause(50));
  await untilGone(host, selector, start);
}

async function click(host: HTMLElement, selector: string) {
  const target = await waitFor(host, selector);
  expect(target.hasAttribute('disabled')).toBe(false);
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const button = [...host.querySelectorAll('button')].find((node) => (
    node.textContent?.trim() === label
  ));
  if (!button) throw new Error(`No button named ${label}`);
  expect(button.disabled).toBe(false);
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
  FrontEndCoverage.waitUntilText(host, act, pattern, 7000)
);

describe('024/AC-006.2 inventory and dose actions on the member API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await live.start('care');
    live.connectBrowser();
  }, 300_000);

  afterAll(async () => live.stop());

  test('001/FR-019 a stale decision cannot reject or deduct an already rejected dose', async () => {
    const token = live.memberToken;
    const today = await api.today(token);
    const pending = today.doses.find((dose) => dose.name === 'BPC-157');
    if (pending && pending.state !== 'pending') await api.decideDose(token, pending.id, 'undo');
    if (!pending) throw new Error('Missing pending dose.');
    const before = await api.inventory(token);
    await visit('/hoje', async (host) => {
      const reject = `[aria-label="Rejeitar BPC-157 às ${pending.dueTime}"]`;
      await waitFor(host, reject);
      await api.decideDose(token, pending.id, 'reject');
      await click(host, reject);
      await text(host, /Esta dose já foi decidida/u);
      const saved = (await api.today(token)).doses.find((item) => item.id === pending.id);
      expect(saved?.state).toBe('rejected');
      expect(await api.inventory(token)).toEqual(before);
    });
    await api.decideDose(token, pending.id, 'undo');
  });

  test('001/AC-003.2 manual and assumed decisions leave a reversible stock movement', async () => {
    const token = live.memberToken;
    const settings = await api.groupSettings(token);
    const west = { ...settings, timeZone: 'Pacific/Pago_Pago' };
    const east = { ...settings, timeZone: 'Pacific/Kiritimati' };
    try {
      await api.saveGroupSettings(token, west);
      const item = await api.addItem(token, {
        productSlug: 'tb-500', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const first = (await api.today(token)).day;
      await visit('/estoque', async (host) => {
        await text(host, /TB-500/u);
        await press(host, 'Reconstituir');
        const form = control(host, `${dialog} form`);
        await fill(form, 'input[name="volume"]', '2.5');
        await act(async () => {
          form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        });
        expect(host.textContent).toContain('Informe a data da reconstituição.');
        const stored = await api.inventory(token);
        expect(stored.find((one) => one.id === item.id)?.state).toBe('sealed');
        await fill(form, 'input[placeholder="DD/MM/AAAA"]', first);
        await press(form, 'Confirmar reconstituição');
        await text(host, /TB-500 reconstituído/u);
      });
      const protocol = (await api.protocols(token)).find((one) => one.itemId === item.id);
      if (!protocol) throw new Error('Missing stock-linked protocol.');
      await api.editProtocol(token, protocol.id, {
        itemId: item.id, doseMg: 0.5, frequency: 'daily', times: ['19:00'],
      });
      const remaining = async () => (
        (await api.inventory(token)).find((one) => one.id === item.id)?.remainingMg
      );
      const today = await api.today(token);
      const dose = today.doses.find((one) => one.itemId === item.id);
      expect(dose).toMatchObject({ state: 'pending', dueOn: first });
      await api.saveGroupSettings(token, east);
      expect((await api.today(token)).earlier).toHaveLength(0);
      expect(await remaining()).toBe(10);
      await api.saveGroupSettings(token, { ...east, confirmationMode: 'assume' });
      await visit('/hoje', async (host) => {
        await text(host, /Dias anteriores/u);
        const earlier = control(host, '[aria-labelledby="earlier-title"]');
        const date = first.split('-').reverse().slice(0, 2).join('/');
        const undo = `[aria-label="Desfazer TB-500 de ${date} às 19:00"]`;
        const row = control(earlier, undo).closest<HTMLElement>(id('dose-row'));
        if (!row) throw new Error('Missing assumed entry.');
        expect(row.textContent).toContain('Assumida');
        const before = await remaining();
        if (before === undefined) throw new Error('Missing stock balance.');
        expect(before).toBeLessThan(10);
        await press(row, 'Desfazer');
        await text(row, /Pendente/u);
        expect(await remaining()).toBe(before + 0.5);
        const previous = (await api.today(token)).earlier.find((one) => one.id === dose?.id);
        expect(previous?.state).toBe('pending');
      });
    } finally {
      await api.saveGroupSettings(token, settings);
    }
  });

  test('022/FR-007 FR-008 a lost connection leaves previews and saves retryable', async () => {
    const token = live.memberToken;
    const before = await api.savedCycleEstimates(token);
    const send = globalThis.fetch;
    const dropped: string[] = [];
    await visit('/estimativa', async (host) => {
      await text(host, /Base diária/u);
      const input = control(host, '[role="combobox"]');
      await click(host, '[role="combobox"]');
      await press(host, 'BPC-157');
      if (!(input instanceof HTMLInputElement)) throw new Error('Missing catalog choice.');
      expect(input.value).toBe('BPC-157');
      await fill(host, '[role="combobox"]', '');
      expect(input.value).toBe('Escolha um composto');
      await fill(host, 'input[name="dose"]', '1 mg');
      await click(host, 'input[name="frequency"] + [role="combobox"]');
      await click(host, '[role="option"][data-value="diária"]');
      await fill(host, 'input[name="duration"]', '20 dias');
      await fill(host, 'input[name="vial"]', '10 mg');
      // Drop only the two outgoing estimate requests. Every successful response is live.
      const offline = async (request: RequestInfo | URL, init?: RequestInit) => {
        const path = request instanceof Request ? request.url : String(request);
        const url = new URL(path, live.origin);
        if (init?.method === 'POST' && url.pathname.startsWith('/v1/app/cycle-estimate')) {
          dropped.push(url.pathname);
          throw new TypeError('Offline');
        }
        return send(request, init);
      };
      try {
        globalThis.fetch = Object.assign(offline, { preconnect: send.preconnect });
        await fill(host, 'input[name="price"]', '32');
        await text(host, /Não foi possível calcular/u);
        await press(host, 'Estimar');
        await text(host, /Não foi possível calcular/u);
        expect(dropped).toContain('/v1/app/cycle-estimate/preview');
        expect(dropped).toContain('/v1/app/cycle-estimate');
      } finally {
        globalThis.fetch = send;
      }
      expect(await api.savedCycleEstimates(token)).toEqual(before);
      await press(host, 'Estimar');
      await text(host, /2 frascos · 64/u);
      expect(host.textContent).not.toContain('Não foi possível calcular.');
      const saved = await api.savedCycleEstimates(token);
      expect(saved).toHaveLength(before.length + 1);
      expect(saved).toContainEqual(expect.objectContaining({ lowVials: 2, highVials: 2 }));
    });
  });

  test('001/FR-006 validates and corrects formula components before review', async () => {
    const token = live.memberToken;
    const name = 'Fórmula de conferência';
    await visit('/estoque', async (host) => {
      await click(host, id('new-formula'));
      await fill(host, 'input[name="formulaName"]', name);
      const row = await waitFor(host, id('component-row'));
      const [ingredient, quantity, unit] = row.querySelectorAll('input');
      if (!ingredient || !quantity || !unit) throw new Error('Missing component inputs.');
      await act(async () => FrontEndCoverage.writeField(ingredient, 'Magnésio'));
      await act(async () => FrontEndCoverage.writeField(quantity, '0'));
      await act(async () => FrontEndCoverage.writeField(unit, 'mg'));
      await click(host, id('save-formula'));
      await text(host, /Revise os campos/u);
      expect((await api.appProducts(token)).some((product) => product.name === name)).toBe(false);
      await act(async () => FrontEndCoverage.writeField(quantity, '2,5'));
      await click(host, id('save-formula'));
      await untilGone(host, id('save-formula'));
      await text(host, /Fórmula de conferência/u);
      const draft = (await api.appProducts(token)).find((product) => product.name === name);
      expect(draft).toMatchObject({
        compounded: true,
        components: [{ name: 'Magnésio', quantity: 2.5, unit: 'mg' }],
      });
    });
  });

  test('001/FR-027 cancelling the file chooser produces no proposal or stock changes', async () => {
    const token = live.memberToken;
    const before = await api.inventory(token);
    await visit('/estoque', async (host) => {
      await waitFor(host, id('inventory-row'));
      await press(host, 'Adicionar item');
      const image = await waitFor(host, id('label-photo'));
      await act(async () => {
        image.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
      expect(host.querySelector(id('item-proposal'))).toBeNull();
      expect(host.textContent).not.toContain('Lendo o rótulo');
      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(await api.inventory(token)).toEqual(before);
    });
  });

  test('001/FR-019 a recorded batch updates the low-stock alert only after saving', async () => {
    const token = live.memberToken;
    const existing = (await api.protocols(token))
      .filter((row) => row.name === 'TB-500' && row.state !== 'completed');
    await existing.reduce(async (previous, row) => {
      await previous;
      await api.protocolState(token, row.id, 'complete');
    }, Promise.resolve());
    const created = await api.addItem(token, {
      productSlug: 'tb-500', quantityMode: 'mass', totalMg: 10, needsReconstitution: false,
    });
    await api.openItem(token, created.id);
    await visit('/hoje', async (host) => {
      await text(host, /Confirmar lote/u);
      await press(host, 'Confirmar lote');
      await click(host, `${dialog} [role="combobox"]`);
      await click(host, `[role="option"][data-value="${created.id}"]`);
      await fill(host, 'input[name="first"]', '4,5');
      await fill(host, 'input[name="second"]', '3.5');
      await press(host, 'Registrar lote');
      await text(host, /Lote registrado/u);
      await waitFor(host, '[aria-label="TB-500: 20% restante"]');
      const saved = (await api.inventory(token)).find((row) => row.id === created.id);
      expect(saved?.remainingMg).toBe(2);
      expect(host.textContent).toContain('2 mg restantes');
    });
  });

  test('022/FR-005 a protocol preview retains stock and never saves by itself', async () => {
    const token = live.memberToken;
    const board = await api.cycleBoard(token);
    const own = board.protocols.find((row) => row.name === 'BPC-157');
    if (!own) throw new Error('Expected an active product.');
    const stock = await api.inventory(token);
    const saved = await api.savedCycleEstimates(token);
    await visit('/estimativa', async (host) => {
      await text(host, /Base diária/u);
      await press(host, `${own.name}: ${own.doseText}`.trim());
      await text(host, /Valores do seu protocolo/u);
      const dose = control(host, 'input[name="dose"]');
      if (!(dose instanceof HTMLInputElement)) throw new Error('Missing amount input.');
      expect(dose.value).toBe(own.doseText);
      await fill(host, 'input[name="price"]', '32');
      await fill(host, 'input[name="vial"]', '10 mg');
      await fill(host, 'input[name="duration"]', '');
      await text(host, /Falta a duração/u);
      await fill(host, 'input[name="duration"]', '15 dias');
      await text(host, /A leitura não baixa o estoque/u);
      expect(host.textContent).toContain(`O item ligado tem ${own.stockMg} mg`);
    });
    expect(await api.inventory(token)).toEqual(stock);
    expect(await api.savedCycleEstimates(token)).toEqual(saved);
  });

  test('001/FR-019 a single entry changes the balance without scheduling another dose', async () => {
    const token = live.memberToken;
    const before = await api.today(token);
    const stock = await api.inventory(token);
    const selected = stock.find((row) => row.state === 'in_use' && row.productName === 'BPC-157');
    if (!selected) throw new Error('Expected active stock.');
    await visit('/hoje', async (host) => {
      await text(host, /Uso avulso/u);
      await press(host, 'Uso avulso');
      await click(host, `${dialog} [role="combobox"]`);
      await click(host, `[role="option"][data-value="${selected.id}"]`);
      await fill(host, 'input[name="amount"]', '0');
      await press(host, 'Registrar uso avulso');
      expect(await api.inventory(token)).toEqual(stock);
      await fill(host, 'input[name="amount"]', '0,5');
      await press(host, 'Registrar uso avulso');
      await text(host, /Uso avulso registrado/u);
      await untilGone(host, dialog);
    });
    const after = (await api.inventory(token)).find((row) => row.id === selected.id);
    expect(after?.remainingMg).toBe(selected.remainingMg - 0.5);
    expect((await api.today(token)).doses).toEqual(before.doses);
  });

  test('003/FR-008 an archived catalog keeps stock and disables new items', async () => {
    const token = live.memberToken;
    const stock = await api.inventory(token);
    const catalog = (await api.appProducts(token)).filter((one) => one.lifecycle === 'published');
    expect(catalog.length).toBeGreaterThan(0);
    await catalog.reduce(async (prior, product) => {
      await prior;
      await api.adminArchive(live.operatorToken, product.id);
    }, Promise.resolve());
    await visit('/estoque', async (host) => {
      await waitFor(host, id('inventory-row'));
      await press(host, 'Adicionar item');
      const empty = await waitFor(host, id('no-published-products'));
      expect(empty.textContent).toContain('Nenhum produto publicado no catálogo');
      expect(host.querySelector(id('label-photo'))).toBeNull();
      await press(empty, 'Fechar');
      expect(host.querySelector(dialog)).toBeNull();
      expect(await api.inventory(token)).toEqual(stock);
    });
  });
});
