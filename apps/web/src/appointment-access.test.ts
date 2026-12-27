import {
  afterAll, beforeAll, describe, expect, mock, spyOn, test,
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

const password = 'correct horse battery';

async function onboardInvitedProfessional(email: string) {
  await client.signUp({ email, password, timeZone: 'UTC' });
  const confirm = /confirmar#([\w-]+)/u.exec(server.latestMailText())?.[1];
  if (!confirm) throw new Error('Missing customer confirmation link.');
  await client.confirm(confirm);
}

async function openProfessional(email: string) {
  const { LocaleChoice } = await import('@x-nurse/i18n');
  localStorage.setItem(LocaleChoice.storageKey, 'en');
  const page = await mount('/entrar');
  try {
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', password);
    await page.button('Entrar');
    await page.find('input[name="code"]');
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

describe('024/T-007, 024/FR-006 consultations and access controls', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    process.env.VITE_GOOGLE_CLIENT_ID = clientId;
    process.env.VITE_GOOGLE_GIS_URL = gisUrl;
    googleBrowser();
    await server.start('google');
    client = new ApiClient(server.origin, fetch);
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

  test('021/FR-021 a refused registration can be corrected and withdrawn', async () => {
    const email = 'professional-review@example.test';
    await client.adminInviteProfessional(server.operatorToken, {
      email, name: 'Ana Lopes', registration: '54321', kind: 'nutritionist', country: 'BR', authority: 'CRN',
    });
    expect(server.latestMailText()).toContain('/entrar');
    await onboardInvitedProfessional(email);
    const page = await openProfessional(email);
    try {
      const secret = (await page.find('[data-testid="totp-secret"]')).textContent;
      if (!secret) throw new Error('Missing enrollment secret.');
      await page.fill('input[name="code"]', LiveCoverageApi.totp(secret));
      server.connectBrowser('refuse-reads');
      await page.button('Verify');
      await page.text(/Could not open your area/u);
      expect(page.host.querySelectorAll('[data-testid^="person-"]')).toHaveLength(0);
      server.connectBrowser();
      await page.button('Try again');
      await page.text(/Under review/u);
      await page.text(/Nobody has confirmed your access yet/u);
      const list = () => page.act(() => client.adminProfessionals(server.operatorToken, 'pending'));
      const pending = (await list()).find((entry) => entry.email === email);
      if (!pending) throw new Error('Missing pending registration.');
      await page.act(() => client.adminDecideProfessional(server.operatorToken, pending.id, {
        status: 'refused', reason: 'Correct the registration number.',
      }));
      await page.button('Refresh list');
      await page.text(/Correct the registration number/u);
      await page.fill('input[name="registration"]', '   ');
      await page.button('Submit for review');
      await page.text(/Could not save. Check the fields/u);
      await page.fill('input[name="registration"]', '76124');
      await page.button('Submit for review');
      await page.text(/Under review/u);
      expect((await page.find('[data-testid="professional-registration"]')).textContent)
        .toContain('registration 76124');
      await page.button('Delete professional account');
      await page.fill('input[autocomplete="current-password"]', password);
      await page.button('Delete account');
      await page.find('input[name="email"]');
      expect((await list()).some((entry) => entry.email === email)).toBe(false);
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });

  test('018/FR-003 a concurrent revocation leaves the current session intact', async () => {
    const email = 'stale-session@example.test';
    await server.registerMember(email);
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken: token } = await browser.signIn({ email, password });
    await acceptTerms(token);
    const page = await mount('/configuracoes');
    try {
      await page.text(/This session/u);
      const row = [...page.host.querySelectorAll('li')].find((item) => (
        item.textContent?.includes('Last used') && !item.textContent.includes('This session')
      ));
      if (!row) throw new Error('Missing second sign-in.');
      await page.button('End', row);
      const dialog = await page.find('[role="dialog"]');
      const sessions = () => page.act(() => browser.listSessions(token));
      const other = (await sessions()).find((entry) => !entry.current);
      if (!other) throw new Error('Missing second active session.');
      await page.act(() => browser.session());
      await page.act(() => browser.endSession(token, other.id, { password }));
      await page.fill('[role="dialog"] input[name="password"]', password);
      await page.button('End', dialog);
      expect((await page.find('[role="dialog"] [role="alert"]')).textContent)
        .toBe('That session is no longer active.');
      expect(await sessions()).toMatchObject([{ current: true }]);
    } finally {
      await page.close();
    }
  });

  test('023/FR-015 a recording requires both consents and revocation closes access', async () => {
    const token = server.memberToken;
    const page = await openProfessional(server.professionalEmail);
    try {
      await page.fill('input[name="code"]', await server.professionalCode());
      await page.button('Verify');
      await page.click(`[data-testid="person-${server.grantId}"]`);
      await page.text(/Start attendance/u);
      await page.button('Start attendance');
      await page.text(/Patient address:/u);
      const address = [...page.host.querySelectorAll('p')]
        .find((node) => node.textContent?.startsWith('Patient address:'));
      const id = address?.textContent?.split('/atendimento/')[1];
      if (!id) throw new Error('Missing call address.');
      await page.until(async () => {
        const signals = await client.attendanceSignals(token, id);
        return signals.some((signal) => signal.kind === 'offer');
      }, 'No professional offer was sent.');
      await page.act(() => client.sendAttendanceSignal(token, id, 'answer', JSON.stringify({
        type: 'answer', sdp: 'v=0',
      })));
      await page.act(() => client.sendAttendanceSignal(token, id, 'ice', JSON.stringify({
        candidate: 'candidate:patient',
      })));
      await page.act(() => client.consentAttendance(token, id));
      await page.button('Record');
      await page.text(/Recording waits for both parties to agree/u);
      expect(await page.act(() => client.readAttendance(token, id))).toMatchObject({
        patientConsent: true, professionalConsent: false, recordingStored: false,
      });
      await page.button('Consent to recording');
      await page.until(
        async () => (await client.readAttendance(token, id)).professionalConsent,
        'Professional consent was not stored.',
      );
      await page.act(() => client.releaseAttendanceRecord(token, id));
      await page.text(/The patient released the record/u);
      await page.button('Record');
      await page.text(/Recording\./u);
      await page.button('Stop');
      await page.text(/Recording stored/u);
      expect((await page.act(() => client.readAttendance(token, id))).recordingStored).toBe(true);
      await page.act(() => client.endGrant(token, server.grantId));
      expect((await page.find('[data-testid="access-gone"]')).textContent)
        .toContain('Ask the person for a new invitation');
      await expect(client.readProfessionalAttendance(server.professionalToken, id))
        .rejects.toMatchObject({ status: 404 });
    } finally {
      await page.close();
    }
  });

  test('023/FR-014 a call outlives a failed poll and leaves none behind (XNU-437)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const call = `/v1/app/attendances/${server.attendanceId}/signals`;
    const live = globalThis.fetch;
    let reads = 0;
    let answer: (() => void) | undefined;
    let reply: (() => Promise<Response>) | undefined;
    globalThis.fetch = Object.assign((input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if ((init?.method ?? 'GET') !== 'GET' || !url.endsWith(call)) return live(input, init);
      reads += 1;
      return reply ? reply() : live(input, init);
    }, { preconnect: live.preconnect });
    try {
      const page = await mount(`/atendimento/${server.attendanceId}`);
      try {
        // The first read belongs to the opening of the call. The second one is a poll.
        await page.until(() => reads >= 2, 'The call did not start to poll.');
        reads = 0;
        reply = () => Promise.reject(new TypeError('Failed to fetch'));
        await page.until(() => reads >= 2, 'The call stopped polling after a failed read.');
        expect(page.host.textContent).not.toContain('A conexão direta não abriu');
        reply = () => new Promise((resolve) => {
          answer = () => resolve(Response.json({ code: 'not_found', fields: [] }, { status: 404 }));
        });
        await page.until(() => answer !== undefined, 'No poll was open.');
      } finally {
        await page.close();
      }
      reads = 0;
      answer?.();
      // A rejection that nobody handles fails this test while it waits.
      await FrontEndCoverage.pause(1_200);
      expect(reads).toBe(0);
    } finally {
      globalThis.fetch = live;
    }
  });

  test('023/FR-014 leaving during the opening of a call stops the camera and the opening (XNU-437)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const view = `/v1/app/attendances/${server.attendanceId}`;
    const live = globalThis.fetch;
    const stream = document.createElement('canvas').captureStream();
    const track = { stop: mock(() => {}) };
    const tracks = spyOn(stream, 'getTracks').mockReturnValue([track as unknown as MediaStreamTrack]);
    const camera = spyOn(navigator.mediaDevices, 'getUserMedia');
    const calls: string[] = [];
    let held: Promise<void> | undefined;
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes(view)) {
        calls.push(url.slice(url.indexOf(view) + view.length));
        await held;
      }
      return live(input, init);
    }, { preconnect: live.preconnect });
    try {
      // The camera prompt is still open when the page is left.
      const prompt = Promise.withResolvers<MediaStream>();
      camera.mockReturnValueOnce(prompt.promise);
      const early = await mount(`/atendimento/${server.attendanceId}`);
      await early.until(() => camera.mock.calls.length === 1, 'The call did not ask for the camera.');
      await early.close();
      expect(track.stop).not.toHaveBeenCalled();
      calls.length = 0;
      prompt.resolve(stream);
      await FrontEndCoverage.pause(300);
      expect(track.stop).toHaveBeenCalledTimes(1);
      expect(calls).toEqual([]);

      // The first read of the attendance is still open when the page is left.
      const read = Promise.withResolvers<void>();
      held = read.promise;
      camera.mockResolvedValueOnce(stream);
      const late = await mount(`/atendimento/${server.attendanceId}`);
      await late.until(() => calls.filter((call) => call === '').length >= 2, 'No first read was open.');
      await late.close();
      expect(track.stop).toHaveBeenCalledTimes(2);
      calls.length = 0;
      read.resolve();
      await FrontEndCoverage.pause(300);
      expect(calls).toEqual([]);
    } finally {
      globalThis.fetch = live;
      camera.mockRestore();
      tracks.mockRestore();
    }
  });

  test('002/FR-029 Google reauthentication authorizes each sensitive action separately', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const credentials = { idToken: 'appointment-test-credential', timeZone: 'UTC' };
    await client.signInWithGoogle(credentials);
    const session = await browser.signInWithGoogle(credentials);
    const token = session.accessToken;
    await acceptTerms(token);
    const page = await mount('/configuracoes');
    const confirm = `[role="dialog"] ${gisButton}`;
    const urls = spyOn(URL, 'createObjectURL');
    try {
      await page.text(/This session/u);
      expect(await page.act(() => client.me(token))).toMatchObject({
        hasPassword: false, googleLinked: true,
      });
      await page.fill('[name="nextEmail"]', 'future-address@example.test');
      await page.click(gisButton);
      await page.text(/Enviamos um link para o e-mail novo/u);
      expect(server.latestMailText()).toContain('/confirmar-email#');
      expect((await page.act(() => client.me(token))).email).toBe(session.email);
      await page.button('Exportar dados');
      await page.click(confirm);
      await page.text(/Exportação baixada/u);
      const blob = urls.mock.calls[0]?.[0];
      if (!(blob instanceof Blob)) throw new Error('Missing Google-approved group export.');
      const snapshot: unknown = JSON.parse(await blob.text());
      expect(snapshot).toMatchObject({
        records: { group: expect.arrayContaining([expect.any(Object)]) },
      });
      const other = [...page.host.querySelectorAll('li')].find((item) => (
        item.textContent?.includes('Last used') && !item.textContent.includes('This session')
      ));
      if (!other) throw new Error('Missing second Google session.');
      await page.button('End', other);
      await page.click(confirm);
      await page.until(() => !other.isConnected, 'Ended Google session is still listed.');
      expect(await page.act(() => browser.listSessions(token))).toMatchObject([{ current: true }]);
      await page.button('End all sessions');
      await page.click(confirm);
      await page.find('input[name="email"]');
      await expect(browser.session()).rejects.toMatchObject({ status: 401 });
    } finally {
      urls.mockRestore();
      await page.close();
    }
    await browser.signInWithGoogle(credentials);
    const settings = await mount('/configuracoes');
    try {
      await settings.text(/This session/u);
      await settings.button('Encerrar conta');
      await settings.click(confirm);
      await settings.find('input[name="email"]');
      const search = await settings.act(
        () => client.adminAccounts(server.operatorToken, session.email),
      );
      expect(search.accounts).toEqual([]);
    } finally {
      await settings.close();
    }
  });
});
