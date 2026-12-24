import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient } from '@x-nurse/contracts';
import { createElement, type ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const server = new LiveCoverageApi();
let client: ApiClient;

async function mount(path: string, element?: ReactElement) {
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
      createElement(QueryClientProvider, { client: cache }, element ?? createElement(App)),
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
    if (target.hasAttribute('disabled')) throw new Error(`Disabled action ${selector}`);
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
    close: async () => {
      await act(async () => { root.unmount(); });
      cache.clear();
      host.remove();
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

describe('024/T-007, 024/FR-006 customer empty states and training plans', () => {
  beforeAll(async () => {
    FrontEndCoverage.ensureDom();
    await server.start('catalog');
    client = new ApiClient(server.origin, fetch);
    server.connectBrowser();
  }, 300_000);

  afterAll(async () => { await server.stop(); });

  test('009/FR-009 an unavailable feature names its illustration and way back', async () => {
    const { ComingSoon } = await import('./pages/coming-soon');
    const page = await mount('/', createElement(ComingSoon, {
      title: 'Estatísticas', description: 'A análise estará disponível em breve.',
    }));
    try {
      const notice = await page.find('[data-testid="coming-soon"]');
      expect(notice.querySelector('h1')?.textContent).toBe('Estatísticas');
      expect(notice.textContent).toContain('A análise estará disponível em breve.');
      expect(notice.querySelector('[role="img"]')?.getAttribute('aria-label'))
        .toBe('Ilustração de um frasco de laboratório em preparação');
      expect(notice.querySelector('a')?.getAttribute('href')).toBe('/hoje');
      expect(notice.querySelector('a')?.textContent).toContain('Voltar para Hoje');
    } finally {
      await page.close();
    }
  });

  test('009/FR-009 a stale link offers a working return to the current day', async () => {
    await signIn('missing-page');
    const page = await mount('/pagina-antiga');
    try {
      const notice = await page.find('[data-testid="not-found"]');
      expect(notice.querySelector('h1')?.textContent).toBe('Página não encontrada');
      expect(notice.querySelector('[role="img"]')?.getAttribute('aria-label'))
        .toBe('Ilustração de um caminho tracejado interrompido');
      await page.click('[data-testid="not-found"] a[href="/hoje"]');
      await page.text(/Nenhuma dose hoje/u);
      expect(page.host.querySelector('h1')?.textContent).toBe('Hoje');
    } finally {
      await page.close();
    }
  });

  test('009/FR-009 empty lab results point to a usable first entry form', async () => {
    const token = await signIn('empty-labs');
    expect((await client.exams(token)).results).toEqual([]);
    const page = await mount('/exames');
    try {
      const empty = await page.find('[data-testid="exams-empty"]');
      expect(empty.textContent).toContain('Nenhum exame guardado');
      expect(empty.querySelector('[role="img"]')?.getAttribute('aria-label'))
        .toBe('Ilustração de uma lupa sem resultados');
      const row = await page.find('[data-testid="analyte-row"]');
      expect(row.querySelectorAll('input[required]:not([disabled])')).toHaveLength(3);
      await page.button('Adicionar analito');
      expect(page.host.querySelectorAll('[data-testid="analyte-row"]')).toHaveLength(2);
      expect(page.host.querySelectorAll('[data-testid="exam-row"]')).toHaveLength(0);
    } finally {
      await page.close();
    }
  });

  test('007/AC-008.5 rank counts only completed sessions and received reactions', async () => {
    const author = await signIn('public-workout');
    const follower = await server.registerMember('rank-follower@example.test');
    await acceptTerms(follower);
    const completed = await client.openTrainingSession(author);
    await client.logTrainingSet(author, completed.id, {
      exerciseName: 'Supino reto', loadKg: 72.5, reps: 8, kind: 'work',
    });
    await client.completeTrainingSession(author, completed.id);
    const post = await client.publishTrainingPost(author, completed.id);
    const follow = await client.requestFollow(follower, await client.issueFollowCode(author));
    await client.answerFollow(author, follow.id, 'accepted');
    await client.reactToPost(follower, post.id, 'like');
    await client.openTrainingSession(author);
    const rank = (await client.trainingRank(author))
      .find((entry) => entry.accountId === post.authorId);
    expect(rank).toMatchObject({ completedSessions: 1, reactionCount: 1 });
    if (!rank) throw new Error('Missing ranked author.');
    const page = await mount('/treinos/ranking');
    try {
      await page.find('[data-testid="rank-row"]');
      const rows = [...page.host.querySelectorAll('[data-testid="rank-row"]')];
      const cells = rows.map((row) => (
        [...row.querySelectorAll('td')].map((cell) => cell.textContent)
      ));
      expect(cells).toContainEqual([rank.displayName, '1', '1']);
      const summaries = [...page.host.querySelectorAll('figure table')];
      expect(summaries.map((table) => table.querySelector('caption')?.textContent))
        .toEqual(['Sessões concluídas', 'Reações']);
      summaries.forEach((table) => {
        const labels = [...table.querySelectorAll('tr')].map((row) => (
          [row.querySelector('th')?.textContent, row.querySelector('td')?.textContent]
        ));
        expect(labels).toContainEqual([rank.displayName, '1']);
      });
      expect(page.host.textContent).not.toContain('public-workout@example.test');
      expect(page.host.textContent).not.toContain('Supino reto');
      expect(page.host.textContent).not.toContain('72.5');
    } finally {
      await page.close();
    }
  });

  test('016/FR-020 a new member can start from either empty plan screen', async () => {
    const token = await signIn('new-plan');
    const page = await mount('/treinos');
    try {
      const today = await page.find('[data-testid="today-no-plan"]');
      expect(today.textContent).toContain('Um plano feito para a sua meta');
      await page.click('[data-testid="today-no-plan"] [data-testid="open-plans"]');
      expect((await page.find('[data-testid="plans-empty"]')).textContent)
        .toContain('Nenhum plano ainda');
      await page.click('a[href="/treinos/plano"]');
      expect((await page.find('[data-testid="empty-plan"]')).textContent)
        .toContain('Monte o seu plano');
      await page.click('[data-testid="empty-plan"] [data-testid="start-wizard"]');
      await page.find('[data-testid^="goal-"]');
      expect(await page.act(() => client.trainerPlans(token))).toEqual([]);
    } finally {
      await page.close();
    }
  });

  test('016/FR-009 a personal routine keeps order, counts and rest after editing', async () => {
    const token = await signIn('routine-editor');
    const page = await mount('/treinos/rotinas/nova');
    try {
      const save = await page.find('[data-testid="save-routine"]');
      expect(save.hasAttribute('disabled')).toBe(true);
      await page.button('Rotina de força');
      const add = async (day: number, slug: string) => {
        await page.click(`[data-testid="day-${day}-add-line"]`);
        await page.click(`[data-testid="pick-${slug}"]`);
      };
      await add(0, 'supino-reto');
      await add(0, 'supino-reto-halteres');
      await page.click('[data-testid="add-day"]');
      expect(save.hasAttribute('disabled')).toBe(true);
      await add(1, 'supino-reto');
      await page.click('[data-testid="line-0-0-sets-up"]');
      await page.click('[data-testid="line-0-0-rest-down"]');
      await page.click('[data-testid="line-0-0-rep-low-up"]');
      await page.click('[data-testid="line-0-0-rep-high-down"]');
      await page.click('[data-testid="day-0"] [aria-label="Descer Supino reto"]');
      expect((await page.find('[data-testid="day-0-line-1"] h3')).textContent)
        .toBe('Supino reto');
      await page.click('[data-testid="save-routine"]');
      await page.find('[data-testid="plan-summary"]');
      expect(page.host.querySelector('h1')?.textContent).toBe('Rotina de força');
      const first = await page.act(() => client.activePlan(token));
      if (!first) throw new Error('Expected the new routine to be active.');
      expect(first.days).toMatchObject([
        {
          label: 'Dia A',
          lines: [
            { exerciseName: 'Supino reto com halteres', setCount: 3 },
            {
              exerciseName: 'Supino reto', setCount: 4, restSeconds: 75, repLow: 9, repHigh: 11,
            },
          ],
        },
        { label: 'Dia B', lines: [{ exerciseName: 'Supino reto', setCount: 3 }] },
      ]);
      await page.click('[data-testid="switch-plan"]');
      await page.click(`[data-testid="plan-edit-${first.id}"]`);
      await page.find('[data-testid="day-1-line-0"]');
      expect((await page.find('[data-testid="line-0-1-sets"]')).textContent).toBe('4');
      await page.click('[data-testid="day-0"] [aria-label="Subir Supino reto"]');
      await page.button('Rotina rápida');
      await page.click('[data-testid="save-routine"]');
      await page.text(/Rotina rápida/u);
      await page.find('[data-testid="plan-summary"]');
      const saved = await page.act(() => client.trainingRoutine(token, first.id));
      expect(saved.title).toBe('Rotina rápida');
      expect(saved.days[0]?.lines.map((line) => line.exerciseName))
        .toEqual(['Supino reto', 'Supino reto com halteres']);
      expect(saved.days[0]?.lines[0]).toMatchObject({ setCount: 4, restSeconds: 75 });
      expect(await page.act(() => client.trainingRoutines(token))).toHaveLength(1);
    } finally {
      await page.close();
    }
  });

  test('016/AC-020.1 switching and archiving preserve completed sessions', async () => {
    const token = await signIn('archive-plans');
    const day = {
      label: 'Dia A',
      lines: [{
        exerciseName: 'Supino reto', setCount: 1, repLow: 4, repHigh: 6, restSeconds: 60,
      }],
    };
    const first = await client.createRoutine(token, { title: 'Plano inicial', days: [day] });
    const [routineDay] = first.days;
    if (!routineDay) throw new Error('Missing first day.');
    const draft = await client.openTrainingSession(token, { routineDayId: routineDay.id });
    await client.logTrainingSet(token, draft.id, {
      exerciseName: 'Supino reto', loadKg: 40, reps: 6, kind: 'work',
    });
    await client.completeTrainingSession(token, draft.id);
    const second = await client.createRoutine(token, { title: 'Plano novo', days: [day] });
    const page = await mount('/treinos/planos');
    try {
      const card = `[data-testid="plan-card-${first.id}"]`;
      const firstSaved = await page.find(`[data-testid="plans-kept"] ${card}`);
      expect(firstSaved.textContent).toContain('1 de ');
      expect(firstSaved.textContent).toContain('Plano inicial');
      const activate = `[data-testid="plan-activate-${first.id}"]`;
      await page.click(activate);
      expect((await page.find('[role="dialog"]')).textContent).toContain('Plano novo');
      await page.button('Cancelar');
      expect((await page.act(() => client.activePlan(token)))?.id).toBe(second.id);
      await page.click(activate);
      await page.click('[data-testid="confirm-switch"]');
      const active = `[data-testid="plans-active"] ${card}`;
      expect((await page.find(active)).textContent).toContain('Ativo desde');
      await page.click(`[data-testid="plan-archive-${first.id}"]:not([disabled])`);
      await page.click('[data-testid="confirm-archive"]');
      await page.find('[data-testid="plans-no-active"]');
      const archived = await page.find(`[data-testid="plans-archived"] ${card}`);
      expect(archived.textContent).toContain('Arquivado');
      expect(await page.act(() => client.activePlan(token))).toBeNull();
      await page.click(`${activate}:not([disabled])`);
      await page.find(active);
      const restored = await page.act(() => client.trainerPlans(token));
      expect(restored.filter((plan) => plan.active)).toMatchObject([
        { id: first.id, archivedAt: null, sessionsDone: 1 },
      ]);
      expect(await page.act(() => client.trainingSession(token, draft.id)))
        .toMatchObject({ status: 'completed', routineId: first.id });
    } finally {
      await page.close();
    }
  });

  test('007/AC-003.4 draft sessions stay out of history and evolution', async () => {
    const token = await signIn('draft-history');
    const draft = await client.openTrainingSession(token);
    await client.logTrainingSet(token, draft.id, {
      exerciseName: 'Supino reto', loadKg: 50, reps: 6, kind: 'work',
    });
    const page = await mount('/treinos/historico');
    try {
      expect((await page.find('[data-testid="empty-sessions"]')).textContent)
        .toContain('Nenhuma sessão registrada');
      await page.text(/Sem recordes ainda/u);
      await page.text(/Nenhuma série de trabalho registrada/u);
      expect(page.host.textContent).not.toContain('Supino reto');
      await page.click('a[href="/treinos/evolucao"]');
      expect((await page.find('[data-testid="strength-empty"]')).textContent)
        .toContain('Sem séries de trabalho no período');
      await page.text(/Sem peso registrado no período/u);
      await page.button('Performance');
      expect((await page.find('[data-testid="facts-empty"]')).textContent)
        .toContain('Ainda não há dados suficientes');
      expect(await page.act(() => client.trainingHistory(token))).toEqual([]);
      const stored = await page.act(() => client.trainingSession(token, draft.id));
      expect(stored).toMatchObject({ status: 'draft', sets: [{ loadKg: 50, reps: 6 }] });
    } finally {
      await page.close();
    }
  });

  test('007/FR-007 a free set preserves plates and improves the record', async () => {
    const token = await signIn('free-set');
    await client.updateTrainingPreferences(token, { barKg: 20, loadStepKg: 2.5 });
    const previous = await client.openTrainingSession(token);
    await client.logTrainingSet(token, previous.id, {
      exerciseName: 'Supino reto', loadKg: 20, reps: 8, kind: 'work',
    });
    await client.completeTrainingSession(token, previous.id);
    await server.backdateTrainingSession(previous.id, 3);
    const draft = await client.openTrainingSession(token);
    const page = await mount(`/treinos/sessao/${draft.id}`);
    try {
      await page.click('[data-testid="set-exercise"]');
      await page.click('[data-testid="pick-supino-reto"]');
      await page.find('[data-testid="previous-set"]');
      await page.find('[data-testid="plates"]');
      server.connectBrowser('refuse-reads');
      try {
        await page.click('[data-testid="set-load-minus10"]');
        await page.text(/Carga indisponível com a sua barra e anilhas/u);
      } finally {
        server.connectBrowser();
      }
      await page.click('[data-testid="set-load-plus10"]');
      await page.click('[data-testid="set-load-plus10"]');
      expect((await page.find('[data-testid="plates"]')).textContent).toContain('Barra 20');
      await page.click('[data-testid="set-rpe-8"]');
      await page.click('[data-testid="set-superset-A"]');
      await page.click('[data-testid="rest-start"]');
      await page.click('[data-testid="rest-stop"]');
      await page.click('[data-testid="log-set"]:not([disabled])');
      await page.text(/RPE 8/u);
      await page.text(/bi-set A/u);
      const saved = await page.act(() => client.trainingSession(token, draft.id));
      expect(saved.sets).toMatchObject([{
        exerciseName: 'Supino reto',
        loadKg: 30,
        reps: 8,
        kind: 'work',
        rpe: 8,
        supersetGroup: 'A',
        plates: { barKg: 20, remainderKg: 0 },
        restSeconds: expect.any(Number),
      }]);
      await page.click('[data-testid="complete-session"]:not([disabled])');
      expect((await page.find('[data-testid="summary-tonnage"]')).textContent).toContain('240');
      expect((await page.find('[data-testid="summary-records"]')).textContent)
        .toContain('Recorde em Supino reto');
      expect(await page.act(() => client.trainingSession(token, draft.id)))
        .toMatchObject({ status: 'completed' });
    } finally {
      await page.close();
    }
  });

  test('016/FR-022 a rest day keeps the next exercise available for an early session', async () => {
    const token = await signIn('rest-day');
    const routine = await client.createRoutine(token, {
      title: 'Treino de amanhã',
      days: [{
        label: 'Dia de peito',
        lines: [{
          exerciseName: 'Supino reto', setCount: 3, repLow: 8, repHigh: 12, restSeconds: null,
        }],
      }],
    });
    const today = (await client.trainerToday(token)).week.find((day) => day.today);
    if (!today) throw new Error('Missing current day.');
    const tomorrow = (today.weekday % 7) + 1;
    await client.setTrainerPlanWeekdays(token, routine.id, [tomorrow]);
    const page = await mount('/treinos');
    try {
      expect((await page.find('[data-testid="today-day"]')).textContent).toBe('Hoje é descanso');
      expect((await page.find('[data-testid="today-next-on"]')).textContent)
        .toContain('Dia de peito');
      expect((await page.find('[data-testid="start-today"]')).textContent)
        .toContain('Adiantar este treino');
      await page.click('[data-testid="start-today"]');
      await page.find('[data-testid^="planned-"]');
      expect(page.host.querySelector('h1')?.textContent).toContain('Treino de amanhã');
      expect((await page.act(() => client.activePlan(token)))?.weekdays).toEqual([tomorrow]);
    } finally {
      await page.close();
    }
  });

  test('009/FR-008 failed reads stay distinct from an empty plan or missing exercise', async () => {
    const token = await signIn('plan-retry');
    const routine = await client.createRoutine(token, {
      title: 'Dias de força',
      days: [{
        label: 'Peito',
        lines: [{
          exerciseName: 'Supino reto', setCount: 3, repLow: 6, repHigh: 8, restSeconds: 90,
        }],
      }],
    });
    server.connectBrowser('refuse-reads');
    const plan = await mount('/treinos/plano');
    try {
      const problem = await plan.find('[data-testid="plan-error"]');
      expect(problem.getAttribute('role')).toBe('alert');
      expect(plan.host.querySelectorAll('[data-testid="empty-plan"]')).toHaveLength(0);
      server.connectBrowser();
      await plan.button('Tentar de novo', problem);
      expect((await plan.find('[data-testid^="plan-line-"] h4')).textContent).toBe('Supino reto');
      expect(plan.host.querySelector('h1')?.textContent).toBe(routine.title);
    } finally {
      server.connectBrowser();
      await plan.close();
    }

    server.connectBrowser('refuse-reads');
    const sheet = await mount('/treinos/exercicios/supino-reto');
    try {
      const problem = await sheet.find('[data-testid="catalog-error"]');
      expect(sheet.host.querySelectorAll('[data-testid="exercise-missing"]')).toHaveLength(0);
      server.connectBrowser();
      await sheet.button('Tentar de novo', problem);
      await sheet.find('[data-testid="sheet-figure"]');
      expect(sheet.host.querySelector('h1')?.textContent).toBe('Supino reto');
    } finally {
      server.connectBrowser();
      await sheet.close();
    }
  });

  test('016/FR-009 retrying exercise alternatives keeps the set targets', async () => {
    const token = await signIn('plan-substitution');
    const routine = await client.createRoutine(token, {
      title: 'Força em casa',
      days: [{
        label: 'Peito',
        lines: [{
          exerciseName: 'Supino reto', setCount: 3, repLow: 6, repHigh: 8, restSeconds: 90,
        }],
      }],
    });
    const page = await mount('/treinos/plano');
    try {
      const swap = '[data-testid^="swap-line-"]:not([disabled])';
      await page.find(swap);
      server.connectBrowser('refuse-reads');
      await page.click(swap);
      const failure = await page.find('[data-testid="alternatives-error"]');
      const read = () => page.act(() => client.trainingRoutine(token, routine.id));
      expect((await read()).days[0]?.lines[0]?.exerciseName).toBe('Supino reto');
      server.connectBrowser();
      await page.button('Tentar de novo', failure);
      const option = await page.find('[data-testid^="alternative-"]');
      const replacement = option.querySelector(':scope > span')?.textContent;
      if (!replacement) throw new Error('Unnamed exercise alternative.');
      expect(replacement).not.toBe('Supino reto');
      await page.act(async () => { option.click(); });
      await page.until(() => (
        page.host.querySelector('[data-testid^="plan-line-"] h4')?.textContent === replacement
      ), 'The replacement exercise did not appear.');
      expect((await read()).days[0]?.lines[0]).toMatchObject({
        exerciseName: replacement, setCount: 3, repLow: 6, repHigh: 8, restSeconds: 90,
      });
    } finally {
      server.connectBrowser();
      await page.close();
    }
  });
});
