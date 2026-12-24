import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient } from '@x-nurse/contracts';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const server = new LiveCoverageApi();
let client: ApiClient;

async function mount(path: string) {
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { App } = await import('./app');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  await act(async () => {
    root.render(createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(QueryClientProvider, { client: cache }, createElement(App)),
    ));
  });
  const find = async (selector: string) => {
    await FrontEndCoverage.waitUntilSelector(host, act, selector);
    const node = host.querySelector(selector);
    if (!(node instanceof HTMLElement)) throw new Error(`Missing element ${selector}`);
    return node;
  };
  const input = async (selector: string) => {
    const node = await find(selector);
    if (!(node instanceof HTMLInputElement)) throw new Error(`Missing input ${selector}`);
    return node;
  };
  const click = async (selector: string) => {
    const target = await find(selector);
    await act(async () => { target.click(); });
  };
  return {
    host,
    act,
    input,
    click,
    find,
    text: (pattern: RegExp) => FrontEndCoverage.waitUntilText(host, act, pattern),
    button: async (label: string, scope: ParentNode = host) => {
      const target = [...scope.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === label);
      if (!target || target.disabled) throw new Error(`Unavailable button ${label}`);
      await act(async () => { target.click(); });
    },
    choose: async (name: string, value: string) => {
      await click(`input[name="${name}"] + [role="combobox"]`);
      await click(`[role="option"][data-value="${value}"]`);
      expect((await input(`input[name="${name}"]`)).value).toBe(value);
    },
    fill: async (selector: string, value: string) => {
      const field = await find(selector);
      if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) {
        throw new Error(`Expected a text field for ${selector}`);
      }
      await act(async () => { FrontEndCoverage.writeField(field, value); });
    },
    close: async () => {
      await act(async () => { root.unmount(); });
      cache.clear();
      host.remove();
    },
  };
}

// An uncompressed text stream lets the application's PDF reader extract both fields.
const stream = 'BT (Colesterol total: 185 mg/dL) Tj ET\nBT (Coleta 2026-12-10) Tj ET\n';
const report = `%PDF-1.4\n1 0 obj << /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`;

async function attach(page: Awaited<ReturnType<typeof mount>>, selector: string) {
  const field = await page.input(selector);
  const files = new window.DataTransfer();
  files.items.add(new File([report], 'exame.pdf', { type: 'application/pdf' }));
  await page.act(async () => {
    field.files = files.files;
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function upload(page: Awaited<ReturnType<typeof mount>>) {
  await attach(page, 'input[type="file"]:not([name])');
  await page.text(/Proposta guardada por 5 dias/u);
  return page.find('[data-testid="proposal-row"]');
}

describe('024/T-007 024/FR-006 customer forms against the live API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await server.start();
    client = new ApiClient(server.origin, fetch);
    server.connectBrowser();
  }, 300_000);

  afterAll(async () => { await server.stop(); });

  test('001/AC-040.2 a reading stays private until confirmed and deletion revokes its download', async () => {
    const token = server.memberToken;
    const initial = await client.exams(token);
    const page = await mount('/exames');
    try {
      await page.find('[data-testid="exam-row"]');
      const discarded = await upload(page);
      expect(discarded.textContent).toContain('Colesterol total 185 mg/dL');
      await page.button('Descartar', discarded);
      await page.text(/Proposta descartada/u);
      expect((await page.act(() => client.examProposals(token))).proposals).toHaveLength(0);
      const proposal = await upload(page);
      const pending = await page.act(() => client.exams(token));
      expect(pending.results).toHaveLength(initial.results.length);
      await page.button('Confirmar', proposal);
      const dialog = await page.find('[role="dialog"]');
      const date = '[role="dialog"] input[placeholder="DD/MM/AAAA"]';
      expect((await page.input(date)).value).toBe('10/12/2026');
      await page.fill(date, '11/12/2026');
      await page.button('Salvar exame', dialog);
      await page.text(/Exame salvo/u);
      await page.text(/11\/12\/2026/u);
      const row = [...page.host.querySelectorAll('[data-testid="exam-row"]')]
        .find((node) => node.textContent?.includes('Proposta'));
      if (!row) throw new Error('Missing confirmed reading.');
      expect(row.textContent).toContain('Colesterol total 185 mg/dL');
      expect(page.host.querySelector('[data-testid="proposal-row"]')).toBeNull();
      await page.button('Abrir', row);
      const download = await page.find('[data-testid="exam-file"]');
      const href = download.getAttribute('href');
      if (!href) throw new Error('The stored report has no download grant.');
      const url = new URL(href, server.origin);
      expect(url.searchParams.has('grant')).toBe(true);
      const response = await page.act(() => fetch(url));
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(report);
      await page.button('Editar valores');
      const value = await page.find('[role="dialog"] [data-testid="analyte-row"]');
      const field = value.querySelectorAll('input')[1];
      if (!field) throw new Error('Missing analyte value.');
      await page.act(async () => { FrontEndCoverage.writeField(field, '186'); });
      await page.button('Salvar valores');
      await page.text(/Valores atualizados/u);
      expect((await page.find('[role="dialog"] table')).textContent).toContain('186');
      await page.button('Excluir exame');
      await page.text(/Exame removido/u);
      expect((await page.act(() => fetch(url))).status).toBe(404);
      const after = await page.act(() => client.exams(token));
      expect(after.results.map((exam) => exam.id)).toEqual(initial.results.map((exam) => exam.id));
    } finally {
      await page.close();
    }
  });

  test('012/AC-020.2 invalid units cannot save a result and a corrected PDF keeps both values', async () => {
    const token = server.memberToken;
    const initial = await client.exams(token);
    const page = await mount('/exames');
    try {
      await page.find('[data-testid="exam-row"]');
      await page.fill('input[placeholder="DD/MM/AAAA"]', '12/12/2026');
      const analytes = '[data-testid="analyte-row"]';
      const fillRow = async (index: number, name: string, value: string, unit: string) => {
        const row = page.host.querySelectorAll(analytes)[index];
        const [analyte, result, measure] = row?.querySelectorAll('input') ?? [];
        if (!analyte || !result || !measure) throw new Error('Missing laboratory fields.');
        await page.act(async () => { FrontEndCoverage.writeField(analyte, name); });
        await page.act(async () => { FrontEndCoverage.writeField(result, value); });
        await page.act(async () => { FrontEndCoverage.writeField(measure, unit); });
      };
      await fillRow(0, 'Testosterona total', '641', 'mg/dL');
      await page.button('Salvar exame');
      await page.text(/Testosterona total aceita só ng\/dL/u);
      const refused = await page.act(() => client.exams(token));
      expect(refused.results).toHaveLength(initial.results.length);

      await fillRow(0, 'Testosterona total', '641', 'ng/dL');
      await page.button('Adicionar analito');
      await fillRow(1, 'Colesterol total', '185', 'mg/dL');
      await page.choose('source', 'pdf');
      await attach(page, 'input[type="file"][name="file"]');
      await page.button('Salvar exame');
      await page.text(/Exame salvo/u);
      await page.text(/Testosterona total 641 ng\/dL/u);
      const saved = await page.act(() => client.exams(token));
      expect(saved.results).toHaveLength(initial.results.length + 1);
      const manual = saved.results.find((entry) => entry.collectedOn === '2026-12-12');
      expect(manual).toMatchObject({
        origin: 'typed',
        source: 'pdf',
        file: { contentType: 'application/pdf' },
        values: [
          { analyte: 'Testosterona total', value: '641', unit: 'ng/dL' },
          { analyte: 'Colesterol total', value: '185', unit: 'mg/dL' },
        ],
      });
    } finally {
      await page.close();
    }
  });

  test('001/AC-026.1 parsed fields need confirmation before the existing protocol changes', async () => {
    const token = server.memberToken;
    const [before] = await client.protocols(token);
    if (!before) throw new Error('Missing active protocol.');
    const page = await mount('/proposta');
    try {
      await page.fill('textarea[name="text"]', '500 mcg mornings and 1 mg at night');
      await page.button('Propor');
      await page.text(/Ambiguidades: a dose/u);
      expect((await page.input('input[name="dose"]')).value).toBe('');
      await page.button('Descartar');
      expect(page.host.querySelector('input[name="dose"]')).toBeNull();
      await page.fill('textarea[name="text"]', '500 mcg daily at 8am');
      await page.button('Propor');
      expect((await page.input('input[name="dose"]')).value).toBe('500');
      expect((await page.input('input[name="unit"]')).value).toBe('mcg');
      expect((await page.input('input[name="first"]')).value).toBe('08:00');
      await page.choose('item', before.itemId);
      await page.choose('frequency', 'every_n_days');
      await page.fill('input[name="interval"]', '3');
      await page.choose('frequency', 'twice_a_day');
      expect(page.host.querySelector('input[name="interval"]')).toBeNull();
      expect((await page.input('input[name="second"]')).required).toBe(true);
      await page.choose('frequency', 'weekly');
      expect(page.host.querySelector('input[name="second"]')).toBeNull();
      await page.click('input[name="weekday"][value="1"]');
      await page.fill('input[name="dose"]', '0');
      await page.button('Confirmar proposta');
      await page.text(/Informe a dose confirmada/u);
      expect(await page.act(() => client.protocols(token))).toEqual([before]);
      await page.fill('input[name="dose"]', '500');
      await page.fill('input[name="reasonNote"]', 'Conferido no registro');
      await page.button('Confirmar proposta');
      await page.find('[data-testid="protocol-row"]');
      const saved = await page.act(() => client.protocols(token));
      expect(saved).toMatchObject([{
        id: before.id, doseMg: 0.5, frequency: 'weekly', weekdays: [1], times: ['08:00'],
      }]);
      const history = await page.act(() => client.protocolAdjustments(token, before.id));
      expect(history).toContainEqual(expect.objectContaining({
        previousDoseMg: before.doseMg, newDoseMg: 0.5, reason: 'manual', note: 'Conferido no registro',
      }));
    } finally {
      await page.close();
    }
  });

  test('012/AC-030.1 the owner reviews a two-item order and receives both into stock', async () => {
    const token = server.memberToken;
    const page = await mount('/pedidos');
    try {
      await page.fill('input[placeholder="DD/MM/AAAA"]', '14/12/2026');
      await page.fill('input[name="notes"]', 'Conferir dois lotes');
      await page.choose('productSlug', 'bpc-157');
      await page.fill('input[name="quantity"]', '2');
      await page.fill('input[name="contentMg"]', '5');
      await page.fill('input[name="costUsd"]', '12');
      await page.button('Adicionar item');
      const draft = await page.find('[data-testid="order-draft-items"]');
      expect(draft.textContent).toContain('BPC-157 ×2');
      await page.button('Tirar', draft);
      expect(page.host.querySelector('[data-testid="order-draft-items"]')).toBeNull();
      await page.button('Adicionar item');
      await page.choose('productSlug', 'tb-500');
      await page.fill('input[name="quantity"]', '1');
      await page.fill('input[name="costUsd"]', '25');
      await page.button('Registrar pedido');
      const row = await page.find('[data-testid="order-row"]');
      expect(row.textContent).toContain('Conferir dois lotes');
      expect(row.textContent).toContain('BPC-157 ×2');
      expect(row.textContent).toContain('TB-500 ×1');
      expect(page.host.querySelector('[data-testid="order-draft-items"]')).toBeNull();
      await page.button('Receber', row);
      await page.text(/Pedido recebido no estoque/u);
      const [order] = await page.act(() => client.orders(token));
      if (!order) throw new Error('Missing received order.');
      expect(order).toMatchObject({ state: 'received', amountUsd: 37, orderedOn: '2026-12-14' });
      const stock = await page.act(() => client.inventory(token));
      const links = order.items.map((item) => item.inventoryItemId);
      expect(new Set(links).size).toBe(2);
      expect(stock.filter((item) => links.includes(item.id)).map((item) => item.state))
        .toEqual(['arriving', 'arriving']);
    } finally {
      await page.close();
    }
  });

  test('001/FR-006 a private formula shows the declared composition before review', async () => {
    const page = await mount('/estoque');
    try {
      await page.click('[data-testid="new-formula"]');
      const name = 'Fórmula da consulta';
      await page.fill('input[name="formulaName"]', name);
      const [component, quantity, unit] = (await page.find('[data-testid="component-row"]'))
        .querySelectorAll('input');
      if (!component || !quantity || !unit) throw new Error('Missing composition fields.');
      await page.act(async () => { FrontEndCoverage.writeField(component, 'Magnésio'); });
      await page.act(async () => { FrontEndCoverage.writeField(quantity, '2,5'); });
      await page.act(async () => { FrontEndCoverage.writeField(unit, 'mg'); });
      await page.click('[data-testid="save-formula"]');
      await page.text(/Fórmula criada no catálogo do grupo/u);
      await page.text(/Fórmula da consulta/u);
      const row = [...page.host.querySelectorAll('[data-testid="formula-row"]')]
        .find((node) => node.textContent?.includes(name));
      expect(row?.textContent).toContain('Magnésio 2,5 mg');
      const products = await page.act(() => client.publicProducts());
      expect(products.some((entry) => entry.name === name)).toBe(false);
    } finally {
      await page.close();
    }
  });

  test('001/FR-008 stock usage preserves the remaining quantity in the archive', async () => {
    const token = server.memberToken;
    const item = await client.addItem(token, {
      productSlug: 'tb-500',
      quantityMode: 'mass',
      totalMg: 10,
      needsReconstitution: true,
      batch: 'L-276',
    });
    const page = await mount('/estoque');
    const stockItem = () => {
      const row = [...page.host.querySelectorAll('[data-testid="inventory-row"]')]
        .find((node) => node.textContent?.includes('L-276'));
      if (!row) throw new Error('Missing batch L-276.');
      return row;
    };
    try {
      await page.text(/L-276/u);
      await page.button('Reconstituir', stockItem());
      await page.fill('[role="dialog"] input[name="volume"]', '2,5');
      const date = new Date().toISOString().slice(0, 10);
      await page.fill('[role="dialog"] input[placeholder="DD/MM/AAAA"]', date);
      await page.button('Confirmar reconstituição');
      await page.text(/TB-500 reconstituído/u);
      const stock = await page.act(() => client.inventory(token));
      expect(stock.find((entry) => entry.id === item.id)).toMatchObject({
        state: 'in_use', reconstitutedOn: date, concentrationMgPerMl: 4,
      });
      await page.find('[data-testid="inventory-row"] [aria-label="Descartar TB-500"]');
      await page.button('Registrar uso', stockItem());
      const dialog = await page.find('[role="dialog"]');
      await page.fill('[role="dialog"] input[name="amount"]', '0,5');
      await page.button('Registrar uso', dialog);
      await page.text(/Uso registrado/u);
      await page.button('Descartar', stockItem());
      await page.button('Descartar item');
      await page.text(/TB-500 descartado/u);
      const archived = await page.act(() => client.inventory(token, true));
      expect(archived.find((entry) => entry.id === item.id)).toMatchObject({
        state: 'discarded', remainingMg: 9.5,
      });
      await page.button('Arquivo');
      await page.text(/L-276/u);
      expect(stockItem().textContent).toContain('9,5');
    } finally {
      await page.close();
    }
  });

  test('022/FR-001 the estimate preview waits for confirmation before saving the second price', async () => {
    const token = server.memberToken;
    const before = await client.savedCycleEstimates(token);
    const page = await mount('/estimativa');
    try {
      await page.find('[data-testid="saved-estimate"]');
      await page.button('Base diária');
      await page.text(/Total da stack/u);
      await page.fill('input[name="dose"]', '500 mcg');
      await page.choose('frequency', 'diária');
      await page.fill('input[name="duration"]', '28 dias');
      await page.fill('input[name="vial"]', '1 mg');
      await page.fill('input[name="price"]', '30');
      await page.fill('input[name="second"]', '15');
      await page.text(/Pelo menos uma faixa usou o segundo preço/u);
      await page.text(/14 frascos/u);
      expect(await page.act(() => client.savedCycleEstimates(token))).toHaveLength(before.length);
      await page.button('Estimar');
      await page.text(/14 frascos · 210(?:\.00)? USD · segundo preço/u);
      const saved = await page.act(() => client.savedCycleEstimates(token));
      expect(saved).toHaveLength(before.length + 1);
      expect(saved).toContainEqual(expect.objectContaining({
        lowVials: 14, highVials: 14, lowPriceUsed: 'second', highPriceUsed: 'second',
      }));
    } finally {
      await page.close();
    }
  });
});
