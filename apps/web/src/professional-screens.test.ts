import { createElement, type ReactElement } from 'react';
import {
  afterEach, beforeEach, describe, expect, spyOn, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiFailure, type EvolutionView, type ProfessionalMe, type SessionResponse,
} from '@x-nurse/contracts';
import { MemoryRouter, Route, Routes } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { api } from './api';
import { FormatLocale } from './format';
import { BodyPart } from './pages/nutrition/evolution-body';
import { QualityPart } from './pages/nutrition/evolution-quality';
import { ProfessionalDashboardPage } from './pages/professional/dashboard';
import { ProfessionalHomePage } from './pages/professional/home';
import { ProfessionalArea } from './pages/professional/session';
import ProfessionalLanding from './professional-landing';
import { SessionProvider } from './session';
import SessionRenewal from './session-renewal';

const me = (status: ProfessionalMe['status']) => ({
  name: 'Clara Lima', council: 'CRN', region: 'BR', registration: '12345', status, reason: null,
} as ProfessionalMe);
const lost = new ApiFailure(401, 'session_ended', []);

describe('what a person reads when there is nothing, or when a read fails', () => {
  let host: HTMLElement;
  let leave = async () => {};
  let click: (text: RegExp) => Promise<void>;
  let until: (text: RegExp) => Promise<void>;
  const spies: { mockRestore(): void }[] = [];
  const answer = <K extends 'professionalMe' | 'grantedPeople' | 'waitingAccesses' | 'foodShelf'>(
    name: K, work: () => Promise<unknown>,
  ) => { spies.push(spyOn(api, name).mockImplementation(work as never)); };

  beforeEach(() => {
    FrontEndCoverage.ensureDom();
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FormatLocale.set('pt');
    spies.push(spyOn(SessionRenewal, 'run').mockImplementation(async () => ({
      email: 'clara@example.test',
      accessToken: 'token',
      accessExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    } as unknown as SessionResponse)));
  });

  afterEach(async () => {
    await leave();
    leave = async () => {};
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  const show = async (screen: ReactElement, area = false) => {
    const { act } = await import('react');
    const { createRoot } = await import('react-dom/client');
    host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const route = createElement(Route, { path: '*', element: screen });
    await act(async () => {
      root.render(createElement(
        QueryClientProvider,
        { client },
        createElement(MemoryRouter, null, createElement(SessionProvider, {
          children: createElement(Routes, null, area
            ? createElement(Route, { element: createElement(ProfessionalArea) }, route)
            : route),
        })),
      ));
    });
    until = async (text) => { await FrontEndCoverage.waitUntilText(host, act, text); };
    click = async (text) => {
      const target = [...host.querySelectorAll('button, label')]
        .find((one) => text.test(one.textContent ?? ''));
      if (!(target instanceof HTMLElement)) throw new Error(`Missing ${text}`);
      await act(async () => { target.click(); });
    };
    leave = async () => {
      await act(async () => { root.unmount(); });
      client.clear();
      host.remove();
    };
  };

  test('028/FR-002 the dashboard names who still has to confirm', async () => {
    answer('professionalMe', async () => me('approved'));
    answer('grantedPeople', async () => []);
    answer('waitingAccesses', async () => [{ id: 'w1', name: 'Ana' }]);
    await show(createElement(ProfessionalDashboardPage), true);
    await until(/Ana.*Nenhum dado de saúde abre antes disso/u);
    expect(host.querySelector('[data-testid="dashboard-waiting-w1"]')?.textContent).toContain('Ana');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  test('028/FR-002 a failed dashboard says so, and tells an ended session apart', async () => {
    answer('professionalMe', async () => me('approved'));
    answer('grantedPeople', async () => { throw new Error('network'); });
    answer('waitingAccesses', async () => []);
    await show(createElement(ProfessionalDashboardPage), true);
    await until(/Não foi possível abrir o painel\./u);
    await leave();
    answer('grantedPeople', async () => { throw lost; });
    await show(createElement(ProfessionalDashboardPage), true);
    await until(/Sua sessão terminou\. Entre de novo\./u);
  });

  test('021/FR-028 the list of people opens again after a failure, and says when it is empty', async () => {
    let failing = true;
    answer('professionalMe', async () => me('approved'));
    answer('grantedPeople', async () => {
      if (failing) throw new Error('network');
      return [];
    });
    await show(createElement(ProfessionalHomePage), true);
    await until(/Não foi possível abrir (a )?sua área/u);
    failing = false;
    await click(/^Tentar (de novo|novamente)$/u);
    await until(/Ninguém confirmou/u);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  test('028/FR-001 only an approved professional lands on the dashboard', async () => {
    answer('professionalMe', async () => me('approved'));
    expect(await ProfessionalLanding.afterSignIn('/nutricao', 'token')).toBe('/nutricao');
    expect(await ProfessionalLanding.afterSignIn('/hoje', 'token')).toBe('/profissional');
    answer('professionalMe', async () => me('pending'));
    expect(await ProfessionalLanding.homeOf('token')).toBe('/hoje');
    answer('professionalMe', async () => { throw new ApiFailure(404, 'not_found', []); });
    expect(await ProfessionalLanding.homeOf('token')).toBe('/hoje');
    answer('professionalMe', async () => { throw new Error('network'); });
    await expect(ProfessionalLanding.homeOf('token')).rejects.toThrow('network');
  });

  const nutrient = {
    key: 'iron', unit: 'mg', mean: 4, known: 1, foods: 4, reference: { amount: 8, kind: 'rda' }, sources: [],
  };
  const view = {
    today: '2026-12-28',
    summary: { from: '2026-12-22', to: '2026-12-28' },
    days: [],
    measurements: [],
    nutrients: [nutrient, { ...nutrient, key: 'caffeine', reference: null }],
    referenceMissing: [],
    variety: { entries: 0, foods: 0, groups: [] },
  } as unknown as EvolutionView;
  const part = { view, chosen: '2026-12-28', onChoose: () => undefined };

  test('014/FR-024 little data is not compared, and the rest opens on request', async () => {
    answer('foodShelf', async () => { throw new Error('network'); });
    answer('professionalMe', async () => me('approved'));
    await show(createElement(QualityPart, { ...part, day: undefined }), true);
    await until(/Poucos dados para comparar/u);
    expect(host.querySelector('[data-testid="nutrient-iron"]')?.textContent).toContain('1 de 4 alimentos');
    expect(host.querySelector('[data-testid="nutrient-caffeine"]')).toBeNull();
    await click(/Mostrar mais 1 sem referência/u);
    expect(host.querySelector('[data-testid="nutrient-caffeine"]')).not.toBeNull();
    await click(/Mostrar só os que têm referência/u);
    expect(host.querySelector('[data-testid="nutrient-caffeine"]')).toBeNull();
    await click(/^Dia escolhido$/u);
    await until(/Nenhum alimento registrado neste dia\./u);
  });

  test('029/FR-053 a body without records offers the two ways to begin', async () => {
    await show(createElement(BodyPart, { ...part, photos: [] }));
    await until(/Fotos, medidas e gordura corporal aparecem aqui\./u);
    expect([...host.querySelectorAll('a')].map((link) => link.getAttribute('href')))
      .toEqual(['/nutricao/avaliacao?parte=medidas', '/progresso']);
  });
});
