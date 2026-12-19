import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import type { Sequelize } from 'sequelize';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

type Rig = {
  base: string;
  database: Sequelize;
  container: Container;
  server: Server;
  sent: string[];
};

async function startRig(): Promise<Rig> {
  const database = await dryRunDatabase();
  await migrateUp(database, migrationsDirectory);
  const sent: string[] = [];
  const container = new Container(env, () => database, async (_url, init) => {
    sent.push(String(init.body));
    return new Response('{}', { status: 200 });
  });
  const server = container.server().create();
  const base = await listen(server);
  return {
    base, database, container, server, sent,
  };
}

async function stopRig(rig: Rig): Promise<void> {
  await new Promise((resolve) => { rig.server.close(resolve); });
  await rig.container.close();
}

type Caller = (method: string, path: string, token?: string, body?: unknown) => Promise<Response>;

function callerOf(base: string): Caller {
  return (method, path, token, body) => fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Signs a member up, confirms the e-mail, and returns the access token. */
async function member(call: Caller, sent: string[], email: string): Promise<string> {
  const before = sent.length;
  const credentials = { email, password: 'correct horse battery', timeZone: 'UTC' };
  expect((await call('POST', '/v1/app/auth/sign-up', undefined, credentials)).status).toBe(202);
  const link = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[before]!).Text as string);
  expect((await call('POST', '/v1/app/auth/confirm', undefined, { token: link![1] })).status).toBe(200);
  const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
  return (await signed.json() as { accessToken: string }).accessToken;
}

type PlanBody = {
  plan: {
    id: string;
    title: string;
    answers: { goal: string; daysPerWeek: number };
    days: {
      id: string;
      label: string;
      lines: { id: string; exerciseName: string; setCount: number; restSeconds: number | null }[];
    }[];
  } | null;
};

const answers = {
  goal: 'hypertrophy', daysPerWeek: 4, sessionMinutes: 45, equipment: 'gym', level: 'intermediate',
};

describe('personal trainer routes (016/T-104, FR-001, FR-006..FR-010, FR-015..FR-017)', () => {
  it('builds a plan by taps, edits it, and reads Today, evolution, and performance', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'treino@example.com');

      const catalog = await (await call('GET', '/v1/app/training/catalog', token)).json() as {
        exercises: { slug: string; steps: string[] }[];
      };
      expect(catalog.exercises.length).toBeGreaterThanOrEqual(150);
      expect(catalog.exercises.every((entry) => entry.steps.length > 0)).toBe(true);

      const preview = await call('POST', '/v1/app/training/plan/preview', token, answers);
      expect(preview.status).toBe(200);
      const week = await preview.json() as { days: { lines: { slug: string }[] }[] };
      expect(week.days).toHaveLength(4);
      expect(week.days[0]!.lines).toHaveLength(5);

      const firstSlug = week.days[0]!.lines[0]!.slug;
      const alternatives = await (await call('GET', `/v1/app/training/plan/alternatives?slug=${firstSlug}&equipment=gym`, token)).json() as { slugs: string[] };
      expect(alternatives.slugs.length).toBeGreaterThan(0);
      expect(alternatives.slugs).not.toContain(firstSlug);

      expect((await (await call('GET', '/v1/app/training/plan', token)).json()))
        .toEqual({ plan: null });
      const saved = await call('POST', '/v1/app/training/plan', token, {
        answers, swaps: [{ day: 0, position: 0, slug: alternatives.slugs[0] }],
      });
      expect(saved.status).toBe(201);
      const { plan } = await saved.json() as PlanBody;
      expect(plan?.answers).toMatchObject({ goal: 'hypertrophy', daysPerWeek: 4 });
      expect(plan?.title).toBe('Hipertrofia · 4 dias');
      expect(plan?.days).toHaveLength(4);
      const line = plan!.days[0]!.lines[0]!;
      const read = await (await call('GET', '/v1/app/training/plan', token)).json() as PlanBody;
      expect(read.plan?.id).toBe(plan!.id);

      const numbers = await call('PATCH', `/v1/app/training/plan/lines/${line.id}`, token, {
        kind: 'numbers', setCount: line.setCount + 1, repLow: 8, repHigh: 12, restSeconds: 90,
      });
      expect(numbers.status).toBe(200);
      const changed = await numbers.json() as PlanBody;
      expect(changed.plan?.days[0]?.lines[0]).toMatchObject({
        setCount: line.setCount + 1, restSeconds: 90,
      });
      const moved = await (await call('PATCH', `/v1/app/training/plan/lines/${line.id}`, token, {
        kind: 'move', direction: 'down',
      })).json() as PlanBody;
      expect(moved.plan?.days[0]?.lines[1]?.id).toBe(line.id);
      const refused = await call('PATCH', `/v1/app/training/plan/lines/${line.id}`, token, {
        kind: 'numbers', setCount: 0, repLow: 8, repHigh: 12, restSeconds: 90,
      });
      expect(refused.status).toBe(400);
      expect((await call('PATCH', '/v1/app/training/plan/lines/unknown', token, {
        kind: 'move', direction: 'up',
      })).status).toBe(404);

      const todayResponse = await call('GET', '/v1/app/training/today', token);
      const today = await todayResponse.json() as {
        plan: { id: string } | null; next: { label: string } | null; week: unknown[];
      };
      expect(today).toMatchObject({ plan: { id: plan!.id } });
      expect(today.next?.label).toBe(plan!.days[0]!.label);
      expect(today.week).toHaveLength(7);

      const evolution = await (await call('GET', '/v1/app/training/evolution?weeks=4', token))
        .json() as { period: { weeks: number }; weeks: unknown[]; goal: string };
      expect(evolution.period.weeks).toBe(4);
      expect(evolution.weeks).toHaveLength(4);
      expect(evolution.goal).toBe('hypertrophy');
      const performance = await call('GET', '/v1/app/training/performance', token);
      expect(performance.status).toBe(200);
      expect(await performance.json()).toMatchObject({ facts: expect.any(Array) });

      // A second plan replaces the first; another account reads nothing of it.
      const health = await (await call('POST', '/v1/app/training/plan', token, {
        answers: { ...answers, goal: 'health', daysPerWeek: 2 }, swaps: [],
      })).json() as PlanBody;
      expect(health.plan?.id).not.toBe(plan!.id);

      // 016/FR-020..FR-022: both plans are listed, one is active, and the old one comes back.
      type Summary = { id: string; active: boolean; archivedAt: string | null; weekdays: number[] };
      const listed = await (await call('GET', '/v1/app/training/plans', token))
        .json() as { plans: Summary[] };
      expect(listed.plans.map((one) => [one.id, one.active])).toEqual([
        [health.plan!.id, true], [plan!.id, false],
      ]);
      expect(listed.plans[0]!.weekdays).toEqual([1, 4]);
      expect((await call('POST', `/v1/app/training/plans/${plan!.id}/activate`, token)).status)
        .toBe(204);
      expect((await (await call('GET', '/v1/app/training/plan', token)).json() as PlanBody)
        .plan?.id).toBe(plan!.id);
      expect((await call('PUT', `/v1/app/training/plans/${plan!.id}/weekdays`, token, {
        weekdays: [2, 4, 6],
      })).status).toBe(204);
      expect((await call('PUT', `/v1/app/training/plans/${plan!.id}/weekdays`, token, {
        weekdays: [],
      })).status).toBe(400);
      const stats = await call('GET', `/v1/app/training/plans/${plan!.id}/stats`, token);
      expect(stats.status).toBe(200);
      expect(await stats.json()).toMatchObject({
        plan: { id: plan!.id, active: true, weekdays: [2, 4, 6] },
        workSets: 0,
        adherence: expect.any(Array),
      });
      expect((await call('POST', `/v1/app/training/plans/${health.plan!.id}/archive`, token)).status)
        .toBe(204);
      const archived = await (await call('GET', '/v1/app/training/plans', token))
        .json() as { plans: Summary[] };
      expect(archived.plans.find((one) => one.id === health.plan!.id)?.archivedAt)
        .toEqual(expect.any(String));

      // A malformed id names no plan: 404, never a SQL error; signed out it stays 401.
      expect((await call('GET', '/v1/app/training/plans/nao-e-um-id/stats', token)).status)
        .toBe(404);
      expect((await call('POST', '/v1/app/training/plans/nao-e-um-id/activate', token)).status)
        .toBe(404);
      expect((await call('GET', '/v1/app/training/plans/nao-e-um-id/stats', '')).status)
        .toBe(401);

      const other = await member(call, rig.sent, 'outra@example.com');
      expect((await call('POST', `/v1/app/training/plans/${plan!.id}/activate`, other)).status)
        .toBe(404);
      expect((await call('POST', `/v1/app/training/plans/${plan!.id}/archive`, other)).status)
        .toBe(404);
      expect((await call('PUT', `/v1/app/training/plans/${plan!.id}/weekdays`, other, {
        weekdays: [1],
      })).status).toBe(404);
      expect((await call('GET', `/v1/app/training/plans/${plan!.id}/stats`, other)).status)
        .toBe(404);
      expect(await (await call('GET', '/v1/app/training/plans', other)).json()).toEqual({ plans: [] });
      expect(await (await call('GET', '/v1/app/training/plan', other)).json()).toEqual({ plan: null });
      expect((await call('PATCH', `/v1/app/training/plan/lines/${line.id}`, other, {
        kind: 'move', direction: 'up',
      })).status).toBe(404);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('refuses a missing session and malformed taps', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      expect((await call('GET', '/v1/app/training/catalog')).status).toBe(401);
      expect((await call('GET', '/v1/app/training/today', 'not-a-token')).status).toBe(401);
      const token = await member(call, rig.sent, 'taps@example.com');
      const bad = await call('POST', '/v1/app/training/plan/preview', token, {
        ...answers, daysPerWeek: 7,
      });
      expect(bad.status).toBe(400);
      expect(await bad.json()).toEqual({ code: 'validation_failed', fields: ['daysPerWeek'] });
      expect((await call('POST', '/v1/app/training/plan', token, {
        answers, swaps: [{ day: 0, position: 0, slug: 'nao-existe' }],
      })).status).toBe(400);
      expect((await call('POST', '/v1/app/training/plan', token, { answers: {} })).status)
        .toBe(400);
      expect((await call('PATCH', '/v1/app/training/plan/lines/x', token, { kind: 'jump' })).status)
        .toBe(400);
      expect((await call('GET', '/v1/app/training/plan/alternatives?slug=x', token)).status)
        .toBe(400);
      expect((await call('GET', '/v1/app/training/evolution?weeks=5', token)).status).toBe(400);
      expect((await call('GET', '/v1/app/training/performance?weeks=0', token)).status).toBe(400);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);
});
