import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import { grantInvitationSchema } from '@x-nurse/contracts';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

function call(method: string, requestPath: string, token: string, body?: unknown) {
  return fetch(`${api.origin}${requestPath}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function mountProfessional(path = '/entrar') {
  api.clearBrowserCookies();
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { App } = await import('./app');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  await act(async () => {
    root.render(createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(QueryClientProvider, { client }, createElement(App)),
    ));
  });
  await FrontEndCoverage.waitUntilSelector(host, act, 'input[name="email"]', 20000);
  const email = host.querySelector('input[name="email"]');
  const password = host.querySelector('input[name="password"]');
  const submit = [...host.querySelectorAll('button')].find((node) => node.textContent === 'Entrar');
  if (!(email instanceof HTMLInputElement) || !(password instanceof HTMLInputElement)
    || !(submit instanceof HTMLButtonElement)) {
    throw new Error('Missing customer sign-in controls.');
  }
  await act(async () => {
    FrontEndCoverage.writeField(email, api.professionalEmail);
    FrontEndCoverage.writeField(password, 'correct horse battery');
    submit.click();
  });
  await FrontEndCoverage.waitUntilText(host, act, /Painel/u, 20000);
  await FrontEndCoverage.waitUntilSettled(host, act);
  return { host, root, act };
}

describe('024/FR-006 professional area against the live API', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await api.start();
    api.connectBrowser();
  }, 300_000);

  afterAll(async () => {
    await api.stop();
  });

  test('024/AC-006.2 signs in the professional and opens the granted person', async () => {
    const { host, root, act } = await mountProfessional();
    const dashboard = host.querySelector('a[href="/profissional"]');
    if (dashboard instanceof HTMLAnchorElement) {
      await act(async () => { dashboard.click(); });
    }
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="dashboard-registration"]', 20000);
    await FrontEndCoverage.waitUntilSettled(host, act);
    expect(host.querySelector('[data-testid="dashboard-status"]')?.textContent)
      .toMatch(/Aprovado|Approved/u);
    const patients = host.querySelector('a[href="/pacientes"]');
    if (!(patients instanceof HTMLAnchorElement)) {
      throw new Error('Missing patients link on the professional dashboard.');
    }
    await act(async () => { patients.click(); });
    await FrontEndCoverage.waitUntilText(host, act, /People who gave you access|Pessoas que deram acesso a você/u, 20000);
    expect(host.textContent ?? '').toMatch(/People who gave you access|Pessoas que deram acesso a você/u);
    const link = 'a[href^="/pacientes/"]';
    await FrontEndCoverage.waitUntilSelector(host, act, link, 20000);
    const click = async (name: string) => {
      const button = [...document.querySelectorAll('button')]
        .find((node) => node.textContent?.trim() === name);
      if (!button) throw new Error(`Missing professional action ${name}`);
      await act(async () => { button.click(); });
    };
    await click('Refresh list').catch(async () => { await click('Atualizar lista'); });
    await FrontEndCoverage.waitUntilSettled(host, act);
    await click('Delete professional account').catch(async () => { await click('Excluir conta profissional'); });
    const confirm = document.querySelector<HTMLInputElement>(
      'input[autocomplete="current-password"]',
    );
    if (!confirm) throw new Error('Missing deletion password');
    await act(async () => { FrontEndCoverage.writeField(confirm, 'incorrect password'); });
    await click('Delete account').catch(async () => { await click('Excluir conta'); });
    await FrontEndCoverage.waitUntilText(document.body, act, /Wrong password|Senha incorreta/u);
    expect(host.querySelector(link)).not.toBeNull();
    await click('Cancelar');
    expect(document.body.textContent).not.toMatch(/Your password|Sua senha/u);
    const person = host.querySelector<HTMLAnchorElement>(link);
    if (!person) throw new Error('The granted person is missing.');
    await act(async () => {
      person.click();
    });
    await FrontEndCoverage.waitUntilSettled(host, act);
    await FrontEndCoverage.waitUntilText(host, act, /Start attendance|Iniciar atendimento/u, 20000);
    expect(host.querySelector('[data-testid="confidential"]')?.textContent).toMatch(
      /Confidential records|Registros confidenciais/u,
    );
    expect([...host.querySelectorAll('[role="tab"]')].map((node) => node.textContent))
      .not.toEqual(expect.arrayContaining([expect.stringMatching(/Peso|Avaliação/u)]));
    const catalogFood = '00000000-0000-4000-8000-000000000803';
    const openTab = async (index: number) => {
      const tabs = [...host.querySelectorAll('[role="tab"]')];
      const tab = tabs[index];
      if (!(tab instanceof HTMLButtonElement)) {
        throw new Error(`Missing professional section tab ${index}.`);
      }
      await act(async () => { tab.click(); });
      await FrontEndCoverage.waitUntilSettled(host, act);
    };
    const fill = async (testId: string, value: string) => {
      const field = host.querySelector(`[data-testid="${testId}"]`);
      if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) {
        throw new Error(`Missing ${testId}`);
      }
      await act(async () => { FrontEndCoverage.writeField(field, value); });
    };
    const save = async (testId: string) => {
      const button = host.querySelector(`[data-testid="${testId}"]`);
      if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${testId}`);
      await act(async () => { button.click(); });
      await FrontEndCoverage.waitUntilSettled(host, act);
    };
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-diary-write"]', 20000);
    await save('professional-diary-save');
    await FrontEndCoverage.waitUntilText(host, act, /Choose a food|Escolha um alimento/u);
    await fill('professional-diary-food-id', catalogFood);
    await fill('professional-diary-grams', '100');
    await save('professional-diary-save');
    await openTab(1);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-plan-write"]', 20000);
    await fill('professional-plan-food-id', catalogFood);
    await fill('professional-plan-grams', '120');
    await save('professional-plan-save');
    await openTab(2);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-record-write"]', 20000);
    await fill('professional-record-hunger', '3');
    await fill('professional-record-note', 'Cobertura.');
    await save('professional-record-save');
    await openTab(0);
    const section = host.querySelector('[data-testid="professional-suggest"]');
    const fields = section?.querySelectorAll('input');
    const send = section?.querySelector('button');
    if (!fields || fields.length < 2 || !send) {
      throw new Error('Missing professional suggestion controls.');
    }
    await act(async () => {
      FrontEndCoverage.writeField(fields[0]!, 'BPC-157');
      FrontEndCoverage.writeField(fields[1]!, 'Review at next appointment');
    });
    await act(async () => { send.click(); });
    await FrontEndCoverage.waitUntilText(host, act, /Suggestion sent|Sugestão enviada/u);
    expect(section?.textContent).toMatch(/It has not been accepted|Ainda não foi aceita/u);
    const start = [...host.querySelectorAll('button')]
      .find((button) => /Start attendance|Iniciar atendimento/u.test(button.textContent ?? ''));
    if (!start) throw new Error('Missing attendance button.');
    await act(async () => {
      start.click();
    });
    await FrontEndCoverage.waitUntilText(host, act, /Consent to recording|Consentir gravação/u, 20000);
    expect(host.querySelectorAll('video')).toHaveLength(2);
    expect(host.querySelector('h1')?.textContent).toMatch(/Attendance|Atendimento/u);
    expect(api.grantId).not.toBe('');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }, 360_000);

  test('033/FR-009 writes all five sections under a separate member-confirmed grant', async () => {
    const invite = await call('POST', '/v1/app/nutrition/professionals', api.memberToken, {
      sections: ['diary', 'body', 'plan', 'record', 'assessment'], periodDays: 90,
    });
    expect(invite.status).toBe(201);
    const invitation = grantInvitationSchema.parse(await invite.json());
    expect((await call('POST', '/v1/professional/invitations', api.professionalToken, {
      token: invitation.token,
    })).status).toBe(204);
    expect((await call(
      'PUT',
      `/v1/app/nutrition/professionals/${invitation.grant.id}/confirmation`,
      api.memberToken,
      {},
    )).status).toBe(204);
    const { host, root, act } = await mountProfessional(`/pacientes/${invitation.grant.id}`);
    const steps = [
      { tab: /Diário|Diary/u, section: 'diary', fields: { 'food-id': api.catalogFoodId, grams: '100' } },
      { tab: /Plano|Plan/u, section: 'plan', fields: { 'food-id': api.catalogFoodId, grams: '120' } },
      { tab: /Check-in/u, section: 'record', fields: { hunger: '3', energy: '4', note: 'Full grant check-in' } },
      { tab: /Peso|Weight/u, section: 'body', fields: { weight: '78.4' } },
      { tab: /Avaliação|Assessment/u, section: 'assessment', fields: { reason: 'Full grant assessment' } },
    ];
    try {
      await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="confidential"]', 20000);
      await steps.reduce(async (previous, step) => {
        await previous;
        const tab = [...host.querySelectorAll('[role="tab"]')]
          .find((node) => step.tab.test(node.textContent ?? ''));
        if (!(tab instanceof HTMLButtonElement)) throw new Error(`Missing ${step.section} tab.`);
        await act(async () => { tab.click(); });
        await FrontEndCoverage.waitUntilSelector(host, act, `[data-testid="granted-${step.section}-write"]`, 20000);
        await Object.entries(step.fields).reduce(async (earlier, [field, value]) => {
          await earlier;
          const input = host.querySelector(`[data-testid="professional-${step.section}-${field}"]`);
          if (!(input instanceof HTMLInputElement) && !(input instanceof HTMLTextAreaElement)) {
            throw new Error(`Missing ${step.section} ${field}.`);
          }
          await act(async () => { FrontEndCoverage.writeField(input, value); });
        }, Promise.resolve());
        const save = host.querySelector(`[data-testid="professional-${step.section}-save"]`);
        if (!(save instanceof HTMLButtonElement)) throw new Error(`Missing ${step.section} save.`);
        await act(async () => { save.click(); });
        await FrontEndCoverage.waitUntilSettled(host, act);
        expect(host.querySelector('[role="alert"]')).toBeNull();
      }, Promise.resolve());
      const read = await call('GET', `/v1/professional/people/${invitation.grant.id}/assessment`, api.professionalToken);
      expect(read.status).toBe(200);
      expect(await read.text()).toContain('Full grant assessment');
    } finally {
      await act(async () => { root.unmount(); });
      host.remove();
    }
  }, 180_000);

  test('032/FR-001 the signed-in professional sees the registration card in settings', async () => {
    const { host, root, act } = await mountProfessional('/configuracoes');
    try {
      await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="professional-request"]', 20000);
      expect(host.querySelector('[data-testid="professional-status"]')).not.toBeNull();
    } finally {
      await act(async () => { root.unmount(); });
      host.remove();
    }
  }, 120_000);
});
