import {
  afterAll, beforeAll, beforeEach, describe, expect, mock, spyOn, test,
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

async function useEnglishLocale(accessToken?: string) {
  const { LocaleChoice } = await import('@x-nurse/i18n');
  const { default: FormatLocale } = await import('./format');
  if (accessToken) await client.saveLanguage(accessToken, { language: 'en' });
  localStorage.setItem(LocaleChoice.storageKey, 'en');
  FormatLocale.set('en');
}

const gisUrl = 'data:text/javascript,void%200';
const clientId = 'test-google-client';
const gisButton = '[data-testid="gis"]';
type HeldRequest = {
  input: RequestInfo | URL;
  init?: RequestInit;
  resolve: (response: Response | PromiseLike<Response>) => void;
};
type HeldResolver = (response: Response) => void;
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
          expect(options).toMatchObject({ width: 320, text: 'continue_with' });
          expect(['en', 'pt-BR']).toContain(options.locale);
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

async function onboardInvitedProfessional(email: string) {
  await client.signUp({ email, password, timeZone: 'UTC' });
  const confirm = /confirmar#([\w-]+)/u.exec(server.latestMailText())?.[1];
  if (!confirm) throw new Error('Missing customer confirmation link.');
  await client.confirm(confirm);
  const { accessToken } = await client.signIn({ email, password });
  await acceptTerms(accessToken);
}

async function openPatients() {
  return mount('/pacientes');
}

async function press(
  page: Awaited<ReturnType<typeof mount>>,
  ...labels: string[]
): Promise<void> {
  const [head, ...rest] = labels;
  if (!head) throw new Error('Unavailable button');
  try {
    await page.button(head);
  } catch {
    await press(page, ...rest);
  }
}

async function signInAtEntrar(email: string) {
  // start() leaves the seed member cookies in the jar (032/FR-002). A signed-in
  // restore would fetch that account language and overwrite the English choice.
  server.clearBrowserCookies();
  server.connectBrowser();
  await useEnglishLocale();
  const page = await mount('/entrar');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.until(
    () => [...page.host.querySelectorAll('button')]
      .some((node) => node.textContent?.trim() === 'Sign in'),
    'Sign-in form stayed in Portuguese.',
  );
  await page.button('Sign in');
  await page.act(async () => { await FrontEndCoverage.pause(400); });
  return page;
}

async function openProfessionalPatients(email: string) {
  const login = await signInAtEntrar(email);
  const patients = login.host.querySelector('a[href="/pacientes"]');
  if (patients instanceof HTMLElement) {
    await login.act(async () => { patients.click(); });
    await login.find('a[href^="/pacientes/"]');
    return login;
  }
  const jar = server.snapshotBrowserCookies();
  await login.close();
  server.restoreBrowserCookies(jar);
  const page = await openPatients();
  await page.find('a[href^="/pacientes/"]');
  return page;
}

async function openProfessionalRegistration(email: string) {
  const login = await signInAtEntrar(email);
  const jar = server.snapshotBrowserCookies();
  await login.close();
  server.restoreBrowserCookies(jar);
  const page = await openPatients();
  await page.find('[data-testid="professional-registration"]');
  return page;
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

  beforeEach(async () => {
    const { LocaleChoice } = await import('@x-nurse/i18n');
    const { default: FormatLocale } = await import('./format');
    server.clearBrowserCookies();
    server.connectBrowser();
    localStorage.setItem(LocaleChoice.storageKey, 'pt');
    FormatLocale.set('pt');
  });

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
    const page = await openProfessionalRegistration(email);
    try {
      await page.text(/Under review|Em análise|Em revisão/u);
      expect(page.host.querySelectorAll('[data-testid^="person-"]')).toHaveLength(0);
      const list = () => page.act(() => client.adminProfessionals(server.operatorToken, 'pending'));
      const pending = (await list()).find((entry) => entry.email === email);
      if (!pending) throw new Error('Missing pending registration.');
      await page.act(() => client.adminDecideProfessional(server.operatorToken, pending.id, {
        status: 'refused', reason: 'Correct the registration number.',
      }));
      await press(page, 'Refresh list', 'Atualizar lista');
      await page.text(/Correct the registration number|Corrija o número do registro/u);
      await page.fill('input[name="registration"]', '   ');
      await press(page, 'Submit for review', 'Enviar para revisão');
      await page.text(/Could not save. Check the fields|Não foi possível salvar/u);
      await page.fill('input[name="registration"]', '76124');
      await press(page, 'Submit for review', 'Enviar para revisão');
      await page.text(/Under review|Em análise|Em revisão/u);
      expect((await page.find('[data-testid="professional-registration"]')).textContent)
        .toMatch(/registration 76124|cadastro 76124/u);
      await press(page, 'Delete professional account', 'Excluir conta profissional');
      await page.fill('input[autocomplete="current-password"]', password);
      await press(page, 'Delete account', 'Excluir conta');
      await page.until(
        async () => !(await list()).some((entry) => entry.email === email),
        'Professional still listed after deletion.',
      );
    } finally {
      await page.close();
    }
  }, 60_000);

  test('018/FR-003 a concurrent revocation leaves the current session intact', async () => {
    const email = 'stale-session@example.test';
    await server.registerMember(email);
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken: token } = await browser.signIn({ email, password });
    await acceptTerms(token);
    await useEnglishLocale(token);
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
    const page = await openProfessionalPatients(server.professionalEmail);
    try {
      const person = await page.find(`a[href="/pacientes/${server.grantId}"]`);
      await page.act(async () => { person.click(); });
      await page.text(/Start attendance|Iniciar atendimento/u);
      try {
        await page.button('Start attendance');
      } catch {
        await page.button('Iniciar atendimento');
      }
      await page.text(/Patient address|Endereço do paciente/u);
      const address = [...page.host.querySelectorAll('p')]
        .find((node) => /Patient address|Endereço do paciente/u.test(node.textContent ?? ''));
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
      await press(page, 'Record', 'Gravar');
      await page.text(/Recording waits for both parties to agree|A gravação espera o sim das duas partes/u);
      expect(await page.act(() => client.readAttendance(token, id))).toMatchObject({
        patientConsent: true, professionalConsent: false, recordingStored: false,
      });
      await press(page, 'Consent to recording', 'Consentir gravação');
      await page.until(
        async () => (await client.readAttendance(token, id)).professionalConsent,
        'Professional consent was not stored.',
      );
      await page.act(() => client.releaseAttendanceRecord(token, id));
      await page.text(/The patient released the record|O paciente liberou o registro/u);
      await press(page, 'Record', 'Gravar');
      await page.text(/Recording\.|Gravando\./u);
      await press(page, 'Stop', 'Parar');
      await page.text(/Recording stored|Gravação guardada/u);
      expect((await page.act(() => client.readAttendance(token, id))).recordingStored).toBe(true);
      await page.act(() => client.endGrant(token, server.grantId));
      expect((await page.find('[data-testid="access-gone"]')).textContent)
        .toMatch(/Ask the person for a new invitation|Peça à pessoa um novo convite/u);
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

  test('009/FR-008, AC-008.1 a refused attendance action shows its failure and stays retryable (XNU-440)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    const base = `/v1/app/attendances/${id}`;
    const live = globalThis.fetch;
    const refused = {
      consent: false, release: false, recording: false, deletion: false,
    };
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? 'GET';
      const unavailable = () => Response.json({ code: 'unavailable', fields: [] }, { status: 503 });
      if (method === 'POST' && url.endsWith(`${base}/consent`) && !refused.consent) {
        refused.consent = true;
        return unavailable();
      }
      if (method === 'POST' && url.endsWith(`${base}/release`) && !refused.release) {
        refused.release = true;
        return unavailable();
      }
      if (method === 'POST' && url.endsWith(`${base}/recording`) && !refused.recording) {
        refused.recording = true;
        return unavailable();
      }
      if (method === 'DELETE' && url.endsWith(`${base}/recording`) && !refused.deletion) {
        refused.deletion = true;
        return unavailable();
      }
      return live(input, init);
    }, { preconnect: live.preconnect });
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        // Consent: the refusal is announced and never claims success; a retry records it.
        await page.text(/Consent to recording|Consentir gravação/u);
        await press(page, 'Consent to recording', 'Consentir gravação');
        const consentAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(consentAlert.textContent)
          .toMatch(/The consent was not recorded|O consentimento não foi registrado/u);
        await press(page, 'Consent to recording', 'Consentir gravação');
        await page.until(
          () => page.host.querySelector('[data-testid="attendance-action-error"]') === null,
          'The consent failure stayed on screen after the retry.',
        );

        // Release: same contract on the patient action.
        await press(page, 'Release record', 'Liberar registro');
        const releaseAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(releaseAlert.textContent)
          .toMatch(/The release was not recorded|A liberação não foi registrada/u);
        await press(page, 'Release record', 'Liberar registro');
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.recordReleased;
        }, 'The release was not stored after the retry.');
        await page.until(
          () => page.host.querySelector('[data-testid="attendance-action-error"]') === null,
          'The release failure stayed on screen after the retry.',
        );

        // Both consents open the recording; a refused store keeps the take for another try.
        await page.act(() => client.consentOperatorAttendance(server.operatorToken, id));
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        const saveAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(saveAlert.textContent)
          .toMatch(/The recording was not stored|A gravação não foi guardada/u);
        const refusedStore = await page.act(() => browser.readAttendance(accessToken, id));
        expect(refusedStore.recordingStored).toBe(false);
        await press(page, 'Store again', 'Guardar de novo');
        await page.text(/Recording stored|Gravação guardada/u);
        const retriedStore = await page.act(() => browser.readAttendance(accessToken, id));
        expect(retriedStore.recordingStored).toBe(true);

        // Delete: the refusal keeps the stored recording and announces itself.
        const deleteAlert = await (async () => {
          await press(page, 'Delete recording', 'Apagar gravação');
          return page.find('[data-testid="attendance-action-error"]');
        })();
        expect(deleteAlert.textContent)
          .toMatch(/The recording was not deleted|A gravação não foi apagada/u);
        const keptAfterRefusal = await page.act(() => browser.readAttendance(accessToken, id));
        expect(keptAfterRefusal.recordingStored).toBe(true);
        await press(page, 'Delete recording', 'Apagar gravação');
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return !view.recordingStored;
        }, 'The recording was not deleted after the retry.');
        await page.until(
          () => page.host.querySelector('[data-testid="attendance-action-error"]') === null,
          'The delete failure stayed on screen after the retry.',
        );
      } finally {
        await page.close();
      }
    } finally {
      globalThis.fetch = live;
    }
  });

  test('009/FR-008 the latest attempt of an action still owns its state and a late failure announces itself (XNU-440, XNU-568)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    const base = `/v1/app/attendances/${id}`;
    const live = globalThis.fetch;
    const held = new Map<string, HeldRequest>();
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? 'GET';
      if (method === 'POST' && url.endsWith(`${base}/consent`)) {
        return new Promise<Response>((resolve) => { held.set('consent', { input, init, resolve }); });
      }
      if (method === 'POST' && url.endsWith(`${base}/release`)) {
        return new Promise<Response>((resolve) => { held.set('release', { input, init, resolve }); });
      }
      return live(input, init);
    }, { preconnect: live.preconnect });
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    const button = (...labels: string[]) => {
      const target = findButton(...labels);
      if (!target) throw new Error(`Missing button ${labels.join(' / ')}`);
      return target;
    };
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await press(page, 'Consent to recording', 'Consentir gravação');
        await page.until(
          () => findButton('Consent to recording', 'Consentir gravação')?.disabled === true,
          'The consent button stayed enabled while its request was open.',
        );
        expect(button('Release record', 'Liberar registro').disabled).toBe(false);

        // A second action stays clickable and its later success must stand.
        await press(page, 'Release record', 'Liberar registro');
        await page.until(
          () => findButton('Release record', 'Liberar registro')?.disabled === true,
          'The release button stayed enabled while its request was open.',
        );
        const release = held.get('release');
        if (!release) throw new Error('The release request was not held.');
        release.resolve(live(release.input, release.init));
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.recordReleased;
        }, 'The release was not stored.');
        await page.until(
          () => page.host.querySelector('[data-testid="attendance-action-error"]') === null,
          'The release left a failure on screen.',
        );

        // The older consent failure arrives now. The release success stands, and
        // the consent failure still announces itself: one attempt sequence per
        // action, so a late failure of another action is never silent
        // (009/FR-008, XNU-568).
        held.get('consent')?.resolve(Response.json({ code: 'unavailable', fields: [] }, { status: 503 }));
        const lateConsentAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(lateConsentAlert.textContent)
          .toMatch(/The consent was not recorded|O consentimento não foi registrado/u);
        const view = await page.act(() => browser.readAttendance(accessToken, id));
        expect(view.recordReleased).toBe(true);
        expect(button('Consent to recording', 'Consentir gravação').disabled).toBe(false);
        expect(button('Release record', 'Liberar registro').disabled).toBe(false);
      } finally {
        await page.close();
      }
    } finally {
      globalThis.fetch = live;
    }
  });

  test('009/FR-008 a take cannot start while its store is open and a refused store stays retryable (XNU-440)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    const base = `/v1/app/attendances/${id}`;
    await browser.consentAttendance(accessToken, id);
    await client.consentOperatorAttendance(server.operatorToken, id);
    const live = globalThis.fetch;
    const held = new Map<string, HeldResolver>();
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if ((init?.method ?? 'GET') === 'POST'
        && url.endsWith(`${base}/recording`)
        && !held.has('recording')) {
        return new Promise<Response>((resolve) => { held.set('recording', resolve); });
      }
      return live(input, init);
    }, { preconnect: live.preconnect });
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    const button = (...labels: string[]) => {
      const target = findButton(...labels);
      if (!target) throw new Error(`Missing button ${labels.join(' / ')}`);
      return target;
    };
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        await page.until(
          () => findButton('Record', 'Gravar')?.disabled === true,
          'A new take could start while its store was still open.',
        );
        // Gravar now locks during FileReader, before the store request begins.
        await page.until(
          () => held.has('recording'),
          'The recording store did not start.',
        );
        held.get('recording')?.(Response.json({ code: 'unavailable', fields: [] }, { status: 503 }));
        const saveAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(saveAlert.textContent)
          .toMatch(/The recording was not stored|A gravação não foi guardada/u);
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: false });
        await press(page, 'Store again', 'Guardar de novo');
        await page.text(/Recording stored|Gravação guardada/u);
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: true });
        expect(button('Record', 'Gravar').disabled).toBe(false);
      } finally {
        await page.close();
      }
    } finally {
      globalThis.fetch = live;
    }
  });

  test('009/FR-008 a repeated Gravar keeps one recorder and one stored take (XNU-440 review)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    await browser.consentAttendance(accessToken, id);
    await client.consentOperatorAttendance(server.operatorToken, id);
    // Count recorder constructions so the regression proves a single instance.
    const RealRecorder = globalThis.MediaRecorder;
    let created = 0;
    const CountingRecorder = function CountingRecorder(
      this: unknown,
      stream: MediaStream,
      options?: MediaRecorderOptions,
    ) {
      created += 1;
      return new RealRecorder(stream, options);
    } as unknown as typeof MediaRecorder;
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true, writable: true, value: CountingRecorder,
    });
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        expect(findButton('Stop', 'Parar')?.disabled).toBe(true);
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await page.until(
          () => findButton('Record', 'Gravar')?.disabled === true,
          'Gravar stayed enabled during an active recording.',
        );
        expect(findButton('Stop', 'Parar')?.disabled).toBe(false);
        // A second activation is refused and can never orphan the active recorder.
        await page.act(async () => { findButton('Record', 'Gravar')?.click(); });
        expect(created).toBe(1);
        await press(page, 'Stop', 'Parar');
        await page.until(
          () => findButton('Stop', 'Parar')?.disabled === true,
          'Parar stayed enabled after the recording stopped.',
        );
        await page.text(/Recording stored|Gravação guardada/u);
        expect(created).toBe(1);
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: true });
        expect(findButton('Record', 'Gravar')?.disabled).toBe(false);
      } finally {
        await page.close();
      }
    } finally {
      Object.defineProperty(globalThis, 'MediaRecorder', {
        configurable: true, writable: true, value: RealRecorder,
      });
    }
  });

  test('009/FR-008 a Store again click during an open store never discards its success (XNU-440 review)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    const base = `/v1/app/attendances/${id}`;
    await browser.consentAttendance(accessToken, id);
    await client.consentOperatorAttendance(server.operatorToken, id);
    const live = globalThis.fetch;
    const held = new Map<string, HeldRequest>();
    let storePosts = 0;
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if ((init?.method ?? 'GET') === 'POST'
        && url.endsWith(`${base}/recording`)
        && !held.has('recording')) {
        storePosts += 1;
        return new Promise<Response>((resolve) => { held.set('recording', { input, init, resolve }); });
      }
      return live(input, init);
    }, { preconnect: live.preconnect });
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        await page.until(
          () => findButton('Store again', 'Guardar de novo')?.disabled === true,
          'Store again stayed enabled while its store was open.',
        );
        const heldStore = held.get('recording');
        if (!heldStore) throw new Error('The store request was not held.');
        // The refused mid-flight click must neither reach the API nor advance the attempt.
        await page.act(async () => { findButton('Store again', 'Guardar de novo')?.click(); });
        expect(storePosts).toBe(1);
        // The open store succeeds: its success stands and no resend runs.
        heldStore.resolve(live(heldStore.input, heldStore.init));
        await page.text(/Recording stored|Gravação guardada/u);
        expect(storePosts).toBe(1);
        expect(page.host.querySelector('[data-testid="attendance-action-error"]')).toBeNull();
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: true });
        expect(findButton('Record', 'Gravar')?.disabled).toBe(false);
      } finally {
        await page.close();
      }
    } finally {
      globalThis.fetch = live;
    }
  });

  test('009/FR-008 a new take cannot start while the stopped blob is still being read (XNU-440 review)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    await browser.consentAttendance(accessToken, id);
    await client.consentOperatorAttendance(server.operatorToken, id);
    const RealRecorder = globalThis.MediaRecorder;
    let created = 0;
    const CountingRecorder = function CountingRecorder(
      this: unknown,
      stream: MediaStream,
      options?: MediaRecorderOptions,
    ) {
      created += 1;
      return new RealRecorder(stream, options);
    } as unknown as typeof MediaRecorder;
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true, writable: true, value: CountingRecorder,
    });
    const originalRead = FileReader.prototype.readAsDataURL;
    let releaseRead: (() => void) | undefined;
    const read = spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function readAsDataURL(this: FileReader, blob: Blob) {
      releaseRead = () => { originalRead.call(this, blob); };
    });
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        await page.until(() => releaseRead !== undefined, 'The stopped blob was not read.');
        expect(findButton('Record', 'Gravar')?.disabled).toBe(true);
        // Even a synthetic click that bypasses the disabled control cannot create
        // a second recorder or let the older FileReader replace its take.
        await page.act(async () => { findButton('Record', 'Gravar')?.click(); });
        expect(created).toBe(1);
        releaseRead?.();
        await page.text(/Recording stored|Gravação guardada/u);
        expect(created).toBe(1);
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: true });
      } finally {
        await page.close();
      }
    } finally {
      read.mockRestore();
      Object.defineProperty(globalThis, 'MediaRecorder', {
        configurable: true, writable: true, value: RealRecorder,
      });
    }
  });

  test('009/FR-008 a failure that lands after another action still announces itself (XNU-568)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    // A fresh attendance keeps the consents and the released state deterministic.
    const seeded = await browser.readAttendance(accessToken, server.attendanceId);
    if (!seeded.patientAccountId) throw new Error('Missing patient account id.');
    const fresh = await client.createOperatorAttendance(
      server.operatorToken,
      seeded.patientAccountId,
      'kyc',
    );
    const { id } = fresh;
    const base = `/v1/app/attendances/${id}`;
    const live = globalThis.fetch;
    const held = new Map<string, HeldRequest>();
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? 'GET';
      if (method === 'POST' && url.endsWith(`${base}/consent`) && !held.has('consent')) {
        return new Promise<Response>((resolve) => { held.set('consent', { input, init, resolve }); });
      }
      if (method === 'POST' && url.endsWith(`${base}/release`)) {
        return new Promise<Response>((resolve) => { held.set('release', { input, init, resolve }); });
      }
      return live(input, init);
    }, { preconnect: live.preconnect });
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await press(page, 'Consent to recording', 'Consentir gravação');
        await page.until(() => held.has('consent'), 'The consent request was not held.');
        // Another action succeeds while the consent is open; its success stands
        // and must not swallow the late consent failure (009/FR-008, XNU-568).
        await press(page, 'Release record', 'Liberar registro');
        const heldRelease = held.get('release');
        if (!heldRelease) throw new Error('The release request was not held.');
        heldRelease.resolve(live(heldRelease.input, heldRelease.init));
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.recordReleased;
        }, 'The release was not stored.');
        held.get('consent')?.resolve(Response.json({ code: 'unavailable', fields: [] }, { status: 503 }));
        const consentAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(consentAlert.textContent)
          .toMatch(/The consent was not recorded|O consentimento não foi registrado/u);
        const failed = await page.act(() => browser.readAttendance(accessToken, id));
        expect(failed).toMatchObject({ recordReleased: true, patientConsent: false });
        // The announced failure is retryable.
        await press(page, 'Consent to recording', 'Consentir gravação');
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.patientConsent;
        }, 'The consent was not stored after the retry.');
        await page.until(
          () => page.host.querySelector('[data-testid="attendance-action-error"]') === null,
          'The consent failure stayed on screen after the retry.',
        );
      } finally {
        await page.close();
      }
    } finally {
      globalThis.fetch = live;
    }
  });

  test('009/FR-008 an unreadable take releases Record and announces that nothing was stored (XNU-568)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    // A fresh attendance starts with no recording, so a failed take has a
    // deterministic stored state to compare against.
    const seeded = await browser.readAttendance(accessToken, server.attendanceId);
    if (!seeded.patientAccountId) throw new Error('Missing patient account id.');
    const fresh = await client.createOperatorAttendance(
      server.operatorToken,
      seeded.patientAccountId,
      'kyc',
    );
    const { id } = fresh;
    await browser.consentAttendance(accessToken, id);
    await client.consentOperatorAttendance(server.operatorToken, id);
    const RealRecorder = globalThis.MediaRecorder;
    let created = 0;
    const CountingRecorder = function CountingRecorder(
      this: unknown,
      stream: MediaStream,
      options?: MediaRecorderOptions,
    ) {
      created += 1;
      return new RealRecorder(stream, options);
    } as unknown as typeof MediaRecorder;
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true, writable: true, value: CountingRecorder,
    });
    const failRead = spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(
      function readAsDataURL(this: FileReader) {
        this.dispatchEvent(new Event('error'));
      },
    );
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        const readAlert = await page.find('[data-testid="attendance-action-error"]');
        expect(readAlert.textContent)
          .toMatch(/The take could not be read|A gravação não pôde ser lida/u);
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: false });
        await page.until(
          () => findButton('Record', 'Gravar')?.disabled === false,
          'Record stayed locked after the unreadable take.',
        );
        expect(created).toBe(1);
        // With the reader back, a new take stores normally.
        failRead.mockRestore();
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        await page.text(/Recording stored|Gravação guardada/u);
        expect(await page.act(() => browser.readAttendance(accessToken, id)))
          .toMatchObject({ recordingStored: true });
      } finally {
        await page.close();
      }
    } finally {
      failRead.mockRestore();
      Object.defineProperty(globalThis, 'MediaRecorder', {
        configurable: true, writable: true, value: RealRecorder,
      });
    }
  });

  test('009/FR-008 delete cannot race a replacement store (XNU-440 review)', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const { accessToken } = await browser.signIn({ email: 'member@example.test', password });
    await acceptTerms(accessToken);
    const id = server.attendanceId;
    const base = `/v1/app/attendances/${id}`;
    await browser.consentAttendance(accessToken, id);
    await client.consentOperatorAttendance(server.operatorToken, id);
    const live = globalThis.fetch;
    const held = new Map<string, HeldRequest>();
    let storePosts = 0;
    let deleteCalls = 0;
    globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = init?.method ?? 'GET';
      if (method === 'POST' && url.endsWith(`${base}/recording`)) {
        storePosts += 1;
        if (storePosts === 2) {
          return new Promise<Response>((resolve) => { held.set('recording', { input, init, resolve }); });
        }
      }
      if (method === 'DELETE' && url.endsWith(`${base}/recording`)) deleteCalls += 1;
      return live(input, init);
    }, { preconnect: live.preconnect });
    const findButton = (...labels: string[]) => [...document.body.querySelectorAll('button')]
      .find((node) => labels.includes(node.textContent?.trim() ?? '')) as HTMLButtonElement | undefined;
    try {
      const page = await mount(`/atendimento/${id}`);
      try {
        await page.text(/Consent to recording|Consentir gravação/u);
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return view.professionalConsent && view.patientConsent;
        }, 'Both consents were not in force.');
        await page.act(async () => { await FrontEndCoverage.pause(2_500); });
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        await page.text(/Recording stored|Gravação guardada/u);

        // Keep the previous stored recording on screen, then hold its replacement.
        await press(page, 'Record', 'Gravar');
        await page.text(/Recording\.|Gravando\./u);
        await press(page, 'Stop', 'Parar');
        await page.until(() => held.has('recording'), 'The replacement store was not held.');
        expect(findButton('Delete recording', 'Apagar gravação')?.disabled).toBe(true);
        await page.act(async () => { findButton('Delete recording', 'Apagar gravação')?.click(); });
        expect(deleteCalls).toBe(0);

        const replacement = held.get('recording');
        if (!replacement) throw new Error('Missing held replacement.');
        replacement.resolve(live(replacement.input, replacement.init));
        await page.until(
          () => findButton('Delete recording', 'Apagar gravação')?.disabled === false,
          'Delete stayed disabled after the replacement store.',
        );
        await press(page, 'Delete recording', 'Apagar gravação');
        await page.until(async () => {
          const view = await page.act(() => browser.readAttendance(accessToken, id));
          return !view.recordingStored;
        }, 'The recording was not deleted after the replacement finished.');
        expect(deleteCalls).toBe(1);
      } finally {
        await page.close();
      }
    } finally {
      globalThis.fetch = live;
    }
  });

  test('002/FR-029 Google reauthentication authorizes each sensitive action separately', async () => {
    const browser = new ApiClient(server.origin, fetch);
    const credentials = { idToken: 'appointment-test-credential', timeZone: 'UTC' };
    await client.signInWithGoogle(credentials);
    const session = await browser.signInWithGoogle(credentials);
    const token = session.accessToken;
    await acceptTerms(token);
    await useEnglishLocale(token);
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
      await page.text(/We sent a link to the new email/u);
      expect(server.latestMailText()).toContain('/confirmar-email#');
      expect((await page.act(() => client.me(token))).email).toBe(session.email);
      await page.button('Export data');
      await page.click(confirm);
      await page.text(/Export downloaded/u);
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
    const reopened = await browser.signInWithGoogle(credentials);
    await useEnglishLocale(reopened.accessToken);
    const settings = await mount('/configuracoes');
    try {
      await settings.text(/This session/u);
      await settings.button('Close account');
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
