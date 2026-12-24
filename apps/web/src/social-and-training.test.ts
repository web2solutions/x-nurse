import {
  afterAll, beforeAll, describe, expect, test,
} from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiClient } from '@x-nurse/contracts';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import LiveCoverageApi from '../../../tools/test-coverage/live-coverage-api';

const server = new LiveCoverageApi();
let client: ApiClient;
let colleague: string;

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
  const element = (selector: string) => {
    const node = host.querySelector(selector);
    if (!(node instanceof HTMLElement)) throw new Error(`Missing element ${selector}`);
    return node;
  };
  const find = async (selector: string) => {
    await FrontEndCoverage.waitUntilSelector(host, act, selector);
    return element(selector);
  };
  return {
    host,
    act,
    element,
    find,
    text: (pattern: RegExp) => FrontEndCoverage.waitUntilText(host, act, pattern),
    click: async (selector: string) => {
      const node = await find(selector);
      expect(node.hasAttribute('disabled')).toBe(false);
      await act(async () => { node.click(); });
    },
    fill: async (selector: string, value: string) => {
      const field = await find(selector);
      if (!(field instanceof HTMLInputElement)) throw new Error(`Missing input ${selector}`);
      await act(async () => { FrontEndCoverage.writeField(field, value); });
      return field;
    },
    close: async () => {
      await act(async () => { root.unmount(); });
      cache.clear();
      host.remove();
    },
  };
}

async function publish(author: string) {
  const documents = await client.legalPending(author);
  await documents.reduce(async (previous, document) => {
    await previous;
    await client.acceptLegal(author, document.kind, document.version);
  }, Promise.resolve());
  const draft = await client.openTrainingSession(author);
  await client.logTrainingSet(author, draft.id, {
    exerciseName: 'Supino reto', loadKg: 72, reps: 8, kind: 'work',
  });
  await client.completeTrainingSession(author, draft.id);
  const post = await client.publishTrainingPost(author, draft.id);
  const code = await client.issueFollowCode(author);
  return { author, post, code };
}

describe('024/T-007 024/FR-006 member training', () => {
  beforeAll(async () => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    FrontEndCoverage.ensureDom();
    await server.start();
    // Register the author before connecting the browser so its cookies stay with the follower.
    colleague = await server.registerMember('training-author@example.test');
    client = new ApiClient(server.origin, fetch);
    server.connectBrowser();
  }, 300_000);

  afterAll(async () => { await server.stop(); });

  test('007/AC-008.2 only an accepted follower can open, like and comment on a workout', async () => {
    const { author, post, code } = await publish(colleague);
    const row = `[data-testid="outgoing-${post.authorId}"]`;
    const feed = `[data-testid="feed-${post.authorId}"]`;
    const request = await mount('/treinos/social');
    try {
      const input = await request.fill('[data-testid="follow-code-input"]', ` ${code} `);
      await request.click('[data-testid="request-follow"]');
      expect((await request.find(row)).textContent).toContain('pendente');
      expect(input.value).toBe('');
      expect(request.host.querySelector(feed)).toBeNull();
    } finally {
      await request.close();
    }

    const [follow] = await client.trainingFollows(author);
    if (!follow) throw new Error('The follow request did not reach the author.');
    const member = await client.trainingPreferences(server.memberToken);
    expect(follow.followerId).toBe(member.memberId);
    await expect(client.trainingFeed(server.memberToken, post.authorId))
      .rejects.toMatchObject({ status: 403 });
    await client.answerFollow(author, follow.id, 'accepted');
    const page = await mount('/treinos/social');
    try {
      await page.click(feed);
      const published = `[data-testid="post-${post.id}"]`;
      const preview = await page.find(published);
      expect(preview.textContent).toContain('Supino reto 1×');
      await page.click(published);
      await page.text(/Supino reto: 1 séries · repetições 8/u);
      expect(page.host.textContent).not.toContain('72 kg');
      await page.click('[data-testid="react-like"]');
      await page.text(/Curtido · 1/u);
      const message = 'Bom treino <strong>hoje</strong>';
      const field = await page.fill('[data-testid="comment-input"]', ` ${message} `);
      await page.click('[data-testid="send-comment"]');
      const comment = await page.find('li[data-testid^="comment-"]');
      expect(comment.textContent).toBe(message);
      expect(comment.querySelector('strong')).toBeNull();
      expect(field.value).toBe('');
      const saved = await page.act(() => client.trainingPost(server.memberToken, post.id));
      expect(saved.reacted).toBe(true);
      expect(saved.comments).toHaveLength(1);
      await page.click(`[data-testid="withdraw-${post.authorId}"]`);
      await page.text(/retirado/u);
      expect(page.host.querySelector(feed)).toBeNull();
    } finally {
      await page.close();
    }
    expect(await client.trainingFollows(author)).toMatchObject([{ status: 'withdrawn' }]);
    await expect(client.trainingPost(server.memberToken, post.id))
      .rejects.toMatchObject({ status: 403 });
  });

  test('016/AC-021.1 weekly plan statistics reflect completed sessions and previous bests', async () => {
    const token = server.memberToken;
    const plan = await client.createRoutine(token, {
      title: 'Força no supino',
      days: [{
        label: 'Dia de peito',
        lines: [{
          exerciseName: 'Supino reto', setCount: 1, repLow: 6, repHigh: 6, restSeconds: 90,
        }],
      }],
    });
    const day = plan.days[0];
    if (!day) throw new Error('Missing routine day.');
    await client.setTrainerPlanWeekdays(token, plan.id, [1, 2, 3, 4, 5, 6, 7]);
    const train = async (reps: number, kneeReps: number, withBenchPress: boolean) => {
      const draft = await client.openTrainingSession(token, { routineDayId: day.id });
      if (withBenchPress) {
        await client.logTrainingSet(token, draft.id, {
          exerciseName: 'Supino reto', loadKg: 80, reps: 6, kind: 'work',
        });
      }
      await client.logTrainingSet(token, draft.id, {
        exerciseName: 'Flexão de braço', loadKg: 0, reps, kind: 'work',
      });
      await client.logTrainingSet(token, draft.id, {
        exerciseName: 'Flexão com joelhos apoiados', loadKg: 0, reps: kneeReps, kind: 'work',
      });
      await client.completeTrainingSession(token, draft.id);
    };
    // Same-day workouts have no guaranteed display order. One variation improves either way.
    await train(12, 8, true);
    await train(8, 12, false);
    const { records } = await client.trainerPlanStats(token, plan.id);
    expect(records).toMatchObject([{ measure: 'reps', reps: 12 }]);
    const [best] = records;
    if (!best) throw new Error('Missing repetition record.');
    const today = await mount('/treinos');
    try {
      const recent = await today.find('[data-testid^="record-flexao"]');
      expect(recent.textContent).toContain(best.exerciseName);
      expect(recent.textContent).toContain('12 repetições');
      expect(recent.getAttribute('href'))
        .toMatch(/^\/treinos\/exercicios\/flexao(-joelhos)?#historico$/u);
    } finally {
      await today.close();
    }
    await client.archiveTrainerPlan(token, plan.id);
    const page = await mount(`/treinos/planos/${plan.id}`);
    try {
      await page.find('[data-testid="stats-adherence-chart"]');
      expect(page.element('[data-testid="plan-stats-head"]').textContent).toContain('Arquivado');
      // Archiving excludes the final day from the scheduled span, retaining all completed sets.
      expect(page.element('[data-testid="stats-sessions"]').textContent).toContain('2 de 0');
      expect(page.element('[data-testid="stats-sets"]').textContent).toContain('5');
      expect(page.element('[data-testid="stats-tonnage"]').textContent).toContain('480 kg');
      expect(page.element('[data-testid="stats-muscles"] li').textContent).toMatch(/peito/iu);
      expect(page.element('[data-testid="strength-chart"]').textContent).toContain('96 kg');
      const record = await page.find('[data-testid="stats-records"] a[href*="flexao"]');
      expect(record.textContent).toContain(best.exerciseName);
      expect(record.textContent).toContain('12 repetições');
      const table = '[data-testid="stats-adherence-table"]';
      await page.click(`${table} summary`);
      const cells = page.element(`${table} tbody tr`).children;
      expect([cells[1]?.textContent, cells[2]?.textContent]).toEqual(['0', '0']);
      expect(page.host.querySelector('[data-testid="stats-empty"]')).toBeNull();
    } finally {
      await page.close();
    }
  });

  test('016/AC-009.1 plan edits persist and the last exercise remains in a day', async () => {
    const token = server.memberToken;
    await client.activateTrainerPlan(token, server.routineId);
    await client.setTrainerPlanWeekdays(token, server.routineId, [1, 3]);
    const page = await mount('/treinos/plano');
    const readPlan = () => page.act(() => client.activePlan(token));
    try {
      const line = '[data-testid^="plan-line-"]';
      await page.find(line);
      await page.click('[data-testid="weekday-3"]');
      await page.find('[data-testid="weekday-1"][disabled]');
      expect((await readPlan())?.weekdays).toEqual([1]);
      await page.click('[data-testid^="remove-line-"]');
      expect(page.element(`${line} h4`).textContent).toBe('Supino reto');
      await page.click('[data-testid^="sets-"][data-testid$="-up"]');
      await page.text(/1 exercícios · 4 séries/u);
      expect((await readPlan())?.days[0]?.lines[0]?.setCount).toBe(4);
      await page.click('[data-testid="plan-add-line"]');
      await page.click('[data-testid="pick-supino-reto-halteres"]');
      await page.text(/2 exercícios · 7 séries/u);
      expect(page.element(`${line}:last-child h4`).textContent).toBe('Supino reto com halteres');
      await page.click(`${line}:last-child [data-testid^="remove-line-"]`);
      await page.text(/1 exercícios · 4 séries/u);
      await page.click('[data-testid="plan-add-day"]');
      await page.text(/Dia B/u);
      expect((await readPlan())?.days.map((day) => day.label)).toEqual(['Dia A', 'Dia B']);
      await page.click('[role="tab"]:last-child');
      expect(page.element('[role="tabpanel"] h3').textContent).toBe('Dia B');
      await page.click('[data-testid="plan-remove-day"]');
      await page.find('[data-testid="plan-remove-day"][disabled]');
      const changed = await readPlan();
      expect(changed?.days).toMatchObject([{
        label: 'Dia A', lines: [{ exerciseName: 'Supino reto', setCount: 4 }],
      }]);
    } finally {
      await page.close();
    }
  });
});
