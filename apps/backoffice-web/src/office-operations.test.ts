import {
  afterAll, beforeAll, describe, expect, setSystemTime, test,
} from 'bun:test';
import {
  act, createElement, useEffect, type ReactElement, type ReactNode,
} from 'react';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { createMemoryRouter, RouterProvider, useParams } from 'react-router';
import { ApiClient } from '@x-nurse/contracts';
import acceptWrite from '../../../tools/test-coverage/office-write';
import PageStore from '../../site/src/lib/pages/page-store';
import StaticPages from '../../site/src/lib/pages/static-pages';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';
import { LanguageProvider } from './language';
import { OfficeSessionProvider, useOfficeSession } from './session';
import { AccountsPage } from './pages/accounts';
import { HarmControlAdminPage } from './pages/harm-control';
import { HealthRevealPanel } from './pages/health-reveal';
import { NutritionAdminPage } from './pages/nutrition';
import { JobsPage, RatesPage } from './pages/operations';
import { ProfessionalsPage } from './pages/professionals';
import { SitePagesPage } from './pages/site-pages';

const api = new LiveCoverageApi();
const client = new ApiClient('', (input, init) => fetch(input, init));
const id = (name: string) => `[data-testid="${name}"]`;
type Profile = { role?: 'super admin' | 'support'; token?: string | null };

function Operator({
  children, role = 'super admin', token = api.operatorToken,
}: Profile & { children?: ReactNode }) {
  const { session, start } = useOfficeSession();
  useEffect(() => {
    if (token === null) return;
    start({
      status: 'signed_in',
      token,
      email: 'root@example.test',
      roles: [role],
    });
  }, [role, start, token]);
  return token === null || session ? children : null;
}

function AttendanceDestination() {
  return createElement('output', null, useParams().id);
}

async function visit(
  path: string,
  page: ReactElement,
  exercise: (host: HTMLElement) => Promise<void>,
  profile?: Profile,
) {
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const router = createMemoryRouter([
    { path: '/atendimento/:id', element: createElement(AttendanceDestination) },
    { path: '*', element: page },
  ], { initialEntries: [path] });
  try {
    await act(async () => {
      root.render(createElement(LanguageProvider, null, createElement(
        OfficeSessionProvider,
        null,
        createElement(Operator, profile, createElement(RouterProvider, { router })),
      )));
    });
    await exercise(host);
  } finally {
    await act(async () => root.unmount());
    router.dispose();
    host.remove();
  }
}

function control(host: HTMLElement, selector: string): HTMLElement {
  const element = host.querySelector(selector);
  if (!(element instanceof HTMLElement)) throw new Error(`Missing control ${selector}`);
  return element;
}

function field(host: HTMLElement, selector: string) {
  const element = control(host, selector);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error(`Not a text field: ${selector}`);
  }
  return element;
}

async function enter(host: HTMLElement, selector: string, value: string) {
  await act(async () => FrontEndCoverage.writeField(field(host, selector), value));
}

async function findFood(host: HTMLElement, name: string) {
  await enter(host, 'input[type="search"]', name);
}

async function openFoodRow(host: HTMLElement) {
  if (host.querySelector('button[aria-label="Fechar linha"]')) return;
  await FrontEndCoverage.waitUntilSelector(host, act, 'button[aria-label="Abrir linha"]');
  const open = host.querySelector('button[aria-label="Abrir linha"]');
  if (!(open instanceof HTMLElement)) throw new Error('Missing the food row opener.');
  await act(async () => { open.click(); });
}

async function choose(item: Element | undefined, value: string) {
  if (!(item instanceof HTMLSelectElement)) throw new Error('Missing choice control');
  await act(async () => {
    const chosenControl = item;
    chosenControl.value = value;
    item.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  expect(item.value).toBe(value);
}

async function untilRemoved(
  host: HTMLElement,
  selector: string,
  start = Date.now(),
): Promise<void> {
  if (!host.querySelector(selector)) return;
  if (Date.now() - start >= 10000) throw new Error(`Still displayed: ${selector}`);
  await act(async () => FrontEndCoverage.pause(50));
  await untilRemoved(host, selector, start);
}

async function click(host: HTMLElement, selector: string) {
  const target = control(host, selector);
  expect(target.hasAttribute('disabled')).toBe(false);
  await act(async () => target.click());
}

async function press(host: HTMLElement, label: string) {
  const target = [...host.querySelectorAll('button')]
    .find((node) => node.textContent?.trim() === label);
  if (!target) throw new Error(`No button named ${label}`);
  expect(target.disabled).toBe(false);
  await act(async () => target.click());
}

const dialog = 'div[role="dialog"]';
const waitFor = (host: HTMLElement, selector: string) => (
  FrontEndCoverage.waitUntilSelector(host, act, selector, 10000)
);
const waitText = (host: HTMLElement, pattern: RegExp) => (
  FrontEndCoverage.waitUntilText(host, act, pattern, 10000)
);

// Send a stale bearer to the real server without ending the suite's operator session.
async function staleSession(exercise: () => Promise<void>) {
  const send = globalThis.fetch;
  const request = async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    headers.set('authorization', 'Bearer expired');
    return send(input, { ...init, headers });
  };
  try {
    globalThis.fetch = Object.assign(request, { preconnect: send.preconnect });
    await exercise();
  } finally {
    globalThis.fetch = send;
  }
}

// The expiration test freezes Date.now(). Keep waiting bounded by real event-loop turns.
async function untilPainted(ready: () => boolean, budget = 160): Promise<void> {
  if (ready()) return;
  if (budget === 0) throw new Error('No update after a clock change.');
  await act(async () => FrontEndCoverage.pause(25));
  await untilPainted(ready, budget - 1);
}

async function untilStored(
  ready: () => Promise<boolean>,
  message: string,
  start = Date.now(),
): Promise<void> {
  if (await ready()) return;
  if (Date.now() - start >= 5000) throw new Error(message);
  await act(async () => FrontEndCoverage.pause(20));
  await untilStored(ready, message, start);
}

async function complete(host: HTMLElement, values: string[]) {
  const inputs = [...host.querySelectorAll('input')];
  expect(inputs).toHaveLength(values.length);
  await inputs.reduce(async (previous, input, index) => {
    await previous;
    await act(async () => FrontEndCoverage.writeField(input, values[index] ?? ''));
  }, Promise.resolve());
}

describe('024/AC-006.2 audited backoffice actions on the isolated API', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => api.stop());

  test('023/FR-007 explicitly marks and unmarks a published stack', async () => {
    const read = async () => (await client.publicStacks()).find((one) => one.slug === 'base-diaria');
    expect((await read())?.controlStack).toBe(false);
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitFor(host, '[role="tab"]');
      await press(host, 'Stacks');
      await waitText(host, /Base diária/u);
      await staleSession(async () => {
        await press(host, 'Marcar controle');
        await acceptWrite();
        await waitText(host, /Não foi possível salvar/u);
      });
      expect((await read())?.controlStack).toBe(false);
      await press(host, 'Marcar controle');
      await acceptWrite();
      await waitText(host, /Tirar marca/u);
      expect((await read())?.controlStack).toBe(true);
      await press(host, 'Tirar marca');
      await acceptWrite();
      await waitText(host, /Marcar controle/u);
      expect((await read())?.controlStack).toBe(false);
    });
  });

  test('023/FR-008 saves only explicit context values and leaves missing mitigations blank', async () => {
    const contexts = () => client.adminHarmControl(api.operatorToken);
    const before = await contexts();
    await visit('/controle-de-danos/contextos', createElement(HarmControlAdminPage), async (host) => {
      await waitText(host, /Contextos gravados/u);
      await press(host, 'Gravar contexto');
      const form = control(host, 'form');
      await press(form, 'Gravar contexto');
      await acceptWrite();
      await waitText(host, /Revise o item/u);
      expect(await contexts()).toEqual(before);
      await choose(control(form, 'select'), 'bpc-157');
      await choose(form.querySelectorAll('select')[1], 'Colesterol');
      await act(async () => FrontEndCoverage.writeField(field(form, 'input'), 'Ciclo A'));
      const complaint = form.querySelectorAll('input')[1];
      if (!(complaint instanceof HTMLInputElement)) throw new Error('Missing complaint.');
      await act(async () => FrontEndCoverage.writeField(complaint, 'Queixa A'));
      await act(async () => FrontEndCoverage.writeField(field(form, 'textarea'), 'Registro A'));
      await choose(form.querySelectorAll('select')[2], 'female');
      await press(form, 'Gravar contexto');
      await acceptWrite();
      await untilStored(async () => (await contexts()).some((item) => (
        item.productSlug === 'bpc-157' && item.collateral === 'Colesterol' && item.mitigation === 'Registro A'
      )), 'The Colesterol context was not stored.');
      await untilStored(async () => {
        const select = form.querySelector('select');
        return select instanceof HTMLSelectElement && select.value === '';
      }, 'The context form stayed filled.');
      await waitText(host, /BPC-157/u);
      await waitText(host, /Colesterol/u);
      await waitText(host, /Registro A/u);
      expect(host.textContent).not.toContain('Revise o item');
      expect(field(form, 'input').value).toBe('');
      expect(form.querySelector('select')?.value).toBe('');
      const saved = (await contexts()).find((item) => (
        item.productSlug === 'bpc-157' && item.collateral === 'Colesterol' && item.mitigation === 'Registro A'
      ));
      expect(saved).toMatchObject({
        productSlug: 'bpc-157',
        cycle: 'Ciclo A',
        complaint: 'Queixa A',
        sex: 'female',
        mitigation: 'Registro A',
      });
      await choose(control(form, 'select'), 'tb-500');
      await choose(form.querySelectorAll('select')[1], 'Acne');
      await press(form, 'Gravar contexto');
      await acceptWrite();
      await untilStored(async () => (await contexts()).some((item) => (
        item.productSlug === 'tb-500' && item.collateral === 'Acne' && item.mitigation === null
      )), 'The Acne context was not stored.');
      await waitText(host, /TB-500/u);
      await waitText(host, /Acne/u);
      await waitText(host, /Sem mitigação gravada/u);
      const published = await client.publicHarmControl();
      expect(published.find((entry) => entry.productSlug === 'tb-500' && entry.collateral === 'Acne')).toMatchObject({
        productSlug: 'tb-500', cycle: null, complaint: null, sex: null, mitigation: null,
      });
    });
  });

  test('003/AC-019.1 reruns draft cleanup only after confirmation and lists the operator', async () => {
    const job = 'training-drafts';
    const read = async () => (
      (await client.adminJobs(api.operatorToken)).find((one) => one.job === job)
    );
    const before = await read();
    expect(before?.last).toBeNull();
    await visit('/rotinas', createElement(JobsPage), async (host) => {
      await waitFor(host, id('job-training-drafts'));
      const section = control(host, id('job-training-drafts'));
      await press(section, 'Executar agora');
      await press(control(document.body, dialog), 'Cancelar');
      expect(await read()).toEqual(before);
      await press(section, 'Executar agora');
      await press(control(document.body, dialog), 'Executar');
      await waitText(host, /Nova execução: concluída/u);
      const result = await read();
      expect(result?.recent).toHaveLength(1);
      expect(result?.last).toMatchObject({
        status: 'succeeded', affected: 0, failures: 0, triggeredByEmail: 'root@example.test',
      });
      expect(section.textContent).toContain('Última execução');
      expect(section.textContent).toContain('root@example.test');
    });
  });

  test('003/FR-019 FR-020 expired operators see no previous jobs or rates', async () => {
    const expired = { token: 'expired' };
    await visit('/rotinas', createElement(JobsPage), async (host) => {
      await waitFor(host, id('jobs-message'));
      expect(host.textContent).toContain('Sua sessão terminou');
      expect(host.querySelector(id('job-training-drafts'))).toBeNull();
    }, expired);
    await visit('/cambio', createElement(RatesPage), async (host) => {
      await waitFor(host, id('rates-message'));
      expect(host.textContent).toContain('Sua sessão terminou');
      expect(control(host, id('rate-current')).textContent).toContain('Nenhuma cotação registrada');
    }, expired);
  });

  test('003/FR-019 FR-020 a refused run and a refused rate never change history', async () => {
    const jobs = await client.adminJobs(api.operatorToken);
    const rates = await client.adminRates(api.operatorToken);
    await visit('/rotinas', createElement(JobsPage), async (host) => {
      await waitFor(host, id('job-training-drafts'));
      await press(control(host, id('job-training-drafts')), 'Executar agora');
      await staleSession(async () => {
        await press(control(document.body, dialog), 'Executar');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(await client.adminJobs(api.operatorToken)).toEqual(jobs);
    });
    await visit('/cambio', createElement(RatesPage), async (host) => {
      await waitText(host, /Nenhuma cotação registrada/u);
      await enter(host, 'form input', '5,31');
      await enter(host, 'form textarea', 'Cotação manual do fechamento.');
      await press(host, 'Registrar cotação');
      await staleSession(async () => {
        await press(control(document.body, dialog), 'Registrar');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(field(host, 'form input').value).toBe('5,31');
      expect(await client.adminRates(api.operatorToken)).toEqual(rates);
    });
  });

  test('025/FR-015 invitation resend replaces the old professional link and revocation invalidates both', async () => {
    const email = 'invite-resend@example.test';
    const invitePassword = 'correct horse battery';
    const entrarMail = () => {
      const text = api.latestMailText();
      if (!text.includes('/entrar')) throw new Error('Invitation had no customer sign-in link.');
      return text;
    };
    const signUpInvited = async () => {
      await client.signUp({ email, password: invitePassword, timeZone: 'UTC' });
      const confirm = /confirmar#([\w-]+)/u.exec(api.latestMailText())?.[1];
      if (!confirm) throw new Error('Invitation sign-up had no confirmation link.');
      await client.confirm(confirm);
    };
    await visit('/profissionais', createElement(ProfessionalsPage), async (host) => {
      const form = control(host, id('professional-invite'));
      await complete(form, [email, 'Ana Couto', 'BR', 'CRM', '45678']);
      await choose(control(form, 'select'), 'physician');
      await press(form, 'Enviar convite');
      await acceptWrite();
      await untilRemoved(form, 'button[type="submit"]:disabled');
      expect(field(form, 'input').value).toBe('');
      const first = entrarMail();
      await enter(form, 'input', email);
      await press(form, 'Reenviar convite');
      await acceptWrite();
      await untilRemoved(form, 'button[type="submit"]:disabled');
      const replacement = entrarMail();
      expect(replacement).toContain('/entrar');
      expect(replacement).not.toContain('/profissional/senha');
      expect(first).toContain('/entrar');
      await enter(form, 'input', email);
      await press(form, 'Revogar convite');
      await acceptWrite(true);
      await untilRemoved(form, 'button[type="submit"]:disabled');
      await FrontEndCoverage.waitUntilSettled(host, act);
      expect(host.querySelector('[role="alert"]')).toBeNull();
      await signUpInvited();
      const confirmation = api.latestMailText();
      expect(confirmation).toContain('confirmar#');
      const signed = await client.signIn({ email, password: invitePassword });
      await expect(client.professionalMe(signed.accessToken))
        .rejects.toMatchObject({ status: 404 });
      await enter(form, 'input', 'unregistered@example.test');
      await press(form, 'Reenviar convite');
      await acceptWrite();
      await waitText(host, /Esta conta não existe mais/u);
      expect(api.latestMailText()).toBe(confirmation);
    });
  });

  test('021/FR-021 professional review detects stale approvals and records the refusal reason', async () => {
    const email = 'review-credentials@example.test';
    const registration = {
      email, name: 'Elisa Prado', kind: 'nutritionist', country: 'BR', authority: 'CRN', registration: '99661',
    };
    await client.adminInviteProfessional(api.operatorToken, registration);
    expect(api.latestMailText()).toContain('/entrar');
    await client.signUp({
      email, password: 'correct horse battery', timeZone: 'UTC',
    });
    const setup = /confirmar#([\w-]+)/u.exec(api.latestMailText())?.[1];
    if (!setup) throw new Error('Missing confirmation.');
    await client.confirm(setup);
    const pending = await client.adminProfessionals(api.operatorToken, 'pending');
    const target = pending.find((one) => one.email === email);
    if (!target) throw new Error('Missing pending account.');
    const reason = 'Registro divergente no conselho profissional.';
    await visit('/profissionais', createElement(ProfessionalsPage), async (host) => {
      const row = id(`professional-row-${target.id}`);
      await waitFor(host, row);
      await click(host, row);
      const drawer = control(document.body, id('professional-detail'));
      await enter(drawer, 'textarea', reason);
      await press(drawer, 'Recusar');
      await acceptWrite(true);
      await waitText(drawer, /Registro recusado/u);
      expect(control(drawer, id('professional-state')).textContent).toBe('Recusado');
      expect(drawer.textContent).toContain(reason);
      await untilRemoved(host, row);
      const refused = await client.adminProfessionals(api.operatorToken, 'refused');
      const listed = refused.find((one) => one.id === target.id);
      if (!listed) throw new Error('Missing refusal.');
      expect(listed.reason).toBe(reason);
      await client.adminDecideProfessional(api.operatorToken, target.id, {
        status: 'approved', checked: listed,
      });
      await press(drawer, 'Aprovar');
      await acceptWrite();
      await waitText(drawer, /O registro ou a situação mudou/u);
      const approved = await client.adminProfessionals(api.operatorToken, 'approved');
      expect(approved.some((one) => one.id === target.id)).toBe(true);
    });
  });

  test('021/FR-020 professional review has no professional second factor', async () => {
    await visit('/profissionais', createElement(ProfessionalsPage), async (host) => {
      await choose(control(host, 'select:has(option[value="approved"])'), 'approved');
      await waitText(host, /nutri@example.test/u);
      const row = [...host.querySelectorAll('tr')].find((one) => one.textContent?.includes(api.professionalEmail));
      if (!row) throw new Error('Missing approved registration.');
      await act(async () => row.click());
      const drawer = control(document.body, id('professional-detail'));
      expect(drawer.textContent).not.toContain('Zerar segundo fator');
      expect(drawer.textContent).not.toContain('Segundo fator');
      const rows = await client.adminProfessionals(api.operatorToken, 'approved');
      expect(rows.find((one) => one.email === api.professionalEmail)?.secondFactor).toBe(false);
      expect((await client.professionalMe(api.professionalToken)).email)
        .toBe(api.professionalEmail);
    });
  });

  test('003/FR-011 023/FR-014 an account search opens a KYC session for only the chosen account', async () => {
    const email = 'member@example.test';
    const [target] = (await client.adminAccounts(api.operatorToken, email)).accounts;
    if (!target) throw new Error('Missing account for the attendance.');
    await visit('/contas', createElement(AccountsPage), async (host) => {
      await waitText(host, /member@example\.test/u);
      await enter(host, 'input[type="search"]', 'missing-account@example.test');
      await press(host, 'Buscar');
      await waitText(host, /0 contas para/u);
      expect(host.textContent).not.toContain(email);
      await enter(host, 'input[type="search"]', `  ${email}  `);
      await press(host, 'Buscar');
      await waitText(host, /1 conta para/u);
      await click(host, 'tr.cursor-pointer');
      const detail = control(host, id('account-detail'));
      await waitFor(detail, id('group-members'));
      expect(detail.textContent).toContain(target.email);
      await press(detail, 'Iniciar KYC');
      await acceptWrite();
      await waitFor(host, 'output');
      const destination = control(host, 'output').textContent;
      if (!destination) throw new Error('No attendance destination.');
      const session = await client.readOperatorAttendance(api.operatorToken, destination);
      expect(session).toMatchObject({ purpose: 'kyc', viewerRole: 'professional' });
      expect(session.patientAccountId).toBeUndefined();
      const patient = await client.readAttendance(api.memberToken, destination);
      expect(patient).toMatchObject({ id: destination, purpose: 'kyc', viewerRole: 'patient' });
    });
  });

  test('003/FR-013 FR-014 a refused support request sends no recovery link or deletion mail', async () => {
    await visit('/contas', createElement(AccountsPage), async (host) => {
      await waitText(host, /member@example\.test/u);
      await click(host, 'tr.cursor-pointer');
      const detail = control(host, id('account-detail'));
      await waitFor(detail, id('group-members'));
      const mail = api.latestMailText();
      await press(detail, 'Enviar recuperação de senha');
      await staleSession(async () => {
        await press(control(document.body, dialog), 'Enviar recuperação de senha');
        await waitText(detail, /Sua sessão terminou/u);
      });
      await press(detail, 'Pedir exclusão da conta');
      const confirm = control(document.body, dialog);
      await enter(confirm, 'textarea', 'Titular pediu revisão do cadastro no suporte.');
      await staleSession(async () => {
        await press(confirm, 'Registrar pedido');
        await waitFor(detail, id('account-support-notice'));
      });
      expect(control(detail, id('account-support-notice')).textContent).toContain('Sua sessão terminou');
      expect(await client.adminDeletions(api.operatorToken)).toHaveLength(0);
      expect(api.latestMailText()).toBe(mail);
    });
  });

  test('003/FR-012 an expired bearer cannot reveal a sealed item or extend the reveal duration', async () => {
    const token = api.operatorToken;
    const [target] = (await client.adminAccounts(token, 'member@example.test')).accounts;
    if (!target) throw new Error('Missing member account.');
    const accountId = target.id;
    const panel = (bearer: string) => createElement(HealthRevealPanel, {
      accountId, token: bearer, superAdmin: true,
    });
    const before = await client.adminAccountReveals(token, accountId);
    const masked = before.items.find((item) => !item.reveal);
    if (!masked) throw new Error('Expected at least one sealed field.');
    await visit('/contas', panel('expired'), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector('[data-testid^="reveal-item-"]')).toBeNull();
      expect(host.querySelector('select')).toBeNull();
    });
    await visit('/contas', panel(token), async (host) => {
      await waitFor(host, 'select');
      await choose(control(host, 'select'), before.revealMinutes === 60 ? '5' : '60');
      await staleSession(async () => {
        await press(host, 'Salvar duração');
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      await press(control(host, id(`reveal-item-${masked.itemId}`)), 'Revelar');
      const confirm = control(document.body, dialog);
      await enter(confirm, 'textarea', 'Titular solicitou conferência de cadastro.');
      await staleSession(async () => {
        await press(confirm, 'Revelar');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(host.querySelector(id('revealed-content'))).toBeNull();
      expect(await client.adminAccountReveals(token, accountId)).toEqual(before);
    });
  });

  test('003/AC-012.1 reopened panels do not show previously revealed fields until requested', async () => {
    const token = api.operatorToken;
    const [target] = (await client.adminAccounts(token, 'member@example.test')).accounts;
    if (!target) throw new Error('Missing member account.');
    const accountId = target.id;
    const panel = () => createElement(HealthRevealPanel, { accountId, token, superAdmin: true });
    const listing = await client.adminAccountReveals(token, accountId);
    const item = listing.items.find((one) => !one.reveal);
    if (!item) throw new Error('Missing sealed item.');
    const reveal = await client.adminReveal(token, accountId, {
      kind: item.kind, itemId: item.itemId, justification: 'Valor contestado pelo próprio titular.',
    });
    const details = await client.adminRevealContent(token, reveal.id);
    const fieldValue = details.fields.find((value) => value.value !== '')?.value;
    if (!fieldValue) throw new Error('Missing sealed value.');
    const row = id(`reveal-item-${item.itemId}`);
    const visible = id('revealed-content');
    await visit('/contas', panel(), async (host) => {
      await waitFor(host, row);
      expect(host.querySelector(visible)).toBeNull();
      await staleSession(async () => {
        await press(control(host, row), 'Ver');
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(host.querySelector(visible)).toBeNull();
    });
    await visit('/contas', panel(), async (host) => {
      await waitFor(host, row);
      expect(host.querySelector(visible)).toBeNull();
      await press(control(host, row), 'Ver');
      await waitFor(host, visible);
      expect(control(host, visible).textContent).toContain(fieldValue);
      expect(host.querySelectorAll(visible)).toHaveLength(1);
    });
    await visit('/contas', panel(), async (host) => {
      await waitFor(host, row);
      expect(host.querySelector(visible)).toBeNull();
      expect(control(host, row).textContent).toContain('Ver');
      const end = Date.parse(reveal.expiresAt);
      try {
        setSystemTime(end - 200);
        await press(control(host, row), 'Ver');
        await untilPainted(() => !!host.querySelector(visible));
        setSystemTime(end + 1);
        await untilPainted(() => !!host.textContent?.includes('A revelação expirou'));
        expect(host.querySelector(visible)).toBeNull();
        expect(control(host, row).querySelector('dd')).toBeNull();
        await untilPainted(() => !!control(host, row).querySelector('[aria-label^="Revelar "]'));
        await expect(client.adminRevealContent(token, reveal.id)).rejects.toMatchObject({
          code: 'reveal_expired',
        });
      } finally {
        setSystemTime();
      }
    });
  });

  test('008/T-124 an expired session cannot resolve an index dispute, then the editor retries', async () => {
    const food = await api.seedGlycemicConflict();
    const options = async () => (
      (await client.adminFoodProvenance(api.operatorToken, food)).glycemicOptions
    );
    await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await findFood(host, 'Arroz em revisão');
      await openFoodRow(host);
      const open = id(`provenance-${food}`);
      await waitFor(host, open);
      await click(host, open);
      await waitText(host, /As fontes divergem/u);
      const before = await options();
      expect(before).toHaveLength(3);
      const picked = before?.find((row) => row.source === 'Report 2');
      if (!picked) throw new Error('Missing second report');
      const choice = id(`glycemic-source-${picked.sourceKey}`);
      const row = control(host, choice);
      expect(row.textContent).toContain('Comunidade');
      expect(row.textContent).toContain(picked.sourceKey);
      expect(row.querySelector('time')?.dateTime).toBe(picked.importedAt!);
      await staleSession(async () => {
        await press(row, 'Confirmar 47');
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(await options()).toEqual(before);
      await press(row, 'Confirmar 47');
      await acceptWrite();
      await untilRemoved(host, id('nutrition-admin-error'));
      await untilPainted(() => !!control(host, choice).textContent?.includes('confirmado'));
      const saved = await options();
      expect(saved).toHaveLength(3);
      expect(saved?.filter((option) => option.confirmed)).toEqual([{
        ...picked, confirmed: true, selectable: false,
      }]);
      expect(saved?.some((option) => option.selectable)).toBe(false);
      const panel = control(host, id('glycemic-options'));
      expect(panel.querySelectorAll('button')).toHaveLength(0);
      expect(panel.textContent?.match(/não escolhida/gu)).toHaveLength(2);
    });
  });

  test('008/FR-016 a stale session leaves no new food and keeps the draft available for retry', async () => {
    const token = api.operatorToken;
    const page = () => createElement(NutritionAdminPage);
    await visit('/nutricao/alimentos', page(), async (host) => {
      await waitText(host, /Sua sessão terminou/u);
      expect(host.querySelector('[data-testid^="food-row-"]')).toBeNull();
    }, { token: 'expired' });
    const draft = 'Farinha de milho integral';
    const rows = () => client.adminNutritionFoods(token);
    const before = await rows();
    await visit('/nutricao/alimentos', page(), async (host) => {
      await waitFor(host, '[data-testid^="food-row-"]');
      await press(host, 'Novo alimento');
      await enter(host, id('create-name-pt'), draft);
      await choose(control(host, id('create-category')), 'Outros');
      await choose(control(host, id('create-serving-unit')), 'g');
      await enter(host, id('create-serving-size'), '100');
      await enter(host, id('create-nutrient-calories'), '170');
      await enter(host, id('create-nutrient-protein'), '10');
      await enter(host, id('create-nutrient-carbohydrate'), '10');
      await enter(host, id('create-nutrient-fat'), '10');
      await staleSession(async () => {
        await click(host, id('create-submit'));
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(field(host, id('create-name-pt')).value).toBe(draft);
      expect(await rows()).toEqual(before);
      await click(host, id('create-submit'));
      await acceptWrite();
      await untilRemoved(host, id('nutrition-admin-error'));
      expect(field(host, id('create-name-pt')).value).toBe('');
      await waitText(host, /Farinha de milho integral/u);
      const entries = (await rows()).filter((one) => one.namePt === draft);
      expect(entries).toHaveLength(1);
      const [food] = entries;
      if (!food) throw new Error('Missing food after retry.');
      await findFood(host, draft);
      await waitFor(host, id(`food-row-${food.id}`));
      await openFoodRow(host);
      await staleSession(async () => {
        await click(host, id(`retire-food-${food.id}`));
        await acceptWrite(true);
        await waitText(host, /Sua sessão terminou/u);
      });
      expect((await rows()).find((entry) => entry.id === food.id)?.retired).toBe(false);
      await openFoodRow(host);
      const edit = [...host.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent === 'Edição');
      if (!(edit instanceof HTMLElement)) throw new Error('Missing the edit tab.');
      await act(async () => { edit.click(); });
      await enter(host, id(`food-name-en-${food.id}`), 'Whole corn flour');
      await click(host, id(`save-food-${food.id}`));
      await acceptWrite();
      await untilRemoved(host, id('nutrition-admin-error'));
      expect((await rows()).find((entry) => entry.id === food.id)?.nameEn).toBe('Whole corn flour');
    });
  });

  test('008/FR-011 003/FR-031 failed provenance reads and approvals preserve imported values', async () => {
    const token = api.operatorToken;
    const food = await api.seedCalorieMismatch();
    const prov = () => client.adminFoodProvenance(token, food);
    const before = await prov();
    const open = id(`provenance-${food}`);
    const panel = id(`provenance-panel-${food}`);
    const error = id('nutrition-admin-error');
    await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await findFood(host, 'Alimento importado');
      await openFoodRow(host);
      await waitFor(host, open);
      await staleSession(async () => {
        await click(host, open);
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(host.querySelector(panel)).toBeNull();
      await click(host, open);
      await click(host, open);
      await waitFor(host, panel);
      expect(host.querySelector(error)).toBeNull();
      await click(host, '[data-testid="food-fact-calories"]');
      await waitFor(host, id(`calorie-correction-value-${food}`));
      await enter(host, id(`calorie-correction-value-${food}`), '80');
      await staleSession(async () => {
        await click(host, id(`calorie-correction-save-${food}`));
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(field(host, id(`calorie-correction-value-${food}`)).value).toBe('80');
      expect(await prov()).toEqual(before);
      await click(host, open);
      await click(host, open);
      await waitFor(host, panel);
      expect(host.querySelector(error)).toBeNull();
      await click(host, '[data-testid="food-fact-protein"]');
      await waitFor(host, id(`confirm-snapshot-${food}`));
      await staleSession(async () => {
        await click(host, id(`confirm-snapshot-${food}`));
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(await prov()).toEqual(before);
      await click(host, id(`confirm-snapshot-${food}`));
      await acceptWrite();
      await untilRemoved(host, error);
      await waitText(host, /Confirmado por/u);
      expect(host.querySelector(panel)).not.toBeNull();
      const saved = (await prov()).fields.find((one) => one.field === 'protein');
      expect(saved).toMatchObject({ working: 20, snapshot: 20, confirmed: true });
    });
  });

  test('008/FR-012 failed estimate acceptance leaves the proposal pending for the next reviewer', async () => {
    const token = api.operatorToken;
    const food = (await client.adminNutritionFoods(token)).find((one) => one.namePt === 'Arroz branco');
    if (!food) throw new Error('Missing rice.');
    const nutrient = 'vitaminB9';
    await client.adminSubmitFoodEstimate(token, food.id, {
      nutrient, value: 200, minimum: 100, maximum: 300,
    });
    const before = await client.adminFoodProvenance(token, food.id);
    await visit('/nutricao/alimentos', createElement(NutritionAdminPage), async (host) => {
      await waitFor(host, 'input[type="search"]');
      await findFood(host, 'Arroz branco');
      await openFoodRow(host);
      const open = id(`provenance-${food.id}`);
      await waitFor(host, open);
      await click(host, open);
      await waitFor(host, id(`food-fact-${nutrient}`));
      await click(host, id(`food-fact-${nutrient}`));
      const accept = id(`estimate-accept-${nutrient}`);
      await waitFor(host, accept);
      await staleSession(async () => {
        await click(host, accept);
        await acceptWrite();
        await waitText(host, /Sua sessão terminou/u);
      });
      expect(control(host, id(`estimate-${nutrient}`)).textContent).toContain('pendente');
      expect(await client.adminFoodProvenance(token, food.id)).toEqual(before);
      await click(host, accept);
      await acceptWrite();
      await untilRemoved(host, id('nutrition-admin-error'));
      await untilRemoved(host, accept);
      const saved = await client.adminFoodProvenance(token, food.id);
      expect(saved.fields.find((item) => item.field === nutrient)?.working).toBe(200);
    });
  });

  test('003/FR-011 a late account lookup cannot overwrite a newer empty search', async () => {
    const send = globalThis.fetch;
    let arrived = false;
    let released = false;
    let resume: () => void = () => { throw new Error('Uninitialized request gate.'); };
    const hold = new Promise<void>((resolve) => { resume = resolve; });
    const delayFirst = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await send(input, init);
      const url = new URL(input instanceof Request ? input.url : String(input), api.origin);
      if (url.searchParams.get('q') === 'member') {
        arrived = true;
        await hold;
        released = true;
      }
      return response;
    };
    try {
      globalThis.fetch = Object.assign(delayFirst, { preconnect: send.preconnect });
      await visit('/contas', createElement(AccountsPage), async (host) => {
        await waitText(host, /member@example\.test/u);
        await enter(host, 'input[type="search"]', 'member');
        await press(host, 'Buscar');
        await untilPainted(() => arrived);
        await enter(host, 'input[type="search"]', 'nobody@example.test');
        await press(host, 'Buscar');
        await waitText(host, /0 contas para/u);
        await act(async () => {
          resume();
          await FrontEndCoverage.pause(75);
        });
        expect(released).toBe(true);
        expect(host.textContent).toContain('0 contas para “nobody@example.test”');
        expect(host.querySelector('tr.cursor-pointer')).toBeNull();
      });
    } finally {
      resume();
      globalThis.fetch = send;
    }
  });

  test('039/AC-003.1 makes the pages of the site by hand and clears the cache', async () => {
    const folder = await mkdtemp(join(os.tmpdir(), 'office-pages-'));
    let broken = true;
    const pages = new StaticPages({
      store: new PageStore(folder),
      retryMs: 3_600_000,
      ask: async (address) => {
        if (address === '/internal/addresses') {
          const list = ['/', '/peptideos'].map((one) => ({ path: one, groups: ['catalog'], version: null }));
          return Response.json({ pages: list, frame: 'one' });
        }
        if (address.endsWith('/404')) return new Response('not found', { status: 404 });
        return new Response(`page ${address}`, { status: broken && address === '/peptideos' ? 500 : 200 });
      },
    });
    const audits = () => client.adminAudit(api.operatorToken, { action: 'catalog:write' });
    const page = createElement(SitePagesPage);
    try {
      await visit('/site', page, async (host) => {
        await waitText(host, /O site não respondeu/u);
      });
      await api.withSiteRefresh(async (tags) => {
        await visit('/site', page, async (host) => {
          await waitText(host, /monta cada página na hora/u);
          expect(host.querySelector(id('site-state'))).toBeNull();
          await press(host, 'Limpar o cache');
          await waitText(host, /Cache limpo/u);
          expect(tags.size).toBe(0);
        });
      });
      await pages.start();
      await api.withSiteRefresh(async (tags) => {
        await visit('/site', page, async (host) => {
          await waitText(host, /1 com falha/u);
          expect(control(host, id('site-failures')).textContent).toContain('500');
          await enter(host, 'input[list]', '/peptideos');
          await press(host, 'Gerar página');
          await waitText(host, /A página não pôde ser gerada/u);
          await enter(host, 'input[list]', '/nenhuma');
          await press(host, 'Gerar página');
          await waitText(host, /Este endereço não tem página/u);
          broken = false;
          await press(host, 'Gerar de novo');
          await waitText(host, /Página \/peptideos gerada/u);
          await waitText(host, /Em dia/u);
          expect(await readFile(join(folder, 'peptideos.html'), 'utf8')).toBe('page /peptideos');
          expect(tags.has('catalog')).toBe(true);
          await press(host, 'Gerar tudo');
          const [asked] = [...document.querySelectorAll(dialog)];
          await press(asked as HTMLElement, 'Gerar tudo');
          await waitText(host, /Geração iniciada/u);
          await staleSession(async () => {
            await press(host, 'Limpar o cache');
            await waitText(host, /Sua sessão terminou/u);
          });
        });
      }, pages);
      expect(JSON.stringify(await audits())).toContain('site-pages:/peptideos');
    } finally {
      pages.stop();
      await rm(folder, { recursive: true, force: true });
    }
  });

  test('003/FR-002 no privileged records load without an operator session', async () => {
    const pages = createElement(
      'main',
      null,
      createElement(AccountsPage),
      createElement(ProfessionalsPage),
      createElement(HarmControlAdminPage),
      createElement(NutritionAdminPage),
      createElement(JobsPage),
      createElement(RatesPage),
    );
    await visit('/rotinas', pages, async (host) => {
      expect(host.textContent).toContain('Carregando');
      expect(host.textContent).not.toContain('member@example.test');
      expect(host.textContent).not.toContain('Base diária');
      expect(host.querySelector('[data-testid^="food-row-"]')).toBeNull();
      expect(host.querySelector('[data-testid^="job-"]')).toBeNull();
      expect(host.querySelector('[data-testid^="professional-row-"]')).toBeNull();
      expect(host.querySelectorAll('[role="alert"]')).toHaveLength(0);
    }, { token: null });
  });
});
