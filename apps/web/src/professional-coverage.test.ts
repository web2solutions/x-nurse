import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const api = new LiveCoverageApi();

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
        { initialEntries: ['/entrar'] },
        createElement(
          QueryClientProvider,
          { client },
          createElement(App),
        ),
      ));
    });
    await act(async () => {
      await FrontEndCoverage.pause(250);
    });
    await FrontEndCoverage.waitUntilSettled(host, act);
    const email = host.querySelector('input[name="email"]');
    const password = host.querySelector('input[name="password"]');
    expect(email).toBeInstanceOf(HTMLInputElement);
    expect(password).toBeInstanceOf(HTMLInputElement);
    await act(async () => {
      if (email instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(email, api.professionalEmail);
      }
      if (password instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(password, 'correct horse battery');
      }
      [...host.querySelectorAll('button')].find((node) => node.textContent === 'Entrar')?.click();
    });
    await act(async () => FrontEndCoverage.pause(400));
    await FrontEndCoverage.waitUntilSettled(host, act);
    await FrontEndCoverage.waitUntilText(host, act, /Painel/u, 20000);
    const dashboard = host.querySelector('a[href="/profissional"]');
    if (!(dashboard instanceof HTMLAnchorElement)) {
      throw new Error('Missing dashboard link after professional sign-in.');
    }
    await act(async () => { dashboard.click(); });
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="dashboard-registration"]', 20000);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid^="dashboard-person-"]', 20000);
    expect(host.querySelector('[data-testid="dashboard-registration"]')).not.toBeNull();
    expect(host.querySelector('[data-testid^="dashboard-person-"]')).not.toBeNull();
    expect(host.textContent ?? '').toMatch(/Pacientes|Patients/u);
    expect(host.textContent ?? '').toMatch(/Uso pessoal|Personal use/u);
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
    const tab = async (name: RegExp) => {
      const button = [...host.querySelectorAll('button')]
        .find((node) => name.test(node.textContent ?? ''));
      if (!button) throw new Error(`Missing granted tab ${name}`);
      await act(async () => { button.click(); });
      await FrontEndCoverage.waitUntilSettled(host, act);
    };
    const fill = async (selector: string, value: string) => {
      const field = host.querySelector(selector);
      if (!(field instanceof HTMLInputElement) && !(field instanceof HTMLTextAreaElement)) {
        throw new Error(`Missing field ${selector}`);
      }
      await act(async () => { FrontEndCoverage.writeField(field, value); });
    };
    const save = async (selector: string) => {
      const button = host.querySelector(selector);
      if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing save ${selector}`);
      await act(async () => { button.click(); });
      await FrontEndCoverage.waitUntilSettled(host, act);
    };
    await tab(/Diary and target|Diário/u);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-diary-write"]', 20000);
    await save('[data-testid="professional-diary-save"]');
    await FrontEndCoverage.waitUntilText(host, act, /Choose a food|Escolha um alimento/u);
    const meal = host.querySelector('[data-testid="professional-diary-meal"]');
    if (!(meal instanceof HTMLSelectElement)) {
      throw new Error('Missing diary meal.');
    }
    await act(async () => {
      meal.value = 'dinner';
      meal.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await fill('[data-testid="professional-diary-food-id"]', api.catalogFoodId);
    await fill('[data-testid="professional-diary-grams"]', '0');
    await save('[data-testid="professional-diary-save"]');
    await FrontEndCoverage.waitUntilText(host, act, /positive amount|quantidade positiva/u);
    await fill('[data-testid="professional-diary-grams"]', '100');
    await save('[data-testid="professional-diary-save"]');
    await tab(/Plan|Plano/u);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-plan-write"]', 20000);
    await fill('[data-testid="professional-plan-food-id"]', api.catalogFoodId);
    await fill('[data-testid="professional-plan-grams"]', '120');
    await save('[data-testid="professional-plan-save"]');
    await tab(/Daily check-in|Check-in/u);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-record-write"]', 20000);
    await fill('[data-testid="professional-record-hunger"]', '');
    await fill('[data-testid="professional-record-hunger"]', '3');
    await fill('[data-testid="professional-record-energy"]', '4');
    await fill('[data-testid="professional-record-sleep"]', '7.5');
    await fill('[data-testid="professional-record-note"]', 'Coverage check-in');
    await save('[data-testid="professional-record-save"]');
    await tab(/Weight and measurements|Peso/u);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-body-write"]', 20000);
    await save('[data-testid="professional-body-save"]');
    await FrontEndCoverage.waitUntilText(host, act, /positive weight|peso positivo/u);
    await fill('[data-testid="professional-body-weight"]', '78.4');
    await save('[data-testid="professional-body-save"]');
    await tab(/Assessment|Avaliação/u);
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="granted-assessment-write"]', 20000);
    await fill('[data-testid="professional-assessment-reason"]', 'Coverage assessment');
    await save('[data-testid="professional-assessment-save"]');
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

  test('033 the signed-in professional sees the registration card on settings', async () => {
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
        { initialEntries: ['/entrar'] },
        createElement(
          QueryClientProvider,
          { client },
          createElement(App),
        ),
      ));
    });
    await FrontEndCoverage.waitUntilSettled(host, act);
    const email = host.querySelector('input[name="email"]');
    const password = host.querySelector('input[name="password"]');
    expect(email).toBeInstanceOf(HTMLInputElement);
    expect(password).toBeInstanceOf(HTMLInputElement);
    await act(async () => {
      if (email instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(email, api.professionalEmail);
      }
      if (password instanceof HTMLInputElement) {
        FrontEndCoverage.writeField(password, 'correct horse battery');
      }
      [...host.querySelectorAll('button')].find((node) => node.textContent === 'Entrar')?.click();
    });
    await FrontEndCoverage.waitUntilText(host, act, /Painel/u, 20000);
    const settings = host.querySelector('a[href="/configuracoes"]');
    if (!(settings instanceof HTMLAnchorElement)) {
      throw new Error('Missing settings link.');
    }
    await act(async () => { settings.click(); });
    await FrontEndCoverage.waitUntilSelector(host, act, '[data-testid="professional-request"]', 20000);
    expect(host.querySelector('[data-testid="professional-status"]')).not.toBeNull();
    await act(async () => {
      root.unmount();
    });
    host.remove();
  }, 120_000);
});
