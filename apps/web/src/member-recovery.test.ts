import {
  afterAll, beforeAll, beforeEach, describe, expect, spyOn, test,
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
    await FrontEndCoverage.waitUntilSelector(document.body, act, selector);
    const node = document.body.querySelector(selector);
    if (!(node instanceof HTMLElement)) throw new Error(`Missing element ${selector}`);
    return node;
  };
  const until = async (
    check: () => boolean | Promise<boolean>,
    message: string,
    started = Date.now(),
  ): Promise<void> => {
    if (await act(async () => check())) return;
    if (Date.now() - started > 20_000) throw new Error(message);
    await act(async () => { await FrontEndCoverage.pause(50); });
    await until(check, message, started);
  };
  const click = async (selector: string) => {
    const target = await find(selector);
    await act(async () => { target.click(); });
  };
  return {
    host,
    act,
    until,
    click,
    find,
    text: (pattern: RegExp) => FrontEndCoverage.waitUntilText(host, act, pattern),
    button: async (label: string, scope: ParentNode = document.body) => {
      const locate = (): HTMLButtonElement | undefined => [...scope.querySelectorAll('button')]
        .find((node): node is HTMLButtonElement => (
          node instanceof HTMLButtonElement && node.textContent?.trim() === label && !node.disabled
        ));
      await until(() => locate() !== undefined, `Unavailable button ${label}`);
      const target = locate();
      if (!target) throw new Error(`Unavailable button ${label}`);
      await act(async () => { target.click(); });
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

const password = 'correct horse battery';
// Native minlength counts UTF-16 units, while the password policy counts code points.
const shortPassword = '🔑'.repeat(6);

async function openProfessional(email: string) {
  const { LocaleChoice } = await import('@x-nurse/i18n');
  localStorage.setItem(LocaleChoice.storageKey, 'en');
  const page = await mount('/entrar?retorno=%2Fpacientes');
  try {
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.button('Sign in');
    await page.until(
      () => page.host.querySelector('input[name="password"]') === null,
      'Sign-in did not leave the form.',
    );
    await page.until(
      () => page.host.querySelector('[data-testid="legal-gate"]') !== null
        || page.host.querySelector('[data-testid="language-selector"]') !== null,
      'Signed-in screen did not open.',
    );
    if (page.host.querySelector('[data-testid="legal-gate"]')) {
      await page.click('[data-testid="legal-gate"] input[type="checkbox"]');
      const english = [...page.host.querySelectorAll('button')]
        .some((node) => node.textContent?.trim() === 'Accept and continue');
      await page.button(english ? 'Accept and continue' : 'Aceitar e continuar');
    }
    await page.find('[data-testid="language-selector"]');
    await page.button('EN');
    return page;
  } catch (error) {
    await page.close();
    throw error;
  }
}

const gisUrl = 'data:text/javascript,void%200';
const clientId = 'test-google-client';
const gisButton = '[data-testid="gis"]';
const saved = {
  VITE_GOOGLE_CLIENT_ID: process.env.VITE_GOOGLE_CLIENT_ID,
  VITE_GOOGLE_GIS_URL: process.env.VITE_GOOGLE_GIS_URL,
};

function googleBrowser() {
  let receive: (response: { credential?: string }) => void;
  window.google = {
    accounts: {
      id: {
        initialize(options) {
          expect(options.client_id).toBe(clientId);
          receive = options.callback;
        },
        renderButton(parent, options) {
          expect(options).toMatchObject({ width: 320, locale: 'pt-BR', text: 'continue_with' });
          const callback = receive;
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.testid = 'gis';
          button.onclick = () => callback({ credential: 'appointment-test-credential' });
          parent.append(button);
        },
      },
    },
  };
}

async function acceptTerms(token: string) {
  const pending = await client.legalPending(token);
  await pending.reduce(async (previous, doc) => {
    await previous;
    await client.acceptLegal(token, doc.kind, doc.version);
  }, Promise.resolve());
}

async function signIn(name: string) {
  const email = `${name}@example.test`;
  await server.registerMember(email);
  const browser = new ApiClient(server.origin, fetch);
  const { accessToken } = await browser.signIn({ email, password: 'correct horse battery' });
  await acceptTerms(accessToken);
  return accessToken;
}

async function publishTerms(version: string) {
  await client.adminPublishLegal(server.operatorToken, 'terms', {
    bodyPt: `Leia a ${version} versão das regras de uso.`,
    bodyEn: `Please read the updated terms of use, version ${version}.`,
    changeNote: 'Condições de acesso aos dados.',
  });
}

// Drop just the named request. All retries go through the loopback server.
function interruptOnce(path: string) {
  const live = globalThis.fetch;
  let interrupt = true;
  const unstable = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (interrupt && url.endsWith(path)) {
      interrupt = false;
      throw new TypeError('The connection was interrupted.');
    }
    return live(input, init);
  };
  globalThis.fetch = Object.assign(unstable, { preconnect: live.preconnect });
  return () => { globalThis.fetch = live; };
}

describe('024/T-007, 024/FR-006 customer recovery and privacy', () => {
  beforeEach(async () => {
    const { LocaleChoice } = await import('@x-nurse/i18n');
    const { default: FormatLocale } = await import('./format');
    server.clearBrowserCookies();
    server.connectBrowser();
    localStorage.setItem(LocaleChoice.storageKey, 'pt');
    FormatLocale.set('pt');
  });

  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    process.env.VITE_GOOGLE_CLIENT_ID = clientId;
    process.env.VITE_GOOGLE_GIS_URL = gisUrl;
    googleBrowser();
    await server.start('google');
    client = new ApiClient(server.origin, fetch);
    await client.signInWithGoogle({ idToken: 'appointment-test-credential', timeZone: 'UTC' });
    await publishTerms('primeira');
    server.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    Object.entries(saved).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
    delete window.google;
    await server.stop();
  });

  test('003/FR-024 Google sign-in waits for the latest terms before returning', async () => {
    const browser = new ApiClient(server.origin, fetch);
    await browser.signIn({ email: 'member@example.test', password });
    await browser.signOut();
    const restore = interruptOnce('/v1/app/legal/pending');
    const page = await mount('/entrar?retorno=%2Fagenda');
    try {
      await page.click(gisButton);
      await page.text(/Não conseguimos conferir os termos agora/u);
      expect(page.host.querySelectorAll('[data-testid="empty-protocols"]')).toHaveLength(0);
      await page.button('Tentar de novo');
      await page.text(/Leia a primeira versão/u);
      await page.act(() => publishTerms('segunda'));
      const agree = '[data-testid="legal-gate"] input[type="checkbox"]';
      await page.click(agree);
      await page.button('Aceitar e continuar');
      await page.text(/Leia a segunda versão/u);
      expect(page.host.textContent).not.toContain('Leia a primeira versão');
      const checkbox = await page.find(agree);
      if (!(checkbox instanceof HTMLInputElement)) throw new Error('Missing terms checkbox.');
      if (!checkbox.checked) await page.click(agree);
      await page.button('Aceitar e continuar');
      expect((await page.find('[data-testid="empty-protocols"]')).textContent)
        .toContain('Nenhum protocolo');
      expect(page.host.querySelectorAll('[data-testid="legal-gate"]')).toHaveLength(0);
      const session = await page.act(() => browser.session());
      expect(session.email).toBe('appointment-google@example.test');
    } finally {
      restore();
      await page.close();
    }
  });

  test('001/FR-025 a failed group feed is distinct from an empty day after retry', async () => {
    await signIn('feed-recovery');
    server.connectBrowser('refuse-reads');
    const page = await mount('/feed');
    try {
      await page.text(/Não foi possível carregar o feed/u);
      expect(page.host.querySelectorAll('[data-testid="feed-empty"]')).toHaveLength(0);
      server.connectBrowser();
      await page.button('Atualizar');
      expect((await page.find('[data-testid="feed-empty"]')).textContent)
        .toContain('Nada por aqui ainda');
      expect(page.host.textContent).not.toContain('Não foi possível carregar o feed');
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('003/FR-025 a withdrawn news item disappears after the service recovers', async () => {
    await signIn('news-reader');
    const entries = await client.adminEditorial(server.operatorToken, 'news');
    const [entry] = entries;
    if (!entry) throw new Error('Missing seeded news article.');
    expect(await client.publicEditorial('news')).toHaveLength(1);
    server.connectBrowser('refuse-reads');
    const unavailable = await mount('/noticias');
    try {
      await unavailable.text(/Não foi possível carregar as notícias/u);
      expect(unavailable.host.querySelectorAll('[data-testid="news-empty"]')).toHaveLength(0);
    } finally {
      server.connectBrowser();
      await unavailable.close();
    }
    await client.adminEditorialAction(server.operatorToken, 'news', entry.id, 'withdraw');
    const page = await mount('/noticias');
    try {
      expect((await page.find('[data-testid="news-empty"]')).textContent)
        .toContain('Nenhuma notícia publicada');
      expect(page.host.querySelectorAll('[data-testid="news-item"]')).toHaveLength(0);
    } finally {
      await page.close();
    }
  });

  test('001/FR-029 product comparison reports an unavailable household catalog', async () => {
    await signIn('comparison-recovery');
    server.connectBrowser('refuse-reads');
    const page = await mount('/comparar');
    try {
      await page.text(/Não foi possível carregar o catálogo/u);
      expect(page.host.querySelectorAll('[data-testid="compare-empty"]')).toHaveLength(0);
      expect(page.host.querySelectorAll('[role="combobox"]')).toHaveLength(0);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('012/FR-033 the spending summary uses the published exchange rate', async () => {
    const token = await signIn('exchange-spending');
    await client.adminSetManualRate(server.operatorToken, {
      rate: 5.25, reason: 'Cotação manual para o fechamento diário',
    });
    const order = await client.addOrder(token, {
      orderedOn: new Date().toISOString().slice(0, 10),
      items: [{
        productSlug: 'bpc-157', quantity: 2, contentMg: 5, costUsd: 12,
      }],
      notes: 'Pedido com câmbio',
    });
    const page = await mount('/pedidos');
    try {
      const note = await page.find('[data-testid="rate-note"]');
      expect(note.textContent).toContain('5,2500');
      const row = await page.find('[data-testid="order-row"]');
      const amount = (order.amountUsd * 5.25).toFixed(2).replace('.', ',');
      expect(row.textContent).toContain(amount);
      const spending = await page.act(() => client.spending(token));
      expect(spending.month.brl).toBe(order.amountUsd * 5.25);
      expect(spending.year.brl).toBe(spending.month.brl);
    } finally {
      await page.close();
    }
  });

  test('001/FR-004 the account joining a household sees only its own agenda', async () => {
    const owner = server.memberToken;
    await acceptTerms(owner);
    const member = await client.addMember(owner, { name: 'Sofia', role: 'dependent' });
    const invitation = await client.inviteMember(owner, member.id);
    const token = await signIn('new-family-member');
    const page = await mount(`/convite/${invitation.token}`);
    try {
      await page.text(/Ao aceitar, sua conta passa/u);
      await page.button('Aceitar convite');
      await page.text(/Nenhuma dose hoje/u);
      expect(page.host.querySelector('h1')?.textContent).toBe('Hoje');
      expect(page.host.textContent).not.toContain('BPC-157');
      await expect(client.members(token)).rejects.toMatchObject({
        status: 403, code: 'owner_only',
      });
      const family = await page.act(() => client.members(owner));
      expect(family.find((row) => row.id === member.id)?.name).toBe('Sofia');
    } finally {
      await page.close();
    }
  });

  test('001/FR-004 the inviting owner cannot take the dependent slot', async () => {
    const token = await signIn('owner-self-invite');
    const member = await client.addMember(token, { name: 'Júlia', role: 'dependent' });
    const invitation = await client.inviteMember(token, member.id);
    const page = await mount(`/convite/${invitation.token}`);
    try {
      await page.text(/Ao aceitar, sua conta passa/u);
      await page.button('Aceitar convite');
      await page.text(/Você já faz parte deste grupo/u);
      expect(page.host.querySelector('h1')?.textContent).toBe('Convite');
      expect(await page.act(() => client.members(token))).toHaveLength(2);
    } finally {
      await page.close();
    }
  });

  test('001/FR-004 joining another household never discards existing inventory', async () => {
    const owner = server.memberToken;
    await acceptTerms(owner);
    const member = await client.addMember(owner, { name: 'Mateus', role: 'dependent' });
    const invitation = await client.inviteMember(owner, member.id);
    const token = await signIn('member-with-data');
    const item = await client.addItem(token, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 5, needsReconstitution: false,
    });
    const page = await mount(`/convite/${invitation.token}`);
    try {
      await page.text(/Ao aceitar, sua conta passa/u);
      await page.button('Aceitar convite');
      await page.text(/Sua conta já tem estoque/u);
      expect(await page.act(() => client.inventory(token))).toMatchObject([{ id: item.id }]);
    } finally {
      await page.close();
    }
  });

  test('001/FR-002 invalid profile measurements are not saved', async () => {
    const token = await signIn('profile-retry');
    const before = await client.profile(token);
    const page = await mount('/perfil');
    try {
      await page.fill('[name="weightKg"]', '701');
      await page.button('Salvar perfil');
      expect((await page.find('[role="alert"]')).textContent).toContain('peso');
      expect(await page.act(() => client.profile(token))).toEqual(before);
      await page.fill('[name="weightKg"]', '72,5');
      await page.button('Salvar perfil');
      await page.text(/Perfil salvo/u);
      expect((await page.act(() => client.profile(token))).weightKg).toBe(72.5);
    } finally {
      await page.close();
    }
  });

  test('001/FR-004 failed household reads and empty member names cannot create rows', async () => {
    const token = await signIn('member-validation');
    server.connectBrowser('refuse-reads');
    const page = await mount('/grupo');
    try {
      await page.text(/Não foi possível concluir/u);
      server.connectBrowser();
      await page.fill('input[name="name"]', '   ');
      await page.click('input[name="role"] + [role="combobox"]');
      await page.click('[role="option"][data-value="dependent"]');
      await page.button('Adicionar membro');
      await page.text(/Revise o nome/u);
      expect(await page.act(() => client.members(token))).toHaveLength(1);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('012/FR-040 public protocols show dates and weekdays but no private notes', async () => {
    const token = await signIn('share-dates');
    const item = await client.addItem(token, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 5, needsReconstitution: false,
    });
    await client.openItem(token, item.id);
    const [protocol] = await client.protocols(token);
    if (!protocol) throw new Error('Expected the protocol created with the item.');
    await client.editProtocol(token, protocol.id, {
      itemId: item.id, doseMg: 0.5, frequency: '2_per_week', weekdays: [1, 3], times: ['08:00'],
    });
    await client.saveProtocolDetail(token, protocol.id, {
      description: 'Acompanhamento', notes: 'Informação reservada', plannedEnd: '2035-06-20',
    });
    const link = await client.shareProtocol(token, protocol.id);
    const path = `/p/protocolo/${link.token}`;
    server.connectBrowser('refuse-reads');
    const failure = await mount(path);
    try {
      await failure.find('[data-testid="public-protocol-missing"]');
      expect(failure.host.textContent).not.toContain('BPC-157');
    } finally {
      server.connectBrowser();
      await failure.close();
    }
    const publicView = await mount(path);
    try {
      await publicView.text(/Fim planejado/u);
      expect(publicView.host.textContent).toContain('20/06/2035');
      expect(publicView.host.textContent).toContain('segunda, quarta');
      expect(publicView.host.textContent).not.toContain('Informação reservada');
      expect(publicView.host.textContent).not.toContain('share-dates@example.test');
    } finally {
      await publicView.close();
    }
  });

  test('009/FR-008 no active stock keeps a proposal and schedule uncommitted', async () => {
    const token = await signIn('empty-stock');
    const proposal = await mount('/proposta');
    try {
      await proposal.fill('textarea[name="text"]', '500 mcg daily at 8am');
      await proposal.button('Propor');
      await proposal.text(/A proposta precisa de um item em uso no estoque/u);
      expect(proposal.host.textContent).not.toContain('Confirmar proposta');
      await proposal.button('Ir para o estoque');
      await proposal.text(/Adicionar item/u);
      expect(proposal.host.querySelector('h1')?.textContent).toBe('Estoque');
    } finally {
      await proposal.close();
    }
    await client.addItem(token, {
      productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 5, needsReconstitution: false,
    });
    const initial = await client.protocols(token);
    const schedule = await mount('/agenda');
    try {
      await schedule.text(/BPC-157/u);
      await schedule.button('Novo protocolo');
      expect((await schedule.find('[data-testid="no-item-in-use"]')).textContent)
        .toContain('Abra ou reconstitua um item');
      expect(await schedule.act(() => client.protocols(token))).toEqual(initial);
    } finally {
      await schedule.close();
    }
  });

  test('009/FR-008 a failed weight read never looks like an empty chart', async () => {
    const token = await signIn('progress-empty');
    server.connectBrowser('refuse-reads');
    const failed = await mount('/progresso');
    try {
      await failed.text(/Não foi possível concluir/u);
      expect(failed.host.querySelectorAll('[data-testid="progress-empty"]')).toHaveLength(0);
    } finally {
      server.connectBrowser();
      await failed.close();
    }
    const empty = await mount('/progresso');
    try {
      expect((await empty.find('[data-testid="progress-empty"]')).textContent)
        .toContain('Salve o primeiro peso');
      expect(empty.host.querySelectorAll('[data-testid="record-row"]')).toHaveLength(0);
    } finally {
      await empty.close();
    }
    const { memberId } = await client.progress(token);
    const day = new Date().toISOString().slice(0, 10);
    await client.saveWeight(token, day, { memberId, weightKg: 71.5 });
    const chart = await mount('/progresso');
    try {
      await chart.text(/Salve pesos em dias diferentes/u);
      expect(chart.host.querySelectorAll('[data-testid="record-row"]')).toHaveLength(1);
      const compare = await chart.find('[data-testid="compare-open"]');
      expect(compare.hasAttribute('disabled')).toBe(true);
      await chart.click('[aria-label^="Anexar foto em"]');
      await chart.click('input[name="angle"] + [role="combobox"]');
      await chart.click('[role="option"][data-value="front"]');
      const file = await chart.find('input[name="file"]');
      if (!(file instanceof HTMLInputElement)) throw new Error('Missing photo control.');
      expect(file.required).toBe(true);
      expect(file.files?.length).toBe(0);
      const savedProgress = await chart.act(() => client.progress(token));
      expect(savedProgress.records).toMatchObject([{ weightKg: 71.5, photos: [] }]);
    } finally {
      await chart.close();
    }
  });

  test('023/FR-014 denying the camera keeps a consented consultation unrecorded', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    await client.consentOperatorAttendance(server.operatorToken, id);
    const camera = spyOn(navigator.mediaDevices, 'getUserMedia');
    camera.mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
    const page = await mount(`/atendimento/${id}`);
    try {
      await page.text(/A conexão direta não abriu/u);
      expect(camera).toHaveBeenCalled();
      await page.button('Consentir gravação');
      await page.until(async () => {
        const view = await client.readAttendance(accessToken, id);
        return view.patientConsent && view.professionalConsent;
      }, 'Missing recording consent.');
      await page.button('Gravar');
      await page.text(/A gravação espera a conexão das duas partes/u);
      expect((await page.act(() => client.readAttendance(accessToken, id))).recordingStored)
        .toBe(false);
    } finally {
      camera.mockRestore();
      await page.close();
    }
  });

  test('023/FR-014 another patient cannot discover open consultations', async () => {
    const token = await signIn('other-patient');
    const page = await mount('/atendimento');
    try {
      await page.text(/Nenhum atendimento aberto/u);
      expect(page.host.querySelectorAll('a[href^="/atendimento/"]')).toHaveLength(0);
      await expect(client.readAttendance(token, server.attendanceId))
        .rejects.toMatchObject({ status: 404 });
    } finally {
      await page.close();
    }
  });

  test('021/FR-024 a recovered professional view honors a subsequent revocation', async () => {
    const page = await openProfessional(server.professionalEmail);
    try {
      const person = `[data-testid="person-${server.grantId}"]`;
      await page.click(person);
      await page.find('[data-testid="section-range"]');
      server.connectBrowser('refuse-reads');
      await page.button('Plan');
      await page.text(/Could not open this part|Não foi possível abrir esta parte/u);
      expect(page.host.querySelectorAll('[data-testid^="granted-"]')).toHaveLength(0);
      server.connectBrowser();
      await page.button('Try again');
      await page.find('[data-testid="section-range"]');
      await page.act(() => client.endGrant(server.memberToken, server.grantId));
      await page.button('Daily check-in');
      const gone = await page.find('[data-testid="access-gone"]');
      expect(gone.textContent).toMatch(/Ask the person for a new invitation|Peça à pessoa um novo convite/u);
      expect(page.host.querySelectorAll('[data-testid^="granted-"]')).toHaveLength(0);
      expect(page.host.textContent).not.toMatch(/Start attendance|Iniciar atendimento/u);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('002/FR-028 an interrupted recovery request can be retried safely', async () => {
    const email = 'recovery-retry@example.test';
    await server.registerMember(email);
    const restore = interruptOnce('/v1/app/auth/forgot-password');
    const page = await mount('/esqueci-a-senha');
    try {
      await page.fill('[name="email"]', email);
      await page.button('Enviar link');
      await page.text(/Não foi possível enviar o link/u);
      expect(page.host.textContent).not.toContain('Verifique seu e-mail');
      await page.button('Enviar link');
      await page.text(/Verifique seu e-mail/u);
    } finally {
      restore();
      await page.close();
    }
    const link = /recuperar-senha#([\w-]+)/u.exec(server.latestMailText())?.[1];
    if (!link) throw new Error('Missing reset URL.');
    window.history.replaceState(null, '', `/recuperar-senha#${link}`);
    const reset = await mount('/recuperar-senha');
    try {
      await reset.fill('[name="password"]', shortPassword);
      await reset.button('Alterar senha');
      await reset.text(/A senha precisa ter de 12 a 128 caracteres/u);
      expect(window.location.hash).toBe('');
      expect((await reset.act(() => client.signIn({ email, password }))).email).toBe(email);
    } finally {
      await reset.close();
      window.history.replaceState(null, '', '/');
    }
  });

  test('018/FR-001 session lookup failures do not claim there are no active sessions', async () => {
    const token = await signIn('session-probe');
    await client.saveLanguage(token, { language: 'en' });
    localStorage.setItem('xn_language', 'en');
    const browser = new ApiClient(server.origin, fetch);
    const restore = interruptOnce('/v1/app/auth/sessions');
    const page = await mount('/configuracoes');
    try {
      await page.text(/The session could not be ended/u);
      expect(page.host.textContent).not.toContain('No active sessions.');
      await page.fill('[name="currentPassword"]', password);
      await page.fill('[name="password"]', shortPassword);
      await page.button('Change password');
      await page.text(/The new password must have 12 to 128 characters/u);
      expect(await page.act(() => browser.listSessions(token))).toHaveLength(2);
    } finally {
      restore();
      await page.close();
    }
  });

  test('002/FR-027 short passwords are rejected on registration', async () => {
    server.connectBrowser('refuse-reads');
    const offline = await mount('/entrar');
    try {
      await offline.text(/Servidor indisponível/u);
      expect((await offline.find('[data-testid="system-status"]')).getAttribute('role'))
        .toBe('status');
    } finally {
      server.connectBrowser();
      await offline.close();
    }
    const email = 'registration-unaccepted@example.test';
    const page = await mount('/criar-conta');
    try {
      await page.fill('[name="email"]', email);
      await page.fill('[name="password"]', shortPassword);
      await page.click('input[type="checkbox"][required]');
      await page.button('Criar conta');
      await page.text(/A senha precisa ter de 12 a 128 caracteres/u);
      const search = await page.act(() => client.adminAccounts(server.operatorToken, email));
      expect(search.accounts).toEqual([]);
    } finally {
      await page.close();
    }
  });

  test('021/FR-022 an unavailable list does not imply nobody has access', async () => {
    const token = await signIn('access-recovery');
    await client.saveLanguage(token, { language: 'en' });
    localStorage.setItem('xn_language', 'en');
    server.connectBrowser('refuse-reads');
    const page = await mount('/nutricao/acessos');
    try {
      await page.text(/Could not open the list/u);
      expect(page.host.textContent).not.toContain('No professional can read your data now.');
      server.connectBrowser();
      await page.button('Try again');
      await page.text(/No professional can read your data now/u);
      expect(await page.act(() => client.nutritionGrants(token))).toEqual([]);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('021/FR-020 retrying the professional link does not disclose membership', async () => {
    const restore = interruptOnce('/v1/app/auth/forgot-password');
    const page = await mount('/profissional/esqueci-a-senha');
    try {
      await page.fill('[name="email"]', 'unregistered-professional@example.test');
      await page.button('Enviar link');
      await page.text(/Não foi possível enviar o link/u);
      expect(page.host.textContent).not.toContain('Verifique seu e-mail');
      await page.button('Enviar link');
      await page.text(/Verifique seu e-mail/u);
    } finally {
      restore();
      await page.close();
    }
  });

  test('016/FR-020 a team program reuses the original archived plan', async () => {
    const token = await signIn('restore-program');
    const [program] = await client.trainingPrograms(token);
    if (!program) throw new Error('No published team program.');
    const original = await client.startProgram(token, program.id);
    await client.archiveTrainerPlan(token, original.id);
    const page = await mount(`/treinos/programas/${program.id}`);
    try {
      expect((await page.find('[data-testid="program-used-before"]')).textContent)
        .toContain('volta com o seu histórico');
      await page.click('[data-testid="use-program"]:not([disabled])');
      await page.find('[data-testid="plan-summary"]');
      expect(await page.act(() => client.trainerPlans(token))).toMatchObject([
        { id: original.id, active: true, archivedAt: null },
      ]);
    } finally {
      await page.close();
    }
  });
});
