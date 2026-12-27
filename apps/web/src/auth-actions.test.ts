import {
  afterAll, beforeAll, beforeEach, describe, expect, test,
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

const credentials = { email: 'member@example.test', password: 'correct horse battery' };
const gisUrl = 'data:text/javascript,void%200';
const clientId = 'test-google-client';
const gisButton = '[data-testid="gis"]';
const saved = {
  BASE_URL: process.env.BASE_URL,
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
          button.onclick = () => callback({ credential: 'invalid-test-credential' });
          parent.append(button);
        },
      },
    },
  };
}

function openLink(path: string, text = server.latestMailText()) {
  const link = text.split(`${path}#`)[1]?.match(/^[\w-]+/u)?.[0];
  if (!link) throw new Error(`Missing ${path} link in the test mailbox.`);
  window.history.replaceState(null, '', `${path}#${link}`);
  return mount(path);
}

async function signInNewMember(email: string) {
  await server.registerMember(email);
  const { accessToken } = await client.signIn({ ...credentials, email });
  const pending = await client.legalPending(accessToken);
  await pending.reduce(async (previous, doc) => {
    await previous;
    await client.acceptLegal(accessToken, doc.kind, doc.version);
  }, Promise.resolve());
  return accessToken;
}

async function useEnglishLocale(accessToken?: string) {
  const { LocaleChoice } = await import('@x-nurse/i18n');
  if (accessToken) await client.saveLanguage(accessToken, { language: 'en' });
  localStorage.setItem(LocaleChoice.storageKey, 'en');
}

async function clearCookieSession(): Promise<void> {
  try {
    const probe = await client.session();
    if (probe.email) {
      await client.signOut();
    }
  } catch {
    // CSRF may have rotated in the React client while this harness client stayed stale.
  } finally {
    server.clearBrowserCookies();
  }
}

describe('024/T-007 024/FR-006 account actions against the live API', () => {
  beforeEach(async () => {
    const { LocaleChoice } = await import('@x-nurse/i18n');
    localStorage.setItem(LocaleChoice.storageKey, 'pt');
  });

  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    process.env.BASE_URL = '/';
    process.env.VITE_GOOGLE_CLIENT_ID = clientId;
    process.env.VITE_GOOGLE_GIS_URL = gisUrl;
    await server.start();
    server.connectBrowser();
    client = new ApiClient(server.origin, fetch);
  }, 300_000);

  afterAll(async () => {
    Object.entries(saved).forEach(([key, value]) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
    delete window.google;
    document.querySelector(`script[src="${gisUrl}"]`)?.remove();
    window.history.replaceState(null, '', '/');
    await server.stop();
  });

  test('001/FR-001 Google login exposes a failed script and refuses an invalid SDK credential', async () => {
    const missing = await mount('/entrar');
    try {
      await missing.find('input[name="email"]');
      const script = document.querySelector(`script[src="${gisUrl}"]`);
      if (!script) throw new Error('Google login did not request the configured browser script.');
      await missing.act(async () => { script.dispatchEvent(new Event('error')); });
      await missing.text(/Não foi possível entrar com o Google/u);
      expect(missing.host.querySelector(gisButton)).toBeNull();
    } finally {
      await missing.close();
    }
    const login = await mount('/entrar');
    try {
      await login.find('input[name="email"]');
      googleBrowser();
      await login.act(async () => {
        document.querySelector(`script[src="${gisUrl}"]`)?.dispatchEvent(new Event('load'));
      });
      await login.click(gisButton);
      await login.text(/Não foi possível entrar com o Google/u);
      expect(login.host.querySelector('input[name="password"]')).not.toBeNull();
    } finally {
      await login.close();
    }
  }, 60_000);

  test('002/FR-020 a payout within the limit reduces the balance and clears the amount', async () => {
    await server.seedAvailableCommission();
    const token = server.memberToken;
    const before = await client.myAffiliate(token);
    if (!before) throw new Error('Missing the seeded affiliate.');
    const page = await mount('/indicar');
    try {
      const selector = 'input[inputmode="decimal"]';
      await page.fill(selector, '0,99');
      expect(page.host.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled).toBe(true);
      await page.fill(selector, '1,25');
      await page.button('Pedir saque');
      await page.text(/Saque solicitado/u);
      expect((await page.input(selector)).value).toBe('');
      const after = await page.act(() => client.myAffiliate(token));
      expect(after?.availableCents).toBe(before.availableCents - 125);
      expect(after?.payouts).toHaveLength(before.payouts.length + 1);
      if (!after) throw new Error('Affiliate disappeared after payout.');
      await page.act(() => client.requestPayout(token, after.availableCents));
      await page.fill(selector, '1,00');
      await page.button('Pedir saque');
      await page.text(/O valor passa do saldo disponível/u);
      expect((await page.act(() => client.myAffiliate(token)))?.availableCents).toBe(0);
    } finally {
      await page.close();
    }
  }, 60_000);

  test('021/FR-022 a patient narrows, renews and ends access, then cancels another invitation', async () => {
    await client.grantedSection(server.professionalToken, server.grantId, 'diary');
    const page = await mount('/nutricao/acessos');
    const grants = () => client.nutritionGrants(server.memberToken);
    try {
      const card = await page.find(`[data-testid="grant-${server.grantId}"]`);
      const history = await page.find('[data-testid="grant-history"] li');
      expect(history.textContent).toContain('Clara Lima · Diary and target');
      const diary = `[data-testid="grant-section-${server.grantId}-diary"]`;
      await page.button('Change parts', card);
      await page.click(diary);
      await page.button('Cancel', card);
      await page.button('Change parts', card);
      expect((await page.input(diary)).checked).toBe(true);
      await page.click(diary);
      await page.button('Save parts', card);
      await page.text(/Parts updated/u);
      expect(await page.act(grants)).toMatchObject([{ state: 'active', sections: ['plan', 'record'] }]);
      await page.find('[aria-label="Open parts"] li:last-child:nth-child(2)');
      await page.button('Renew');
      await page.text(/Period renewed from today/u);
      await page.button('End access');
      await page.button('End access', await page.find('[role="dialog"]'));
      await page.text(/Access ended/u);
      expect((await page.act(grants)).some((grant) => grant.state === 'active')).toBe(false);
      await page.click('[data-testid="grant-create"]');
      await page.text(/Cancel invitation/u);
      await page.button('Cancel invitation');
      await page.button('Cancel invitation', await page.find('[role="dialog"]'));
      await page.text(/Invitation canceled/u);
      expect((await page.act(grants)).some((grant) => grant.state === 'invited')).toBe(false);
    } finally {
      await page.close();
    }
  }, 60_000);

  test('021/FR-023 invited professional enrolls and needs both approval and patient confirmation', async () => {
    const email = 'new-professional@example.test';
    const registration = {
      name: 'Ana Lopes',
      registration: '54321',
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      council: 'CRN',
      region: 'BR',
    };
    await client.adminInviteProfessional(server.operatorToken, { email, ...registration });
    expect(server.latestMailText()).toContain('/entrar');
    await client.signUp({ email, password: credentials.password, timeZone: 'UTC' });
    const confirm = /confirmar#([\w-]+)/u.exec(server.latestMailText())?.[1];
    if (!confirm) throw new Error('Missing confirmation link.');
    await client.confirm(confirm);
    let memberJarForUi = server.snapshotBrowserCookies();
    const memberJar = memberJarForUi;
    const professionalSession = await client.signIn({
      email, password: credentials.password,
    });
    const pendingLegal = await client.legalPending(professionalSession.accessToken);
    await pendingLegal.reduce(async (previous, doc) => {
      await previous;
      await client.acceptLegal(professionalSession.accessToken, doc.kind, doc.version);
    }, Promise.resolve());
    // LocaleView remounts on account language; set en before UI sign-in or acceptGrant loses state.
    await useEnglishLocale(professionalSession.accessToken);
    server.restoreBrowserCookies(memberJar);
    const patient = await mount('/nutricao/acessos');
    const path = '/profissional/convite';
    let inviteToken = '';
    try {
      await patient.click('[data-testid="invite-section-plan"]');
      await patient.click('[data-testid="grant-create"]');
      const invitation = await patient.input('[data-testid="grant-link"] input');
      await patient.button('Copy');
      await patient.text(/Copied/u);
      const url = new URL(await navigator.clipboard.readText());
      expect(url.href).toBe(invitation.value);
      expect(url.pathname).toBe(path);
      inviteToken = url.hash.slice(1);
      expect(inviteToken.length).toBeGreaterThan(10);
      window.history.replaceState(null, '', path + url.hash);
      const invited = await patient.act(() => client.nutritionGrants(server.memberToken));
      expect(invited.some((grant) => grant.state === 'invited')).toBe(true);
      memberJarForUi = server.snapshotBrowserCookies();
    } finally {
      await clearCookieSession();
      await patient.close();
    }
    sessionStorage.setItem('xn-grant-invitation', inviteToken);
    const professional = await mount('/entrar?retorno=%2Fprofissional%2Fconvite');
    try {
      await professional.find('input[name="email"]');
      await professional.fill('input[name="email"]', email);
      await professional.fill('input[name="password"]', credentials.password);
      await professional.button('Entrar');
      await professional.text(/Accept invitation/u);
      await professional.button('Accept invitation');
      await professional.text(/Your registration is not approved yet/u);
      const pending = await professional.act(() => client.adminProfessionals(server.operatorToken, 'pending'));
      const record = pending.find((entry) => entry.email === email);
      if (!record) throw new Error('Missing pending professional.');
      await professional.act(() => client.adminDecideProfessional(server.operatorToken, record.id, {
        status: 'approved', checked: registration,
      }));
      await professional.button('Try to accept again');
      await professional.text(/Invitation accepted/u);
      const grants = await professional.act(() => client.nutritionGrants(server.memberToken));
      expect(grants.find((grant) => grant.professional?.registration === '54321')?.state).toBe('accepted');
    } finally {
      await professional.close();
    }
    server.restoreBrowserCookies(memberJarForUi);
    const confirmation = await mount('/nutricao/acessos');
    try {
      await confirmation.text(/registration 54321/u);
      await confirmation.button('Confirm access');
      await confirmation.text(/Access of Ana Lopes confirmed/u);
      const grants = await confirmation.act(() => client.nutritionGrants(server.memberToken));
      expect(grants.find((grant) => grant.professional?.registration === '54321'))
        .toMatchObject({ state: 'active', sections: ['diary', 'plan'] });
    } finally {
      await confirmation.close();
    }
  }, 60_000);

  test('001/FR-037 referral activation rejects duplicate codes and copies the saved link', async () => {
    const token = await signInNewMember('referral-owner@example.test');
    const page = await mount('/indicar');
    try {
      const input = 'form input[maxlength="32"]';
      await page.fill(input, 'coverage-aff');
      await page.button('Ativar código');
      await page.text(/Esse código já é de outra pessoa/u);
      expect(await page.act(() => client.myAffiliate(token))).toBeNull();
      await page.fill(input, 'new-referral');
      await page.button('Ativar código');
      await page.text(/Código ativado/u);
      const affiliate = await page.act(() => client.myAffiliate(token));
      if (!affiliate) throw new Error('Activation did not persist the referral code.');
      expect(affiliate.link).toContain('new-referral');
      await page.button('Copiar link');
      await page.text(/Copiado/u);
      expect(await navigator.clipboard.readText()).toBe(affiliate.link);
    } finally {
      await page.close();
    }
  }, 60_000);

  test('002/FR-029, 005/AC-006.2 the new password reopens a protected page after ending sessions', async () => {
    const token = await signInNewMember('change-password@example.test');
    await useEnglishLocale(token);
    const page = await mount('/configuracoes');
    const strong = 'unique password for settings';
    const current = 'input[name="currentPassword"]';
    const next = 'input[name="password"]';
    try {
      await page.text(/This session/u);
      await page.fill(current, 'incorrect test password');
      await page.fill(next, strong);
      await page.button('Change password');
      await page.text(/A senha atual está incorreta/u);
      await page.fill(current, credentials.password);
      await page.fill(next, 'qwerty123456');
      await page.button('Change password');
      await page.text(/Esta senha é muito comum/u);
      await page.fill(next, strong);
      await page.button('Change password');
      await page.text(/Senha alterada. As outras sessões foram encerradas/u);
      expect((await page.input(next)).value).toBe('');
      expect(await page.act(() => client.listSessions(token))).toHaveLength(1);
      await page.button('End all sessions');
      const dialog = await page.find('[role="dialog"]');
      await page.fill('[role="dialog"] input[name="password"]', strong);
      await page.button('End', dialog);
      await page.find('input[name="email"]');
      expect(page.host.textContent).toContain('Esqueci minha senha');
    } finally {
      await page.close();
    }

    const back = await mount('/indicar');
    try {
      await back.fill('input[name="email"]', 'change-password@example.test');
      expect(localStorage.getItem('xn_retorno')).toBe('/indicar');
      await back.fill('input[name="password"]', strong);
      await back.button('Entrar');
      await back.text(/Ative seu código de convite/u);
      expect(localStorage.getItem('xn_retorno')).toBeNull();
    } finally {
      await back.close();
    }
  }, 60_000);

  test('002/FR-030 a reset link changes the password and cannot be used twice', async () => {
    const email = 'recover-member@example.test';
    await server.registerMember(email);
    await client.forgotPassword({ email });
    const mail = server.latestMailText();
    const page = await openLink('/recuperar-senha', mail);
    const strong = 'unique password after recovery';
    try {
      expect(window.location.hash).toBe('');
      await page.fill('input[name="password"]', 'qwerty123456');
      await page.button('Alterar senha');
      await page.text(/Esta senha é muito comum/u);
      await page.fill('input[name="password"]', strong);
      await page.button('Alterar senha');
      await page.text(/Suas sessões anteriores terminaram/u);
      expect(page.host.querySelector('form')).toBeNull();
    } finally {
      await page.close();
    }
    const replay = await openLink('/recuperar-senha', mail);
    try {
      await replay.fill('input[name="password"]', credentials.password);
      await replay.button('Alterar senha');
      await replay.text(/Link inválido ou expirado/u);
      const session = await replay.act(() => client.signIn({ email, password: strong }));
      expect((await replay.act(() => client.me(session.accessToken))).email).toBe(email);
    } finally {
      await replay.close();
    }
  }, 60_000);

  test('001/AC-038.3 a dependent can save personal routine windows and restore the group defaults', async () => {
    const owner = server.memberToken;
    const member = await client.addMember(owner, { name: 'Theo', role: 'dependent' });
    const invitation = await client.inviteMember(owner, member.id);
    const token = await signInNewMember('window-member@example.test');
    await client.acceptInvitation(token, invitation.token);
    const group = await client.windows(owner);
    const page = await mount('/configuracoes');
    try {
      await page.text(/Estas são as janelas do grupo/u);
      const name = '[aria-label="Nome da janela 1"]';
      await page.fill(name, 'Rotina pessoal');
      await page.click('[data-testid="save-windows"]');
      await page.text(/Suas janelas foram salvas/u);
      const savedWindows = await page.act(() => client.windows(token));
      expect(savedWindows.own).toBe(true);
      expect(savedWindows.windows[0]?.name).toBe('Rotina pessoal');
      expect(await page.act(() => client.windows(owner))).toEqual(group);
      await page.button('Voltar às janelas do grupo');
      await page.text(/Você voltou a usar as janelas do grupo/u);
      expect(await page.act(() => client.windows(token))).toEqual(group);
      const [first] = group.windows;
      if (!first) throw new Error('Missing the inherited routine window.');
      expect((await page.input(name)).value).toBe(first.name);
    } finally {
      await page.close();
    }
    const restricted = await mount('/indicar');
    try {
      await restricted.text(/Só o dono da conta participa do programa de indicação/u);
      expect(restricted.host.querySelector('[data-testid="referral-link"]')).toBeNull();
      expect(restricted.host.querySelector('[data-testid="referral-numbers"]')).toBeNull();
    } finally {
      await restricted.close();
    }
    await useEnglishLocale(token);
    const access = await mount('/nutricao/acessos');
    try {
      await access.text(/No professional can see your data/u);
      expect(await access.act(() => client.nutritionGrants(token))).toEqual([]);
    } finally {
      await access.close();
    }
  }, 60_000);

  test('003/FR-013 a support link previews the named member and needs explicit confirmation', async () => {
    const { operatorToken } = server;
    const email = 'deletion-owner@example.test';
    const token = await server.registerMember(email);
    const member = await client.addMember(token, { name: 'Lia', role: 'dependent' });
    const { accounts } = await client.adminAccounts(operatorToken, email);
    const owner = accounts.find((entry) => entry.email === email);
    if (!owner) throw new Error('Missing owner in account search.');
    const deletion = await client.adminRequestDeletion(operatorToken, owner.id, 'Pedido de exclusão de membro', member.id);
    expect(deletion.mailSent).toBe(true);
    const currentState = async () => (await client.adminDeletions(operatorToken))
      .find((request) => request.id === deletion.request.id)?.state;
    const mail = server.latestMailText();
    const page = await openLink('/confirmar-exclusao', mail);
    try {
      await page.text(/Excluir membro Lia/u);
      expect(window.location.hash).toBe('');
      expect(await page.act(currentState)).toBe('pending_confirmation');
      await page.button('Confirmar exclusão de Lia');
      await page.text(/Pedido confirmado/u);
      expect(await page.act(currentState)).toBe('confirmed');
    } finally {
      await page.close();
    }
    const replay = await openLink('/confirmar-exclusao', mail);
    try {
      await replay.button('Confirmar exclusão da conta');
      await replay.text(/Link inválido ou expirado/u);
      expect(await replay.act(currentState)).toBe('confirmed');
    } finally {
      await replay.close();
    }
  }, 60_000);

  test('001/FR-049 closing an isolated test account requires the correct password', async () => {
    const email = 'settings-close@example.test';
    const token = await signInNewMember(email);
    await useEnglishLocale(token);
    const page = await mount('/configuracoes');
    try {
      await page.text(/This session/u);
      await page.button('Close account');
      const field = 'input[name="closePassword"]';
      await page.fill(field, 'wrong test password');
      await page.button('Delete the account');
      await page.text(/A senha atual está incorreta/u);
      expect((await page.act(() => client.me(token))).email).toBe(email);
      await page.fill(field, credentials.password);
      await page.button('Delete the account');
      await page.find('input[name="email"]');
      const search = await page.act(() => client.adminAccounts(server.operatorToken, email));
      expect(search.accounts).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60_000);

  test('002/FR-029 a Google-only member cannot authorize changes with a rejected credential', async () => {
    await client.signIn(credentials);
    await server.seedGoogleOnlyMember();
    googleBrowser();
    await useEnglishLocale(server.memberToken);
    const page = await mount('/configuracoes');
    try {
      await page.find(gisButton);
      expect(page.host.querySelector('[name="emailPassword"]')).toBeNull();
      await page.fill('[name="nextEmail"]', 'other@example.test');
      await page.click(gisButton);
      await page.text(/A senha atual está incorreta/u);
      expect((await page.act(() => client.me(server.memberToken))).email).toBe(credentials.email);
      await page.button('End all sessions');
      const dialog = await page.find('[role="dialog"]');
      await page.click(`[role="dialog"] ${gisButton}`);
      await page.text(/The current password is incorrect/u);
      expect(dialog.textContent).toContain('The current password is incorrect.');
      await page.button('Back', dialog);
      const other = [...page.host.querySelectorAll('li')].find((item) => (
        item.textContent?.includes('Last used') && !item.textContent.includes('This session')
      ));
      if (!other) throw new Error('Missing the second browser session.');
      await page.button('End', other);
      await page.click(`[role="dialog"] ${gisButton}`);
      await page.text(/The current password is incorrect/u);
      expect(other.isConnected).toBe(true);
      expect(await page.act(() => client.listSessions(server.memberToken))).toHaveLength(2);
    } finally {
      await page.close();
    }

    const refuseAction = async (label: string) => {
      const settings = await mount('/configuracoes');
      try {
        await settings.find(gisButton);
        await settings.button(label);
        const dialog = await settings.find('[role="dialog"]');
        await settings.click(`[role="dialog"] ${gisButton}`);
        await settings.text(/A senha atual está incorreta/u);
        expect(dialog.isConnected).toBe(true);
        expect(settings.host.textContent).not.toContain('Exportação baixada');
      } finally {
        await settings.close();
      }
    };
    await refuseAction('Export data');
    await refuseAction('Close account');
    expect(await client.me(server.memberToken)).toMatchObject({
      email: credentials.email, googleLinked: true, hasPassword: false,
    });
  }, 60_000);
});
