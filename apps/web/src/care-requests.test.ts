import {
  afterAll, beforeAll, describe, expect, spyOn, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient, prescriptionBoardSchema } from '@x-nurse/contracts';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const server = new LiveCoverageApi();
let client: ApiClient;
let coach: string;
let invited: string;
const invitedEmail = 'invited-client@example.test';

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
  const waitForRemoval = async (node: HTMLElement, started = Date.now()): Promise<void> => {
    if (!node.isConnected) return;
    if (Date.now() - started > 20_000) throw new Error('Submitted row was not removed.');
    await act(async () => { await FrontEndCoverage.pause(50); });
    await waitForRemoval(node, started);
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
    waitForRemoval,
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
    select: async (label: string, value: string) => {
      const target = [...host.querySelectorAll('label')]
        .find((entry) => entry.textContent === label);
      if (!target) throw new Error(`Missing control for ${label}.`);
      await click(`[role="combobox"][id="${target.htmlFor}"]`);
      await click(`[role="option"][data-value="${value}"]`);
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

const png = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (char) => char.charCodeAt(0),
);

async function attach(
  page: Awaited<ReturnType<typeof mount>>,
  selector: string,
  file = new File([report], 'exame.pdf', { type: 'application/pdf' }),
) {
  const field = await page.input(selector);
  const files = new window.DataTransfer();
  files.items.add(file);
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

async function finishPreviousBatch() {
  const token = server.memberToken;
  const active = (await client.protocols(token))
    .filter((entry) => entry.name === 'TB-500' && entry.state !== 'completed');
  await active.reduce(async (previous, entry) => {
    await previous;
    await client.protocolState(token, entry.id, 'complete');
  }, Promise.resolve());
}

async function openBatch(batch: string) {
  const token = server.memberToken;
  await finishPreviousBatch();
  const item = await client.addItem(token, {
    productSlug: 'tb-500', quantityMode: 'mass', totalMg: 5, needsReconstitution: false, batch,
  });
  await client.openItem(token, item.id);
  return item.id;
}

function coachRequest(token: string, path: string, method = 'GET', body?: object) {
  return fetch(`${server.origin}/v1/app/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function prescriptions(token: string) {
  const response = await coachRequest(token, 'prescriptions');
  if (!response.ok) throw new Error(`Board request failed: ${response.status}`);
  return prescriptionBoardSchema.parse(await response.json());
}

describe('024/T-007 024/FR-006 customer forms against the live API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await server.start('care');
    coach = await server.registerMember('coach-consent@example.test');
    invited = await server.registerMember(invitedEmail);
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
      await page.waitForRemoval(discarded);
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
      await page.waitForRemoval(proposal);
      const row = [...page.host.querySelectorAll('[data-testid="exam-row"]')]
        .find((node) => node.textContent?.includes('Proposta'));
      if (!row) throw new Error('Missing confirmed reading.');
      expect(row.textContent).toContain('Colesterol total 185 mg/dL');
      expect(page.host.querySelectorAll('[data-testid="proposal-row"]').length).toBe(0);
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
    const itemId = await openBatch('P-276');
    const protocol = async () => (await client.protocols(token))
      .find((entry) => entry.itemId === itemId);
    const before = await protocol();
    if (!before) throw new Error('Missing active protocol.');
    const page = await mount('/proposta');
    try {
      await page.fill('textarea[name="text"]', '500 mcg mornings and 1 mg at night');
      await page.button('Propor');
      await page.text(/Ambiguidades: a dose/u);
      expect((await page.input('input[name="dose"]')).value).toBe('');
      await page.button('Descartar');
      expect(page.host.querySelectorAll('input[name="dose"]').length).toBe(0);
      await page.fill('textarea[name="text"]', '500 mcg daily at 8am');
      await page.button('Propor');
      expect((await page.input('input[name="dose"]')).value).toBe('500');
      expect((await page.input('input[name="unit"]')).value).toBe('mcg');
      expect((await page.input('input[name="first"]')).value).toBe('08:00');
      await page.choose('item', before.itemId);
      await page.choose('frequency', 'every_n_days');
      await page.fill('input[name="interval"]', '3');
      await page.choose('frequency', 'twice_a_day');
      expect(page.host.querySelectorAll('input[name="interval"]').length).toBe(0);
      expect((await page.input('input[name="second"]')).required).toBe(true);
      await page.choose('frequency', 'weekly');
      expect(page.host.querySelectorAll('input[name="second"]').length).toBe(0);
      await page.click('input[name="weekday"][value="1"]');
      await page.fill('input[name="dose"]', '0');
      await page.button('Confirmar proposta');
      await page.text(/Informe a dose confirmada/u);
      expect(await page.act(protocol)).toEqual(before);
      await page.fill('input[name="dose"]', '500');
      await page.fill('input[name="reasonNote"]', 'Conferido no registro');
      await page.button('Confirmar proposta');
      await page.find('[data-testid="protocol-row"]');
      expect(await page.act(protocol)).toMatchObject({
        id: before.id, doseMg: 0.5, frequency: 'weekly', weekdays: [1], times: ['08:00'],
      });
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
      expect(page.host.querySelectorAll('[data-testid="order-draft-items"]').length).toBe(0);
      await page.button('Adicionar item');
      await page.choose('productSlug', 'tb-500');
      await page.fill('input[name="quantity"]', '1');
      await page.fill('input[name="costUsd"]', '25');
      await page.button('Registrar pedido');
      const row = await page.find('[data-testid="order-row"]');
      expect(row.textContent).toContain('Conferir dois lotes');
      expect(row.textContent).toContain('BPC-157 ×2');
      expect(row.textContent).toContain('TB-500 ×1');
      expect(page.host.querySelectorAll('[data-testid="order-draft-items"]').length).toBe(0);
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
    await finishPreviousBatch();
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

  test('022/FR-008 the estimate preview waits for confirmation before saving the second price', async () => {
    const token = server.memberToken;
    const before = await client.savedCycleEstimates(token);
    const page = await mount('/estimativa');
    try {
      await page.find('[data-testid="saved-estimate"]');
      await page.button('Base diária');
      await page.text(/Total da stack/u);
      expect(page.host.textContent).toContain('faixa baixa 50.00 USD, faixa alta 100.00 USD');
      expect(page.host.textContent).toContain('em 1 compostos');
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

  test('018/FR-003 ending a different session needs the current password', async () => {
    const token = server.memberToken;
    const credentials = { email: 'member@example.test', password: 'correct horse battery' };
    await client.signIn(credentials);
    const browser = new ApiClient(server.origin, fetch);
    const sessions = await browser.listSessions(token);
    expect(sessions).toHaveLength(2);
    const page = await mount('/configuracoes');
    try {
      await page.text(/Esta sessão/u);
      const other = [...page.host.querySelectorAll('li')].find((item) => (
        item.textContent?.includes('Último uso') && !item.textContent.includes('Esta sessão')
      ));
      if (!other) throw new Error('Missing second sign-in.');
      await page.button('Encerrar', other);
      const confirm = await page.find('[role="dialog"]');
      await page.fill('[role="dialog"] input[name="password"]', 'incorrect test passphrase');
      await page.button('Encerrar', confirm);
      expect((await page.find('[role="dialog"] [role="alert"]')).textContent)
        .toBe('A senha atual está incorreta.');
      expect(await page.act(() => browser.listSessions(token))).toHaveLength(2);
      await page.fill('[role="dialog"] input[name="password"]', credentials.password);
      await page.button('Encerrar', confirm);
      await page.find('li:only-child button[aria-label^="Encerrar "]');
      const remaining = await page.act(() => browser.listSessions(token));
      expect(remaining).toMatchObject([{ current: true }]);
      expect(other.isConnected).toBe(false);
      expect(page.host.textContent).toContain('Esta sessão');
    } finally {
      await page.close();
    }
  });

  test('001/FR-047 a saved alert window survives removal of one registered device', async () => {
    const token = server.memberToken;
    await client.registerDevice(token, {
      endpoint: 'https://push.test/alerts/browser',
      keys: { p256dh: 'public-test-key', auth: 'test-auth' },
      platform: 'web',
    });
    const page = await mount('/alertas');
    try {
      const devices = await page.find('[data-testid="devices-list"]');
      expect(devices.textContent).toContain('Navegador');
      await page.click('[data-testid="alerts-enabled"]');
      await page.fill('input[name="windowStart"]', '07:00');
      await page.fill('input[name="windowEnd"]', '23:00');
      await page.fill('input[name="leadMinutes"]', '20');
      await page.click('[data-testid="alerts-save"]');
      await page.text(/Preferências salvas/u);
      await page.button('Remover', devices);
      await page.find('[data-testid="devices-empty"]');
      expect(await page.act(() => client.devices(token))).toEqual([]);
      expect(await page.act(() => client.alertPreference(token))).toEqual({
        enabled: true, windowStart: '07:00', windowEnd: '23:00', leadMinutes: 20,
      });
    } finally {
      await page.close();
    }
  });

  test('001/FR-037 a referral survives a rejected password during sign-up', async () => {
    const email = 'new-invitee@example.test';
    const page = await mount('/criar-conta?ref=convite-276&retorno=%2Festoque');
    try {
      await page.find('[data-testid="referral-note"]');
      await page.fill('input[name="email"]', email);
      await page.fill('input[name="password"]', 'qwerty123456');
      await page.click('form input[type="checkbox"]');
      await page.button('Criar conta');
      await page.text(/Esta senha é muito comum/u);
      expect(page.host.textContent).toContain('convite-276');
      await page.fill('input[name="password"]', 'registration passphrase for tests');
      await page.button('Criar conta');
      await page.text(/Verifique seu e-mail/u);
      expect(page.host.textContent).toContain('24 horas');
    } finally {
      await page.close();
    }
    const login = await mount('/entrar');
    try {
      await login.fill('input[name="email"]', email);
      await login.fill('input[name="password"]', 'registration passphrase for tests');
      await login.button('Entrar');
      await login.text(/Confirme seu e-mail antes de entrar/u);
      expect((await login.input('input[name="password"]')).type).toBe('password');
    } finally {
      await login.close();
    }
  });

  test('001/AC-039.1 an edited dose shares one confirmation with a second product', async () => {
    const token = server.memberToken;
    const stock = await client.inventory(token);
    const active = stock.find((item) => item.productName === 'BPC-157' && item.state === 'in_use');
    if (!active) throw new Error('Missing reconstituted BPC-157.');
    const first = active.id;
    const second = await openBatch('A-276');
    const scheduled = await client.protocols(token);
    const atSameTime = async (itemId: string) => {
      const protocol = scheduled.find((entry) => entry.itemId === itemId && entry.state === 'active');
      if (!protocol) throw new Error('Missing active protocol.');
      await client.editProtocol(token, protocol.id, {
        itemId, doseMg: 0.5, frequency: 'daily', times: ['19:15'],
      });
    };
    await atSameTime(first);
    await atSameTime(second);
    const page = await mount('/hoje');
    try {
      await page.click('[aria-label="Editar TB-500 às 19:15"]');
      await page.fill('[role="dialog"] input[name="dose"]', '0,25');
      await page.fill('[role="dialog"] input[name="note"]', 'Ajuste individual');
      await page.button('Salvar dose');
      await page.text(/Ajuste individual/u);
      await page.click('[aria-label="Confirmar TB-500 às 19:15"]');
      const also = '[data-testid="combine-shot"] input[name="also"]';
      await page.click(also);
      await page.fill('[role="dialog"] input[name="note"]', 'Aplicação de hoje');
      await page.click(also);
      expect(page.host.querySelectorAll('[role="dialog"] input[name="note"]').length).toBe(0);
      await page.click(also);
      await page.fill('[role="dialog"] input[name="note"]', 'Mesmo horário');
      await page.button('Confirmar aplicação (2)');
      await page.text(/Aplicação combinada confirmada: 2 doses/u);
      const today = await page.act(() => client.today(token));
      const pair = today.doses.filter((dose) => [first, second].includes(dose.itemId) && dose.dueTime === '19:15');
      expect(pair).toHaveLength(2);
      expect(pair.find((dose) => dose.itemId === first)).toMatchObject({
        state: 'taken', doseMg: 0.5,
      });
      expect(pair.find((dose) => dose.itemId === second)).toMatchObject({
        state: 'taken', doseMg: 0.25, note: 'Ajuste individual',
      });
      expect(new Set(pair.map((dose) => dose.injectionGroupId)).size).toBe(1);
      expect(pair[0]?.injectionGroupId).toBeTruthy();
      const inventory = await page.act(() => client.inventory(token));
      const balance = inventory.find((item) => item.id === first)?.remainingMg;
      expect(balance).toBe(active.remainingMg - 0.5);
      expect(inventory.find((item) => item.id === second)?.remainingMg).toBe(4.75);
    } finally {
      await page.close();
    }
  });

  test('001/FR-016 titration and weekday edits stay with the selected batch', async () => {
    const token = server.memberToken;
    const itemId = await openBatch('T-276');
    const protocols = async () => (await client.protocols(token))
      .filter((entry) => entry.itemId === itemId);
    const page = await mount('/agenda');
    try {
      await page.text(/Lote T-276/u);
      const row = [...page.host.querySelectorAll('[data-testid="protocol-row"]')]
        .find((entry) => entry.textContent?.includes('Lote T-276'));
      if (!row) throw new Error('Missing batch T-276.');
      await page.button('Editar', row);
      await page.fill('input[name="dose"]', '0,5');
      await page.fill('input[name="first"]', '08:00');
      await page.select('Frequência', 'every_n_days');
      expect((await page.input('input[name="interval"]')).required).toBe(true);
      await page.select('Frequência', '2_per_week');
      expect((await page.input('input[name="interval"]')).required).toBe(false);
      await page.click('input[name="weekday"][value="1"]');
      await page.fill('input[name="phase1Dose"]', '0,25');
      await page.fill('input[name="phase1Doses"]', '4');
      await page.fill('input[name="phase2Dose"]', '0,5');
      await page.button('Salvar alterações');
      await page.text(/Escolha os dias da semana/u);
      expect(await page.act(protocols)).toMatchObject([{ phases: [] }]);
      await page.click('input[name="weekday"][value="3"]');
      await page.button('Salvar alterações');
      await page.text(/Segunda, Quarta/u);
      expect(await page.act(protocols)).toMatchObject([{
        frequency: '2_per_week',
        weekdays: [1, 3],
        times: ['08:00'],
        phases: [
          { doseMg: 0.25, endAfterDoses: 4, endOn: null },
          { doseMg: 0.5, endAfterDoses: null, endOn: null },
        ],
      }]);
      await page.button('Excluir', row);
      await page.button('Excluir', await page.find('[role="dialog"]'));
      await page.text(/Protocolo excluído/u);
      expect(await page.act(protocols)).toEqual([]);
      await page.button('Novo protocolo');
      await page.choose('item', itemId);
      await page.fill('input[name="dose"]', '0,75');
      await page.select('Frequência', 'weekly');
      await page.click('input[name="weekday"][value="4"]');
      await page.select('Frequência', 'every_n_days');
      await page.fill('input[name="interval"]', '3');
      await page.fill('input[name="first"]', '10:45');
      await page.button('Salvar protocolo');
      await page.text(/A cada N dias · 3 dias/u);
      expect(await page.act(protocols)).toMatchObject([{
        frequency: 'every_n_days', weekdays: [], intervalDays: 3, times: ['10:45'], doseMg: 0.75,
      }]);
      const created = [...page.host.querySelectorAll('[data-testid="protocol-row"]')]
        .find((entry) => entry.textContent?.includes('Lote T-276'));
      if (!created) throw new Error('Missing replacement protocol.');
      await page.button('Concluir', created);
      const confirm = await page.find('[role="dialog"]');
      expect(await page.act(protocols)).toMatchObject([{ state: 'active' }]);
      await page.button('Concluir', confirm);
      await page.text(/Protocolo concluído/u);
      expect(await page.act(protocols)).toMatchObject([{ state: 'completed' }]);
    } finally {
      await page.close();
    }
  });

  test('002/AC-029.1 changing an email requires proof and leaves the old address active', async () => {
    const token = server.memberToken;
    const page = await mount('/configuracoes');
    try {
      await page.fill('input[name="nextEmail"]', 'confirm-me@example.test');
      await page.fill('input[name="emailPassword"]', 'wrong test password');
      await page.button('Alterar e-mail');
      await page.text(/A senha atual está incorreta/u);
      expect((await page.act(() => client.me(token))).email).toBe('member@example.test');
      await page.fill('input[name="emailPassword"]', 'correct horse battery');
      await page.button('Alterar e-mail');
      await page.text(/Enviamos um link para o e-mail novo/u);
      expect((await page.act(() => client.me(token))).email).toBe('member@example.test');
    } finally {
      await page.close();
    }
  });

  test('002/AC-031.1 the owner can export the group only after password verification', async () => {
    const page = await mount('/configuracoes');
    const urls = spyOn(URL, 'createObjectURL');
    try {
      await page.text(/Esta sessão/u);
      await page.button('Exportar dados');
      const password = 'input[name="exportPassword"]';
      await page.fill(password, 'wrong test password');
      await page.button('Baixar');
      await page.text(/A senha atual está incorreta/u);
      expect(urls).not.toHaveBeenCalled();
      await page.fill(password, 'correct horse battery');
      await page.button('Baixar');
      await page.text(/Exportação baixada/u);
      expect(urls).toHaveBeenCalledTimes(1);
      const blob = urls.mock.calls[0]?.[0];
      if (!(blob instanceof Blob)) throw new Error('Missing group export.');
      expect(blob.type).toBe('application/json');
      const snapshot: unknown = JSON.parse(await blob.text());
      expect(snapshot).toMatchObject({
        records: {
          group: expect.arrayContaining([expect.any(Object)]),
          cycleEstimates: expect.arrayContaining([expect.any(Object)]),
        },
      });
    } finally {
      urls.mockRestore();
      await page.close();
    }
  });

  test('001/AC-029.1 comparison distinguishes stock from a private catalog entry', async () => {
    const products = await client.appProducts(server.memberToken);
    const stocked = products.find((product) => product.slug === 'bpc-157');
    const formula = products.find((product) => product.name === 'Fórmula de cobertura');
    if (!stocked || !formula) throw new Error('Incomplete household catalog.');
    const page = await mount('/comparar');
    try {
      await page.click('#compare-first');
      await page.click(`[role="option"][data-value="${stocked.id}"]`);
      await page.click('#compare-second');
      await page.click(`[role="option"][data-value="${stocked.id}"]`);
      expect((await page.find('[data-testid="compare-same"]')).textContent)
        .toContain('Escolha dois produtos diferentes');
      expect(page.host.querySelectorAll('[data-testid="compare-table"]').length).toBe(0);
      await page.click('#compare-second');
      await page.click(`[role="option"][data-value="${formula.id}"]`);
      const cell = async (id: string) => (await page.find(`[data-testid="compare-${id}"]`)).textContent;
      expect(await cell('head-a')).toBe('BPC-157');
      expect(await cell('category-a')).toBe('Peptídeos');
      expect(await cell('stock-a')).toBe('Em seu estoque');
      expect(await cell('head-b')).toBe(formula.name);
      expect(await cell('stock-b')).toBe('Não está no estoque');
      expect(page.host.querySelectorAll('[data-testid="compare-same"]').length).toBe(0);
    } finally {
      await page.close();
    }
  });

  test('012/FR-011 deleting one progress record revokes grants for both attached photos', async () => {
    const token = server.memberToken;
    const initial = await client.progress(token);
    const page = await mount('/progresso');
    const photo = async (angle: string, label: string) => {
      await page.click('[aria-label="Anexar foto em 13/12/2026"]');
      await page.choose('angle', angle);
      const file = new File([png], `${angle}.png`, { type: 'image/png' });
      await attach(page, 'input[name="file"]', file);
      await page.fill('[role="dialog"] input[name="note"]', label);
      await page.button('Anexar foto', await page.find('[role="dialog"]'));
      const image = await page.find(`img[alt="Foto de ${label} em 13/12/2026"]`);
      if (!(image instanceof HTMLImageElement)) throw new Error('Missing progress photo.');
      const response = await page.act(() => fetch(image.src));
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
      return image.src;
    };
    try {
      await page.find('[data-testid="record-row"]');
      await page.fill('input[placeholder="DD/MM/AAAA"]', '13/12/2026');
      await page.fill('input[name="weightKg"]', '72.5');
      await page.fill('input[name="note"]', 'Acompanhamento');
      await page.button('Salvar peso');
      await page.text(/Acompanhamento/u);
      const front = await photo('front', 'Frente');
      const side = await photo('side', 'Lado');
      const progress = await page.act(() => client.progress(token));
      const saved = progress.records.find((entry) => entry.day === '2026-12-13');
      expect(saved?.weightKg).toBe(72.5);
      expect(saved?.photos).toHaveLength(2);
      expect(saved?.photos).toContainEqual(expect.objectContaining({ angle: 'side', note: 'Lado' }));
      await page.click('[aria-label="Comparar foto de 13/12/2026 (Frente)"]');
      expect((await page.find('[data-testid="compare-open"]')).hasAttribute('disabled')).toBe(true);
      await page.click('[aria-label="Comparar foto de 13/12/2026 (Lado)"]');
      await page.click('[data-testid="compare-open"]');
      const grid = await page.find('[data-testid="compare-grid"]');
      expect(grid.querySelectorAll('figure').length).toBe(2);
      expect(grid.textContent).toContain('13/12/2026 · Frente');
      expect(grid.textContent).toContain('13/12/2026 · Lado');
      await page.click('[role="dialog"] [aria-label="Fechar"], [role="dialog"] [aria-label="Close"]');
      await page.click('[aria-label="Excluir peso de 13/12/2026"]');
      await page.text(/Registro removido, com as fotos dele/u);
      expect((await page.act(() => fetch(front))).status).toBe(404);
      expect((await page.act(() => fetch(side))).status).toBe(404);
      const after = await page.act(() => client.progress(token));
      expect(after.records.map((row) => row.day)).toEqual(initial.records.map((row) => row.day));
    } finally {
      await page.close();
    }
  });

  test('001/AC-015.1 a copied protocol keeps independent dose adjustments for each member', async () => {
    const token = server.memberToken;
    const member = await client.addMember(token, { name: 'Theo', role: 'dependent' });
    const itemId = await openBatch('Copy-276');
    const original = (await client.protocols(token)).find((entry) => entry.itemId === itemId);
    if (!original) throw new Error('Missing initial protocol.');
    expect(original.times).toEqual([]);
    const page = await mount('/protocolos');
    const row = (name: string) => {
      const match = [...page.host.querySelectorAll('[data-testid="protocol-row"]')]
        .find((entry) => entry.textContent?.includes(name));
      if (!match) throw new Error(`Missing protocol for ${name}.`);
      return match;
    };
    try {
      await page.text(/TB-500/u);
      await page.click('input[role="combobox"]');
      await page.click('[role="option"][data-value="draft"]');
      await page.find('[data-testid="protocols-empty"]');
      expect(page.host.querySelectorAll('[data-testid="protocol-row"]').length).toBe(0);
      await page.click('input[role="combobox"]');
      await page.click('[role="option"][data-value="active"]');
      await page.button('Detalhes', row('TB-500'));
      await page.text(/Ajustes de dose/u);
      await page.button('Editar dose');
      await page.fill('input[name="doseMg"]', '0.5');
      await page.fill('input[name="time"]', '14:15');
      await page.choose('reason', 'manual');
      await page.button('Salvar dose');
      await page.text(/Dose atualizada e ajuste registrado/u);
      await page.click('[role="dialog"] [aria-label="Fechar"], [role="dialog"] [aria-label="Close"]');
      await page.text(/14:15/u);
      await page.button('Copiar', row('14:15'));
      await page.choose('memberId', member.id);
      await page.button('Copiar configuração');
      await page.text(/Configuração copiada para Theo/u);
      await page.text(/Theo · 0,5 mg/u);
      await page.button('Detalhes', row('Theo'));
      await page.text(/Ajustes de dose/u);
      await page.button('Editar dose');
      await page.fill('input[name="doseMg"]', '0.75');
      await page.choose('reason', 'manual');
      await page.fill('input[name="reasonNote"]', 'Revisão individual');
      await page.button('Salvar dose');
      await page.text(/Revisão individual/u);
      const adjustments = await page.find('[data-testid="adjustment-list"]');
      expect(adjustments.textContent).toContain('0,5 mg → 0,75 mg');
      const saved = await page.act(() => client.protocols(token));
      expect(saved.find((entry) => entry.id === original.id)).toMatchObject({
        doseMg: 0.5, times: ['14:15'],
      });
      expect(saved.find((entry) => entry.memberId === member.id)).toMatchObject({
        doseMg: 0.75, times: ['14:15'],
      });
    } finally {
      await page.close();
    }
  });

  test('001/FR-027 unavailable label reading leaves stock untouched and manual entry usable', async () => {
    const token = server.memberToken;
    await finishPreviousBatch();
    const before = await client.inventory(token);
    const page = await mount('/estoque');
    try {
      await page.find('[data-testid="inventory-row"]');
      await page.button('Adicionar item');
      const label = new File([png], 'rotulo.png', { type: 'image/png' });
      await attach(page, '[data-testid="label-photo"]', label);
      await page.text(/A leitura do rótulo está indisponível/u);
      expect(page.host.querySelectorAll('[data-testid="item-proposal"]').length).toBe(0);
      expect(await page.act(() => client.inventory(token))).toHaveLength(before.length);
      await page.choose('product', 'tb-500');
      await page.select('Forma', 'liquid');
      await page.fill('input[name="concentration"]', '2,5');
      await page.fill('input[name="volume"]', '4');
      await page.fill('input[name="batch"]', 'Liquid-276');
      await page.choose('protocol', 'ad-hoc');
      await page.button('Salvar item');
      await page.text(/Item adicionado ao estoque/u);
      const stock = await page.act(() => client.inventory(token));
      expect(stock).toHaveLength(before.length + 1);
      expect(stock.find((item) => item.batch === 'Liquid-276')).toMatchObject({
        state: 'sealed', quantityMode: 'liquid', concentrationMgPerMl: 2.5, totalMg: 10,
      });
    } finally {
      await page.close();
    }
  });

  test('025/FR-012 withdrawing supervision blocks new suggestions and keeps the pending one', async () => {
    const token = server.memberToken;
    expect((await coachRequest(coach, 'coach', 'PUT', { coach: true })).status).toBe(200);
    const invite = await coachRequest(coach, 'coach/clients', 'POST', {
      email: 'member@example.test',
    });
    expect(invite.status).toBe(201);
    const [invitation] = (await prescriptions(token)).pendingConsents;
    if (!invitation) throw new Error('No pending coach invitation.');
    const link = `coach/clients/${invitation.id}`;
    const suggest = () => coachRequest(coach, `${link}/suggestions`, 'POST', { doseText: 'Teste de acesso' });
    expect((await suggest()).status).toBe(404);
    const page = await mount('/hoje');
    try {
      await page.text(/convidou você para supervisão/u);
      const card = await page.find('[data-testid="prescription-today"]');
      await page.button('Consentir', card);
      await page.text(/supervisiona você/u);
      expect((await page.act(suggest)).status).toBe(201);
      await page.button('Retirar consentimento', card);
      await page.text(/Dose: Teste de acesso/u);
      expect((await page.act(suggest)).status).toBe(404);
      const board = await page.act(() => prescriptions(token));
      expect(board.activeCoaches).toEqual([]);
      const suggestion = board.suggestions.find((entry) => entry.body.doseText === 'Teste de acesso');
      expect(suggestion).toMatchObject({ authorKind: 'coach', acceptedParts: [] });
      // A dose without its substance is not a protocol, so the answer names what is missing.
      const pending = [...card.querySelectorAll('[data-testid="prescription-suggestion"]')]
        .find((node) => node.textContent?.includes('Teste de acesso'));
      await page.button('Aceitar dose', pending);
      await page.text(/Não foi aceita: falta /u);
      expect(pending?.querySelector('[role="alert"]')?.textContent).toMatch(/^Não foi aceita: falta /u);
      expect((await page.act(() => prescriptions(token))).suggestions
        .find(({ id }) => id === suggestion!.id)?.acceptedParts).toEqual([]);
    } finally {
      await page.close();
    }
  });

  test('025/FR-009 the Coach screen requires client consent before showing records', async () => {
    const initial = await prescriptions(invited);
    const count = initial.suggestions.length + initial.history.length;
    const desk = await mount('/hoje');
    try {
      const card = await desk.find('[data-testid="prescription-today"]');
      await desk.button('Declarar papel de Coach', card);
      await desk.text(/E-mail do cliente/u);
      await desk.fill('[data-testid="prescription-today"] input', invitedEmail);
      await desk.button('Convidar cliente', card);
      await desk.text(/invited-client@example\.test · invited/u);
      expect(card.textContent).not.toContain('Supervisionar');
      expect(card.textContent).not.toContain('Sugerir');
      const [invitation] = (await desk.act(() => prescriptions(invited))).pendingConsents;
      if (!invitation) throw new Error('No invitation for new client.');
      const path = `coach/clients/${invitation.id}/consent`;
      const consent = await desk.act(() => coachRequest(invited, path, 'POST'));
      expect(consent.status).toBe(200);
    } finally {
      await desk.close();
    }
    const page = await mount('/hoje');
    try {
      await page.text(/invited-client@example\.test · consented/u);
      const card = await page.find('[data-testid="prescription-today"]');
      await page.button('Supervisionar', card);
      await page.text(new RegExp(`0 registros, 0 protocolos, ${count} sugestões`, 'u'));
      await page.button('Sugerir', card);
      const started = Date.now();
      const afterSuggestion = async (): Promise<typeof initial> => {
        const result = await prescriptions(invited);
        if (result.suggestions.length > initial.suggestions.length) return result;
        if (Date.now() - started > 20_000) throw new Error('Missing pending coach suggestion.');
        await FrontEndCoverage.pause(50);
        return afterSuggestion();
      };
      const board = await page.act(afterSuggestion);
      await page.button('Supervisionar', card);
      await page.text(new RegExp(`0 registros, 0 protocolos, ${count + 1} sugestões`, 'u'));
      expect(board.suggestions).toContainEqual(expect.objectContaining({
        authorKind: 'coach', acceptedParts: [], body: expect.objectContaining({ dietSlug: 'low-carb' }),
      }));
    } finally {
      await page.close();
    }
  });

  test('022/FR-002 a catalog frequency range waits for a rate chosen by the member', async () => {
    const token = server.memberToken;
    const board = await client.cycleBoard(token);
    const tb = board.compounds.find((entry) => entry.slug === 'tb-500');
    if (!tb) throw new Error('Missing published compound.');
    const before = await client.savedCycleEstimates(token);
    const page = await mount('/estimativa');
    try {
      await page.text(/Base diária/u);
      await page.select('Composto', tb.id);
      await page.text(/A frequência é uma faixa/u);
      const frequency = await page.input('input[name="frequency"]');
      expect(frequency.value).toBe('2–3x/week');
      await page.button('2 vezes por semana');
      expect(frequency.value).toBe('2 vezes por semana');
      await page.button('3 vezes por semana');
      expect(frequency.value).toBe('3 vezes por semana');
      expect(await page.act(() => client.savedCycleEstimates(token))).toHaveLength(before.length);
    } finally {
      await page.close();
    }
  });

  test('001/AC-027.1 a low-confidence label suggests values without an inventory write', async () => {
    const token = server.memberToken;
    const before = await client.inventory(token);
    const requests: unknown[] = [];
    server.labelReader = (image) => {
      requests.push(image);
      return Response.json({
        productName: 'Frasco 10 mg',
        quantityMode: 'mass',
        totalMg: 10,
        needsReconstitution: true,
        confidence: false,
      });
    };
    const page = await mount('/estoque');
    try {
      await page.find('[data-testid="inventory-row"]');
      await page.button('Adicionar item');
      const label = new File([png], 'rotulo.png', { type: 'image/png' });
      await attach(page, '[data-testid="label-photo"]', label);
      const proposal = await page.find('[data-testid="item-proposal"]');
      expect(proposal.textContent).toContain('Frasco 10 mg');
      expect(proposal.textContent).toContain('baixa confiança');
      expect(proposal.textContent).toContain('baixa qualidade');
      expect((await page.input('input[name="totalMg"]')).value).toBe('10');
      expect((await page.input('input[name="needsReconstitution"]')).checked).toBe(true);
      expect(requests).toEqual([{
        contentType: 'image/png', dataBase64: Buffer.from(png).toString('base64'),
      }]);
      await page.button('Cancelar');
      expect(await page.act(() => client.inventory(token))).toHaveLength(before.length);
    } finally {
      server.labelReader = undefined;
      await page.close();
    }
  });

  test('001/FR-047 a declined notification permission leaves no device until retry', async () => {
    const token = server.memberToken;
    const publicKey = await client.pushKey();
    if (!publicKey) throw new Error('No public push key.');
    const worker = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
    const manager = Object.getOwnPropertyDescriptor(window, 'PushManager');
    const attempts: PushSubscriptionOptionsInit[] = [];
    const registrations: string[] = [];
    const subscription = {
      toJSON: () => ({
        endpoint: 'https://push.test/alerts/retry',
        keys: { p256dh: 'test-only-key', auth: 'test-only-auth' },
      }),
    };
    const registration = {
      pushManager: {
        getSubscription: async () => subscription,
        subscribe: async (options: PushSubscriptionOptionsInit) => {
          attempts.push(options);
          if (attempts.length === 1) throw new Error('Permission denied.');
          return subscription;
        },
      },
    };
    const workers = {
      getRegistrations: async () => (attempts.length === 0 ? [] : [registration]),
      register: async (url: string) => {
        registrations.push(url);
        return registration;
      },
    };
    const previousDevices = await client.devices(token);
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: workers });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: registration.pushManager });
    const page = await mount('/alertas');
    try {
      await page.click('[data-testid="alerts-subscribe"]');
      await page.text(/O navegador não autorizou as notificações/u);
      expect(await page.act(() => client.devices(token))).toEqual(previousDevices);
      await page.click('[data-testid="alerts-subscribe"]');
      await page.text(/Este dispositivo recebe os alertas/u);
      expect(registrations).toHaveLength(1);
      expect(registrations[0]).toEndWith('push-sw.js');
      expect(attempts).toHaveLength(2);
      expect(attempts[1]).toMatchObject({
        userVisibleOnly: true,
        applicationServerKey: Uint8Array.from(Buffer.from(publicKey, 'base64url')),
      });
      const saved = await page.act(() => client.devices(token));
      expect(saved).toHaveLength(previousDevices.length + 1);
      const added = saved.find((row) => !previousDevices.some((prior) => prior.id === row.id));
      expect(added?.platform).toBe('web');
    } finally {
      if (worker) Object.defineProperty(navigator, 'serviceWorker', worker);
      else Reflect.deleteProperty(navigator, 'serviceWorker');
      if (manager) Object.defineProperty(window, 'PushManager', manager);
      else Reflect.deleteProperty(window, 'PushManager');
      await page.close();
      const devices = await client.devices(token);
      const added = devices.find((row) => !previousDevices.some((prior) => prior.id === row.id));
      if (added) await client.removeDevice(token, added.id);
    }
  });

  test('001/FR-052 a failed schedule can reload both protocols and the current week', async () => {
    server.connectBrowser('refuse-reads');
    const page = await mount('/agenda');
    try {
      await page.text(/Tentar de novo/u);
      expect(page.host.querySelectorAll('[data-testid="protocol-row"]').length).toBe(0);
      await page.button('Semana');
      await page.text(/Não foi possível concluir. Tente de novo/u);
      expect(page.host.querySelectorAll('[data-testid="agenda-week"]').length).toBe(0);
      server.connectBrowser();
      const weekAlert = [...page.host.querySelectorAll('[role="alert"]')]
        .filter((node) => node.textContent?.includes('Não foi possível concluir'))
        .at(-1);
      if (!(weekAlert instanceof HTMLElement)) throw new Error('Missing week retry.');
      await page.button('Tentar de novo', weekAlert);
      const week = await page.find('[data-testid="agenda-week"]');
      expect(week.querySelectorAll('section').length).toBe(7);
      expect(week.textContent).toContain('Hoje');
      await page.button('Lista');
      await page.button('Tentar de novo');
      await page.find('[data-testid="protocol-row"]');
      expect(page.host.textContent).toContain('BPC-157');
      expect(page.host.textContent).not.toContain('Tentar de novo');
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('016/FR-025 history recovers a failed read without showing drafts as completed', async () => {
    const token = server.memberToken;
    const draft = await client.openTrainingSession(token);
    await client.logTrainingSet(token, draft.id, {
      exerciseName: 'Agachamento assistido', loadKg: 0, reps: 16, kind: 'work',
    });
    await client.completeTrainingSession(token, draft.id);
    const volume = await client.trainingVolume(token);
    expect(volume.unclassifiedWorkSets).toBeGreaterThan(0);
    server.connectBrowser('refuse-reads');
    const page = await mount('/treinos/historico?dia=2000-01-01');
    try {
      const history = await page.find('[data-testid="sessions-error"]');
      const sets = await page.find('[data-testid="volume-error"]');
      const records = await page.find('[data-testid="records-error"]');
      expect(page.host.querySelectorAll('[data-testid="history-day-empty"]').length).toBe(0);
      server.connectBrowser();
      await page.button('Tentar de novo', sets);
      const unclassified = await page.find('[data-testid="volume-unclassified"]');
      expect(unclassified.textContent).toContain(String(volume.unclassifiedWorkSets));
      await page.button('Tentar de novo', records);
      const record = await page.find('[data-testid="record-Agachamento assistido"]');
      expect(record.textContent).toContain('peso do corpo: conta em repetições');
      expect(record.textContent).toContain('16');
      await page.button('Tentar de novo', history);
      await page.find('[data-testid="history-day-empty"]');
      await page.click('[data-testid="history-all"]');
      const session = await page.find(`[data-testid="history-${draft.id}"]`);
      expect(session.textContent).toContain('Agachamento assistido');
      expect(page.host.querySelectorAll(`[data-testid="history-${server.sessionId}"]`).length).toBe(0);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('016/FR-017 a plateau and a regression have distinct evidence and suggestions', async () => {
    const token = server.memberToken;
    const logged = async (daysAgo: number, press: number) => {
      const session = await client.openTrainingSession(token);
      await client.logTrainingSet(token, session.id, {
        exerciseName: 'Remada curvada', loadKg: 50, reps: 6, kind: 'work',
      });
      await client.logTrainingSet(token, session.id, {
        exerciseName: 'Desenvolvimento com halteres', loadKg: press, reps: 6, kind: 'work',
      });
      await client.completeTrainingSession(token, session.id);
      await server.backdateTrainingSession(session.id, daysAgo);
    };
    await logged(8, 20);
    await logged(6, 25);
    await logged(4, 25);
    await logged(2, 20);
    server.connectBrowser('refuse-reads');
    const page = await mount('/treinos/evolucao');
    try {
      await page.find('[data-testid="evolution-error"]');
      await page.button('Performance');
      const error = await page.find('[data-testid="facts-error"]');
      expect(page.host.querySelectorAll('[data-testid="facts-empty"]').length).toBe(0);
      server.connectBrowser();
      await page.button('Tentar de novo', error);
      const stalled = await page.find('[data-testid="fact-plateau"]');
      expect(stalled.textContent).toContain('Remada curvada: 3 sessões sem subir');
      expect(stalled.textContent).toContain('O 1RM estimado parou em 60 kg');
      const regression = await page.find('[data-testid="fact-regression"]');
      expect(regression.textContent).toContain('Desenvolvimento com halteres: 20% abaixo');
      expect(regression.textContent).toContain('Última estimativa 24 kg, melhor 30 kg');
      expect(regression.textContent).toContain('Sugestão calculada');
      await page.button('Evolução');
      await page.click('[data-testid="evolution-error"] button');
      const records = await page.find('[data-testid="records-timeline"]');
      expect(records.textContent).toContain('Desenvolvimento com halteres');
      expect(records.textContent).toContain('30 kg');
      expect(records.textContent).not.toContain('Remada curvada');
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('022/FR-007 a missing catalog leaves manual previews available without saving', async () => {
    const token = server.memberToken;
    const before = await client.savedCycleEstimates(token);
    server.connectBrowser('refuse-reads');
    const page = await mount('/estimativa');
    try {
      await page.text(/Não foi possível ler o catálogo/u);
      expect(page.host.textContent).not.toContain('Base diária');
      server.connectBrowser();
      await page.fill('input[name="dose"]', '1 mg');
      await page.choose('frequency', 'diária');
      await page.fill('input[name="duration"]', '21 dias');
      await page.fill('input[name="vial"]', '10 mg');
      await page.text(/Falta o preço/u);
      await page.fill('input[name="price"]', '15');
      await page.text(/3 frascos/u);
      const low = [...page.host.querySelectorAll('[data-testid="estimate-low"]')]
        .map((item) => item.textContent);
      expect(low).toContain('3 frascos');
      expect(low).toContain('45.00 USD');
      expect(await page.act(() => client.savedCycleEstimates(token))).toHaveLength(before.length);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });
});
