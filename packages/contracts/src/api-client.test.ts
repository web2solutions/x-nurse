import { describe, expect, it } from 'bun:test';
import ApiClient, { type FetchLike } from './api-client';
import type { CatalogEntryView } from './trainer';

function answering(status: number, body: unknown, seen: string[] = []): FetchLike {
  return async (input) => {
    seen.push(input);
    return new Response(JSON.stringify(body), { status });
  };
}

describe('api client', () => {
  it('reads the health answer from the API base url', async () => {
    const seen: string[] = [];
    const body = { status: 'ok', database: 'ok' } as const;
    const client = new ApiClient('http://api.test/', answering(200, body, seen));
    await expect(client.health()).resolves.toEqual(body);
    expect(seen).toEqual(['http://api.test/v1/health']);
  });

  it('returns the degraded answer when the database is unavailable', async () => {
    const body = { status: 'degraded', database: 'unavailable' } as const;
    await expect(new ApiClient('', answering(503, body)).health()).resolves.toEqual(body);
  });

  it('fails on any other error status or a body outside the contract', async () => {
    await expect(new ApiClient('', answering(500, {})).health())
      .rejects.toThrow('HTTP 500');
    await expect(new ApiClient('', answering(200, { status: 'fine' })).health())
      .rejects.toThrow();
  });

  it('rejects extra private fields in public training catalog responses (007/AC-015.4)', async () => {
    const programs = new ApiClient('', answering(200, {
      robots: 'noindex', programs: [{ id: 'p1', title: 'P', sourceKey: 'private' }],
    }));
    const exercises = new ApiClient('', answering(200, {
      robots: 'noindex', exercises: [{ name: 'E', normalizedName: 'e', memberId: 'private' }],
    }));
    await expect(programs.publicProgramCatalog()).rejects.toThrow();
    await expect(exercises.publicExerciseCatalog()).rejects.toThrow();
  });

  it('calls the customer auth routes and turns refusals into ApiFailure', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const answers: [number, unknown][] = [
      [202, { status: 'confirmation_required' }],
      [200, { status: 'confirmed' }],
      [200, {
        accessToken: 't', accessExpiresAt: '2026-12-07T10:15:00.000Z', email: 'a@b.c', csrfToken: 'csrf-1',
      }],
      [200, { email: 'a@b.c', csrfToken: 'csrf-1' }],
      [200, {
        accessToken: 'u', accessExpiresAt: '2026-12-07T10:30:00.000Z', email: 'a@b.c', csrfToken: 'csrf-2',
      }],
      [200, { email: 'a@b.c', hasPassword: true, googleLinked: false }],
      [204, null],
      [401, { code: 'invalid_credentials', fields: [] }],
      [500, 'not json shape'],
    ];
    const client = new ApiClient('http://api.test/', async (url, init) => {
      calls.push({ url, init });
      const [status, body] = answers.shift()!;
      return new Response(status === 204 ? null : JSON.stringify(body), { status });
    });
    await client.signUp({ email: 'a@b.c', password: 'long enough password', timeZone: 'UTC' });
    await client.confirm('token');
    await expect(client.signIn({ email: 'a@b.c', password: 'p' })).resolves.toMatchObject({ accessToken: 't' });
    await expect(client.session()).resolves.toEqual({ email: 'a@b.c', csrfToken: 'csrf-1' });
    await expect(client.renew()).resolves.toMatchObject({ accessToken: 'u' });
    await expect(client.me('t')).resolves.toEqual({
      email: 'a@b.c', hasPassword: true, googleLinked: false,
    });
    await client.signOut();
    await expect(client.signIn({ email: 'a@b.c', password: 'p' })).rejects.toMatchObject({
      name: 'ApiFailure', status: 401, code: 'invalid_credentials', fields: [],
    });
    await expect(client.renew()).rejects.toMatchObject({ status: 500, code: 'unexpected' });
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/app/auth/sign-up',
      'http://api.test/v1/app/auth/confirm',
      'http://api.test/v1/app/auth/sign-in',
      'http://api.test/v1/app/auth/session',
      'http://api.test/v1/app/auth/renew',
      'http://api.test/v1/app/me',
      'http://api.test/v1/app/auth/sign-out',
      'http://api.test/v1/app/auth/sign-in',
      'http://api.test/v1/app/auth/renew',
    ]);
    expect(calls.every((call) => call.init?.credentials === 'include')).toBe(true);
    expect((calls[5]!.init?.headers as Record<string, string>).authorization).toBe('Bearer t');
  });

  it('echoes the CSRF marker cookie as a header on the cookie routes (XNU-42)', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const session = {
      accessToken: 't',
      accessExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      email: 'a@b.c',
      csrfToken: 'csrf-mem',
    };
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(session), { status: 200 });
    });
    const globalScope = globalThis as { document?: { cookie: string } };
    globalScope.document = { cookie: 'other=x; __Host-xn_csrf=marker-1' };
    try {
      await client.renew();
      await client.signOut();
    } finally {
      delete globalScope.document;
    }
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/app/auth/renew',
      'http://api.test/v1/app/auth/sign-out',
    ]);
    expect((calls[0]!.init?.headers as Record<string, string>)['x-csrf-token']).toBe('marker-1');
    expect((calls[1]!.init?.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-mem');
  });

  it('calls change-password with the CSRF marker and validates the answer (002/FR-029, FR-030)', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const answers: [number, unknown][] = [
      [200, { status: 'changed' }],
      [401, { code: 'invalid_credentials', fields: [] }],
      [400, { code: 'password_breached', fields: ['password'] }],
      [200, { status: 'unexpected' }],
    ];
    const client = new ApiClient('http://api.test/', async (url, init) => {
      calls.push({ url: String(url), init });
      const [status, body] = answers.shift()!;
      return new Response(JSON.stringify(body), { status });
    });
    const globalScope = globalThis as { document?: { cookie: string } };
    globalScope.document = { cookie: '__Host-xn_csrf=marker-9' };
    try {
      const input = { currentPassword: 'correct horse battery', password: 'a brand new passphrase' };
      await expect(client.changePassword(input)).resolves.toBeUndefined();
      await expect(client.changePassword(input)).rejects.toMatchObject({
        name: 'ApiFailure', status: 401, code: 'invalid_credentials',
      });
      await expect(client.changePassword(input)).rejects.toMatchObject({
        name: 'ApiFailure', status: 400, code: 'password_breached',
      });
      await expect(client.changePassword(input)).rejects.toThrow();
    } finally {
      delete globalScope.document;
    }
    expect(calls).toHaveLength(4);
    calls.forEach((call) => {
      expect(call.url).toBe('http://api.test/v1/app/auth/change-password');
      expect(call.init?.method).toBe('POST');
      expect(call.init?.credentials).toBe('include');
      expect((call.init?.headers as Record<string, string>)['x-csrf-token']).toBe('marker-9');
      expect(JSON.parse(String(call.init?.body))).toEqual({
        currentPassword: 'correct horse battery', password: 'a brand new passphrase',
      });
    });
  });

  it('lists and ends account sessions with the bearer and the CSRF marker (018)', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const session = {
      id: '11111111-1111-4111-8111-111111111111',
      device: 'Mac · Chrome',
      signedInAt: '2026-12-20T12:00:00.000Z',
      lastUsedAt: '2026-12-20T12:05:00.000Z',
      current: true,
    };
    const answers: [number, unknown][] = [
      [200, { sessions: [session] }],
      [204, null],
      [204, null],
      [403, { code: 'reauth_failed', fields: [] }],
    ];
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({ url: String(url), init });
      const [status, body] = answers.shift()!;
      return new Response(body === null ? '' : JSON.stringify(body), { status });
    });
    const globalScope = globalThis as { document?: { cookie: string } };
    globalScope.document = { cookie: '__Host-xn_csrf=marker-3' };
    try {
      await expect(client.listSessions('access-1')).resolves.toEqual([session]);
      await expect(client.endSession('access-1', session.id, { password: 'correct horse battery' }))
        .resolves.toBeUndefined();
      await expect(client.endAllSessions('access-1', { password: 'correct horse battery' }))
        .resolves.toBeUndefined();
      await expect(client.endAllSessions('access-1', { password: 'wrong password' }))
        .rejects.toMatchObject({ name: 'ApiFailure', status: 403, code: 'reauth_failed' });
    } finally {
      delete globalScope.document;
    }
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/app/auth/sessions',
      `http://api.test/v1/app/auth/sessions/${session.id}/end`,
      'http://api.test/v1/app/auth/sessions/end-all',
      'http://api.test/v1/app/auth/sessions/end-all',
    ]);
    expect((calls[0]!.init?.headers as Record<string, string>).authorization).toBe('Bearer access-1');
    expect((calls[1]!.init?.headers as Record<string, string>)['x-csrf-token']).toBe('marker-3');
    expect(JSON.parse(String(calls[2]!.init?.body))).toEqual({ password: 'correct horse battery' });
  });

  it('calls the recovery routes and turns a bad token into ApiFailure (002/FR-004)', async () => {
    const calls: string[] = [];
    const answers: [number, unknown][] = [
      [202, { status: 'recovery_sent' }],
      [200, { status: 'reset' }],
      [400, { code: 'invalid_token', fields: [] }],
    ];
    const client = new ApiClient('http://api.test', async (url) => {
      calls.push(url);
      const [status, body] = answers.shift()!;
      return new Response(JSON.stringify(body), { status });
    });
    await client.forgotPassword({ email: 'a@b.c' });
    await client.resetPassword({ token: 'tok', password: 'a brand new passphrase' });
    await expect(client.resetPassword({ token: 'tok', password: 'a brand new passphrase' }))
      .rejects.toMatchObject({ name: 'ApiFailure', status: 400, code: 'invalid_token' });
    expect(calls).toEqual([
      'http://api.test/v1/app/auth/forgot-password',
      'http://api.test/v1/app/auth/reset-password',
      'http://api.test/v1/app/auth/reset-password',
    ]);
  });

  it('calls the operator routes with the bearer session token (003/FR-002)', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const replies: [number, unknown][] = [
      [200, { status: 'code_required' }],
      [200, {
        status: 'signed_in',
        token: 't',
        email: 'root@example.com',
        roles: ['super admin'],
        csrfToken: 'op-csrf',
      }],
      [200, { email: 'root@example.com', roles: ['super admin'] }],
      [200, {
        status: 'signed_in',
        token: 't2',
        email: 'root@example.com',
        roles: ['super admin'],
        csrfToken: 'op-csrf-2',
      }],
      [204, null],
      [401, { code: 'session_ended', fields: [] }],
    ];
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({ url, init });
      const [status, body] = replies.shift()!;
      return new Response(body === null ? null : JSON.stringify(body), { status });
    });
    await expect(client.adminSignIn({ email: 'root@example.com', password: 'operator long password' }))
      .resolves.toEqual({ status: 'code_required' });
    await expect(client.adminEnroll('ticket', '123456')).resolves.toMatchObject({ token: 't' });
    await expect(client.adminMe('t')).resolves.toEqual({ email: 'root@example.com', roles: ['super admin'] });
    await expect(client.adminRenew()).resolves.toMatchObject({ token: 't2' });
    await client.adminSignOut('t');
    await expect(client.adminMe('t')).rejects.toMatchObject({ status: 401, code: 'session_ended' });
    expect(calls.map((call) => call.url)).toEqual([
      'http://api.test/v1/admin/auth/sign-in',
      'http://api.test/v1/admin/auth/enroll',
      'http://api.test/v1/admin/me',
      'http://api.test/v1/admin/auth/renew',
      'http://api.test/v1/admin/auth/sign-out',
      'http://api.test/v1/admin/me',
    ]);
    expect((calls[3]!.init!.headers as Record<string, string>)['x-csrf-token']).toBe('op-csrf');
    expect((calls[4]!.init!.headers as Record<string, string>).authorization).toBe('Bearer t');
    expect((calls[4]!.init!.headers as Record<string, string>)['x-csrf-token']).toBe('op-csrf-2');
  });
});

describe('trainingPath', () => {
  it('fills camelCase parameters and encodes the value', async () => {
    const { trainingPath, trainingPaths } = await import('./training');
    expect(trainingPath(trainingPaths.memberFeed, { authorId: 'a b/c' }))
      .toBe('/v1/app/training/feed/a%20b%2Fc');
    expect(trainingPath(trainingPaths.memberPost, { id: 'p-1' }))
      .toBe('/v1/app/training/posts/p-1');
  });
});

describe('training api client (007)', () => {
  const line = {
    exerciseName: 'Supino', setCount: 3, repLow: 6, repHigh: 10, restSeconds: 90,
  };
  const routine = {
    id: 'r1',
    memberId: 'm1',
    title: 'T',
    createdAt: '2026-12-07T00:00:00.000Z',
    days: [{ id: 'd1', label: 'A', lines: [{ id: 'l1', ...line, targetLoadKg: null }] }],
  };
  const session = {
    id: 's1',
    memberId: 'm1',
    status: 'draft',
    localDay: '2026-12-07',
    routineId: null,
    routineDayId: null,
    routineTitle: null,
    updatedAt: '2026-12-07T00:00:00.000Z',
    completedAt: null,
    sets: [],
  };
  const setRecord = {
    id: 'st1',
    sessionId: 's1',
    position: 1,
    exerciseName: 'Supino',
    primaryMuscle: 'peito',
    loadKg: 60,
    reps: 8,
    kind: 'work',
    rpe: null,
    supersetGroup: null,
    restSeconds: null,
    plates: null,
  };
  const preferences = {
    memberId: 'm1', barKg: 20, loadStepKg: 2.5, shareWithOwner: false, followCode: null,
  };
  const follow = {
    id: 'f1',
    authorId: 'a1',
    followerId: 'm1',
    status: 'accepted',
    blockedAt: null,
    createdAt: '2026-12-07T00:00:00.000Z',
  };
  const post = {
    id: 'p1',
    authorId: 'a1',
    sessionId: 's1',
    localDay: '2026-12-07',
    routineTitle: null,
    lines: [{ exerciseName: 'Supino', setCount: 3, reps: [8, 8, 8] }],
    publishedAt: '2026-12-07T00:00:00.000Z',
    withdrawnAt: null,
  };
  const comment = {
    id: 'c1',
    postId: 'p1',
    authorId: 'a1',
    body: 'bom',
    html: 'bom',
    createdAt: '2026-12-07T00:00:00.000Z',
  };
  const adminProgram = {
    id: 'pr1',
    title: 'P',
    sourceKey: 'src',
    externalId: 'x1',
    retiredAt: null,
    operatorEditedAt: null,
    confirmedFields: [],
    days: [{ id: 'd1', label: 'A', lines: [{ id: 'l1', ...line }] }],
  };
  const adminExercise = {
    id: 'e1',
    name: 'Supino',
    normalizedName: 'supino',
    primaryMuscle: 'peito',
    muscleConfirmed: true,
    conflictingMuscle: null,
    equipment: 'barra',
    retiredAt: null,
  };

  it('calls the personal trainer routes with the contract shape (016/FR-006..FR-017)', async () => {
    const calls: { url: string; method: string; body: string | null }[] = [];
    const answers = {
      goal: 'strength', daysPerWeek: 3, sessionMinutes: 60, equipment: 'gym', level: 'beginner',
    } as const;
    const plan = {
      ...routine, answers, origin: 'wizard', weekdays: [1, 3, 5], archivedAt: null,
    };
    const entry: CatalogEntryView = {
      slug: 'supino-reto',
      name: 'Supino reto',
      nameEn: 'Barbell bench press',
      family: 'bench',
      pattern: 'horizontal-push',
      primaryMuscle: 'chest',
      secondaryMuscles: ['arms'],
      equipment: 'barbell',
      level: 'beginner',
      movement: 'bench-press',
      load: 'hands',
      steps: ['Deite.'],
      tips: ['Respire.'],
      mistakes: ['Quicar.'],
      alternatives: ['supino-reto-halteres'],
    };
    const week = {
      localDay: '2026-12-14', weekday: 1, today: false, status: 'done',
    };
    const summary = {
      id: 'r1',
      title: 'Força · 3 dias',
      origin: 'wizard',
      answers,
      weekdays: [1, 3, 5],
      dayLabels: ['A'],
      exerciseCount: 1,
      createdAt: '2026-12-01T10:00:00.000Z',
      active: true,
      archivedAt: null,
      firstDay: '2026-12-01',
      lastDay: '2026-12-18',
      sessionsDone: 5,
      sessionsPlanned: 7,
    };
    const replies: unknown[] = [
      { exercises: [entry] },
      {
        days: [{
          label: 'A',
          focus: 'full',
          lines: [{
            slug: 'supino-reto', setCount: 3, repLow: 5, repHigh: 8, restSeconds: 150,
          }],
        }],
      },
      { slugs: ['supino-reto-halteres'] },
      { plan: null },
      { plan },
      { plan },
      {
        plan: {
          id: 'r1', title: 'Força · 3 dias', origin: 'wizard', answers, weekdays: [1, 3, 5],
        },
        next: routine.days[0],
        nextOn: '2026-12-16',
        trainsToday: false,
        trainedToday: false,
        week: [week],
        doneThisWeek: 1,
        plannedThisWeek: 3,
        streakWeeks: 0,
        records: [
          {
            localDay: '2026-12-14', exerciseName: 'Supino reto', measure: 'load', estimateKg: 80,
          },
          {
            localDay: '2026-12-14', exerciseName: 'Barra fixa', measure: 'reps', reps: 10,
          },
        ],
      },
      {
        period: { from: '2026-11-23', to: '2026-12-20', weeks: 4 },
        weeks: [{
          weekStart: '2026-12-14', sessions: 1, tonnageKg: 1000, workSets: 9, meanRpe: 8, setsByMuscle: { chest: 9 },
        }, {
          weekStart: '2026-12-07', sessions: 0, tonnageKg: null, workSets: null, meanRpe: null, setsByMuscle: null,
        }],
        trends: [{ exerciseName: 'Supino reto', points: [{ localDay: '2026-12-14', estimateKg: 80, bestLoadKg: 70 }], bestEstimateKg: 80 }],
        records: [],
        bodyWeight: [{ localDay: '2026-12-14', weightKg: 80 }],
        plannedPerWeek: 3,
        goal: 'strength',
        weeklySetRange: { low: 6, high: 12 },
        means: { sessions: 1, tonnageKg: 1000, meanRpe: 8 },
      },
      {
        facts: [
          {
            kind: 'plateau', exerciseName: 'Supino reto', sessions: 3, bestKg: 80,
          },
          {
            kind: 'consistency', done: 3, planned: 4, percent: 75,
          },
        ],
      },
      { plans: [summary] },
      {
        plan: summary,
        adherence: [{ weekStart: '2026-12-14', done: 2, planned: 3 }],
        weeks: [],
        trends: [],
        records: [],
        tonnageKg: 1000,
        workSets: 9,
        setsByMuscle: { chest: 9 },
      },
      null,
      null,
      null,
    ];
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({ url, method: init?.method ?? 'GET', body: (init?.body as string | undefined) ?? null });
      const reply = replies.shift();
      return reply === null
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify(reply), { status: 200 });
    });
    await expect(client.trainerCatalog('t')).resolves.toEqual([entry]);
    await expect(client.previewPlan('t', answers)).resolves.toMatchObject({ days: [{ label: 'A' }] });
    await expect(client.planAlternatives('t', 'supino-reto', 'gym')).resolves.toEqual(['supino-reto-halteres']);
    await expect(client.activePlan('t')).resolves.toBeNull();
    await expect(client.savePlan('t', { answers, swaps: [] })).resolves.toMatchObject({ answers });
    await expect(client.changePlanLine('t', 'l1', { kind: 'move', direction: 'up' }))
      .resolves.toMatchObject({ id: 'r1' });
    await expect(client.trainerToday('t')).resolves.toMatchObject({ doneThisWeek: 1 });
    await expect(client.trainerEvolution('t', 4)).resolves.toMatchObject({ period: { weeks: 4 } });
    await expect(client.trainerPerformance('t', 12)).resolves.toHaveLength(2);
    await expect(client.trainerPlans('t')).resolves.toMatchObject([{ id: 'r1', active: true }]);
    await expect(client.trainerPlanStats('t', 'r1')).resolves.toMatchObject({ tonnageKg: 1000 });
    await expect(client.activateTrainerPlan('t', 'r1')).resolves.toBeUndefined();
    await expect(client.archiveTrainerPlan('t', 'r1')).resolves.toBeUndefined();
    await expect(client.setTrainerPlanWeekdays('t', 'r1', [2, 4])).resolves.toBeUndefined();
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      'GET http://api.test/v1/app/training/catalog',
      'POST http://api.test/v1/app/training/plan/preview',
      'GET http://api.test/v1/app/training/plan/alternatives?slug=supino-reto&equipment=gym',
      'GET http://api.test/v1/app/training/plan',
      'POST http://api.test/v1/app/training/plan',
      'PATCH http://api.test/v1/app/training/plan/lines/l1',
      'GET http://api.test/v1/app/training/today',
      'GET http://api.test/v1/app/training/evolution?weeks=4',
      'GET http://api.test/v1/app/training/performance?weeks=12',
      'GET http://api.test/v1/app/training/plans',
      'GET http://api.test/v1/app/training/plans/r1/stats',
      'POST http://api.test/v1/app/training/plans/r1/activate',
      'POST http://api.test/v1/app/training/plans/r1/archive',
      'PUT http://api.test/v1/app/training/plans/r1/weekdays',
    ]);
    expect(calls[5]?.body).toBe('{"kind":"move","direction":"up"}');
    expect(calls.at(-1)?.body).toBe('{"weekdays":[2,4]}');
  });

  it('calls every member, operator, and public training route with the contract shape', async () => {
    const calls: { url: string; method: string }[] = [];
    const replies: [number, unknown][] = [
      [200, { programs: [{ id: 'pr1', title: 'P', days: [{ label: 'A', lines: [line] }] }] }],
      [201, routine],
      [200, { routines: [routine] }],
      [201, routine],
      [200, routine],
      [200, routine],
      [201, session],
      [200, session],
      [201, setRecord],
      [200, session],
      [200, { sessions: [session] }],
      [200, { volume: [{ muscle: 'peito', workSets: 3 }], unclassifiedWorkSets: 0 }],
      [200, {
        records: [{
          exerciseName: 'Supino', bestLoadKg: 60, bestRepsAtBestLoad: 8, bestEstimateKg: null, label: 'estimated',
        }],
      }],
      [200, {
        previous: {
          loadKg: 60, reps: 8, kind: 'work', label: 'history',
        },
      }],
      [200, { previous: null }],
      [200, {
        suggestions: [{
          exerciseName: 'Supino', lineId: 'l1', suggestedLoadKg: 60, label: 'suggestion',
        }],
      }],
      [200, { lineId: 'l1', targetLoadKg: 60 }],
      [200, {}],
      [200, preferences],
      [200, preferences],
      [200, { plates: { barKg: 20, platesKg: [20], remainderKg: 0 } }],
      [201, { localDay: '2026-12-07', weightKg: 82 }],
      [201, { code: 'ABC123' }],
      [200, { follows: [follow] }],
      [201, follow],
      [200, follow],
      [200, {}],
      [200, {}],
      [200, {}],
      [201, post],
      [200, { posts: [post] }],
      [200, {
        post, comments: [comment], reacted: false, reactionCount: 1,
      }],
      [200, {}],
      [201, comment],
      [200, {}],
      [200, {}],
      [200, { shareWithOwner: false }],
      [200, { shareWithOwner: true }],
      [200, { sessions: [session] }],
      [200, {
        routines: [routine], sessions: [session], preferences, follows: [follow], posts: [post],
      }],
      [204, null],
      [200, { programs: [adminProgram] }],
      [200, { exercises: [adminExercise] }],
      [200, adminProgram],
      [200, adminProgram],
      [200, adminProgram],
      [200, adminExercise],
      [200, adminExercise],
      [200, { launched: false }],
      [200, { launched: true }],
      [200, { robots: 'noindex', programs: [{ id: 'pr1', title: 'P' }] }],
      [200, { robots: 'noindex', exercises: [{ name: 'Supino', normalizedName: 'supino' }] }],
      [200, { robots: 'index', values: [{ field: 'goal', label: 'working', value: 'x' }], structure: [{ label: 'A', lines: [line] }] }],
      [404, { code: 'not_found', fields: [] }],
      [200, { robots: 'noindex', values: [{ field: 'muscle', label: 'default', value: 'peito' }] }],
      [404, { code: 'not_found', fields: [] }],
      [200, { entries: ['/programas/pr1'] }],
    ];
    const client = new ApiClient('http://api.test', async (url, init) => {
      calls.push({ url: String(url), method: String(init?.method ?? 'GET') });
      const [status, body] = replies.shift()!;
      return new Response(body === null ? null : JSON.stringify(body), { status });
    });

    await expect(client.trainingPrograms('t')).resolves.toHaveLength(1);
    await expect(client.startProgram('t', 'pr1')).resolves.toMatchObject({ id: 'r1' });
    await expect(client.trainingRoutines('t')).resolves.toHaveLength(1);
    await expect(client.createRoutine('t', { title: 'T', days: [{ label: 'A', lines: [line] }] }))
      .resolves.toMatchObject({ id: 'r1' });
    await expect(client.trainingRoutine('t', 'r1')).resolves.toMatchObject({ id: 'r1' });
    await expect(client.updateRoutine('t', 'r1', { title: 'T', days: [{ label: 'A', lines: [line] }] }))
      .resolves.toMatchObject({ id: 'r1' });
    await expect(client.openTrainingSession('t')).resolves.toMatchObject({ id: 's1' });
    await expect(client.trainingSession('t', 's1')).resolves.toMatchObject({ id: 's1' });
    await expect(client.logTrainingSet('t', 's1', {
      exerciseName: 'Supino', loadKg: 60, reps: 8, kind: 'work',
    })).resolves.toMatchObject({ id: 'st1' });
    await expect(client.completeTrainingSession('t', 's1')).resolves.toMatchObject({ id: 's1' });
    await expect(client.trainingHistory('t')).resolves.toHaveLength(1);
    await expect(client.trainingVolume('t')).resolves.toEqual({
      volume: [{ muscle: 'peito', workSets: 3 }],
      unclassifiedWorkSets: 0,
    });
    await expect(client.trainingRecords('t')).resolves.toHaveLength(1);
    await expect(client.previousSet('t', 'Supino')).resolves.toMatchObject({ loadKg: 60, label: 'history' });
    await expect(client.previousSet('t', 'Agachamento')).resolves.toBeNull();
    await expect(client.trainingSuggestions('t', 's1')).resolves.toHaveLength(1);
    await expect(client.acceptSuggestion('t', 's1', 'Supino'))
      .resolves.toEqual({ lineId: 'l1', targetLoadKg: 60 });
    await client.dismissSuggestion('t', 's1', 'Supino');
    await expect(client.trainingPreferences('t')).resolves.toMatchObject({ barKg: 20 });
    await expect(client.updateTrainingPreferences('t', { barKg: 20 }))
      .resolves.toMatchObject({ barKg: 20 });
    await expect(client.trainingPlates('t', 60)).resolves.toEqual({ barKg: 20, platesKg: [20], remainderKg: 0 });
    await expect(client.logTrainingWeight('t', 82))
      .resolves.toEqual({ localDay: '2026-12-07', weightKg: 82 });
    await expect(client.issueFollowCode('t')).resolves.toBe('ABC123');
    await expect(client.trainingFollows('t')).resolves.toHaveLength(1);
    await expect(client.requestFollow('t', 'ABC123')).resolves.toMatchObject({ id: 'f1' });
    await expect(client.answerFollow('t', 'f1', 'accepted')).resolves.toMatchObject({ id: 'f1' });
    await client.revokeFollower('t', 'f1');
    await client.withdrawFollow('t', 'a1');
    await client.liftFollowBlock('t', 'f1');
    await expect(client.publishTrainingPost('t', 's1')).resolves.toMatchObject({ id: 'p1' });
    await expect(client.trainingFeed('t', 'a1')).resolves.toHaveLength(1);
    await expect(client.trainingPost('t', 'p1')).resolves.toMatchObject({ reacted: false });
    await client.withdrawTrainingPost('t', 'p1');
    await expect(client.commentTrainingPost('t', 'p1', 'bom')).resolves.toMatchObject({ id: 'c1' });
    await client.deleteTrainingComment('t', 'c1');
    await client.reactToPost('t', 'p1', 'gostei');
    await expect(client.trainingShare('t')).resolves.toEqual({ shareWithOwner: false });
    await expect(client.updateTrainingShare('t', true)).resolves.toEqual({ shareWithOwner: true });
    await expect(client.sharedMemberSessions('t', 'm1')).resolves.toHaveLength(1);
    await expect(client.exportTraining('t')).resolves.toMatchObject({ preferences: { barKg: 20 } });
    await client.deleteTrainingData('t');
    await expect(client.adminTrainingPrograms('t')).resolves.toHaveLength(1);
    await expect(client.adminTrainingExercises('t')).resolves.toHaveLength(1);
    await expect(client.adminEditTrainingProgram('t', 'pr1', { title: 'P2' }))
      .resolves.toMatchObject({ id: 'pr1' });
    await expect(client.adminRetireTrainingProgram('t', 'pr1')).resolves.toMatchObject({ id: 'pr1' });
    await expect(client.adminConfirmTrainingProgram('t', 'pr1', ['title']))
      .resolves.toMatchObject({ id: 'pr1' });
    await expect(client.adminEditTrainingExercise('t', 'e1', { name: 'Supino reto' }))
      .resolves.toMatchObject({ id: 'e1' });
    await expect(client.adminRetireTrainingExercise('t', 'e1')).resolves.toMatchObject({ id: 'e1' });
    await expect(client.adminTrainingLaunch('t')).resolves.toEqual({ launched: false });
    await expect(client.adminChangeTrainingLaunch('t', { password: 'p', launched: true }))
      .resolves.toEqual({ launched: true });
    await expect(client.publicProgramCatalog()).resolves.toEqual({
      robots: 'noindex', programs: [{ id: 'pr1', title: 'P', volume: null }],
    });
    await expect(client.publicExerciseCatalog()).resolves.toEqual({
      robots: 'noindex',
      exercises: [{
        name: 'Supino', normalizedName: 'supino', primaryMuscle: null, equipment: null,
      }],
    });
    await expect(client.publicProgramPage('pr1')).resolves.toMatchObject({ robots: 'index' });
    await expect(client.publicProgramPage('gone')).resolves.toBeNull();
    await expect(client.publicExercisePage('Supino')).resolves.toMatchObject({ robots: 'noindex' });
    await expect(client.publicExercisePage('gone')).resolves.toBeNull();
    await expect(client.publicTrainingSitemap()).resolves.toEqual(['/programas/pr1']);

    expect(calls).toEqual([
      { url: 'http://api.test/v1/app/training/programs', method: 'GET' },
      { url: 'http://api.test/v1/app/training/programs/pr1/start', method: 'POST' },
      { url: 'http://api.test/v1/app/training/routines', method: 'GET' },
      { url: 'http://api.test/v1/app/training/routines', method: 'POST' },
      { url: 'http://api.test/v1/app/training/routines/r1', method: 'GET' },
      { url: 'http://api.test/v1/app/training/routines/r1', method: 'PUT' },
      { url: 'http://api.test/v1/app/training/sessions', method: 'POST' },
      { url: 'http://api.test/v1/app/training/sessions/s1', method: 'GET' },
      { url: 'http://api.test/v1/app/training/sessions/s1/sets', method: 'POST' },
      { url: 'http://api.test/v1/app/training/sessions/s1/complete', method: 'POST' },
      { url: 'http://api.test/v1/app/training/history', method: 'GET' },
      { url: 'http://api.test/v1/app/training/volume', method: 'GET' },
      { url: 'http://api.test/v1/app/training/records', method: 'GET' },
      { url: 'http://api.test/v1/app/training/previous-set?exercise=Supino', method: 'GET' },
      { url: 'http://api.test/v1/app/training/previous-set?exercise=Agachamento', method: 'GET' },
      { url: 'http://api.test/v1/app/training/sessions/s1/suggestions', method: 'GET' },
      { url: 'http://api.test/v1/app/training/sessions/s1/suggestions/accept', method: 'POST' },
      { url: 'http://api.test/v1/app/training/sessions/s1/suggestions/dismiss', method: 'POST' },
      { url: 'http://api.test/v1/app/training/preferences', method: 'GET' },
      { url: 'http://api.test/v1/app/training/preferences', method: 'PUT' },
      { url: 'http://api.test/v1/app/training/plates?loadKg=60', method: 'GET' },
      { url: 'http://api.test/v1/app/training/weight', method: 'POST' },
      { url: 'http://api.test/v1/app/training/follows/code', method: 'POST' },
      { url: 'http://api.test/v1/app/training/follows', method: 'GET' },
      { url: 'http://api.test/v1/app/training/follows/requests', method: 'POST' },
      { url: 'http://api.test/v1/app/training/follows/f1/answer', method: 'POST' },
      { url: 'http://api.test/v1/app/training/follows/f1/revoke', method: 'POST' },
      { url: 'http://api.test/v1/app/training/follows/a1/withdraw', method: 'POST' },
      { url: 'http://api.test/v1/app/training/follows/f1/lift-block', method: 'POST' },
      { url: 'http://api.test/v1/app/training/posts', method: 'POST' },
      { url: 'http://api.test/v1/app/training/feed/a1', method: 'GET' },
      { url: 'http://api.test/v1/app/training/posts/p1', method: 'GET' },
      { url: 'http://api.test/v1/app/training/posts/p1/withdraw', method: 'POST' },
      { url: 'http://api.test/v1/app/training/posts/p1/comments', method: 'POST' },
      { url: 'http://api.test/v1/app/training/comments/c1', method: 'DELETE' },
      { url: 'http://api.test/v1/app/training/posts/p1/reaction', method: 'PUT' },
      { url: 'http://api.test/v1/app/training/share', method: 'GET' },
      { url: 'http://api.test/v1/app/training/share', method: 'PUT' },
      { url: 'http://api.test/v1/app/training/shared/m1/sessions', method: 'GET' },
      { url: 'http://api.test/v1/app/training/export', method: 'GET' },
      { url: 'http://api.test/v1/app/training/data', method: 'DELETE' },
      { url: 'http://api.test/v1/admin/training/programs', method: 'GET' },
      { url: 'http://api.test/v1/admin/training/exercises', method: 'GET' },
      { url: 'http://api.test/v1/admin/training/programs/pr1', method: 'PUT' },
      { url: 'http://api.test/v1/admin/training/programs/pr1/retire', method: 'POST' },
      { url: 'http://api.test/v1/admin/training/programs/pr1/confirm', method: 'POST' },
      { url: 'http://api.test/v1/admin/training/exercises/e1', method: 'PUT' },
      { url: 'http://api.test/v1/admin/training/exercises/e1/retire', method: 'POST' },
      { url: 'http://api.test/v1/admin/training/launch', method: 'GET' },
      { url: 'http://api.test/v1/admin/training/launch', method: 'PUT' },
      { url: 'http://api.test/v1/public/programas', method: 'GET' },
      { url: 'http://api.test/v1/public/exercicios', method: 'GET' },
      { url: 'http://api.test/v1/public/programas/pr1', method: 'GET' },
      { url: 'http://api.test/v1/public/programas/gone', method: 'GET' },
      { url: 'http://api.test/v1/public/exercicios/Supino', method: 'GET' },
      { url: 'http://api.test/v1/public/exercicios/gone', method: 'GET' },
      { url: 'http://api.test/v1/public/training/sitemap', method: 'GET' },
    ]);
    expect(replies).toHaveLength(0);
  });

  it('calls the coach routes the owner pulled into scope', async () => {
    const protocol = {
      id: 'p1',
      productId: 'c1',
      itemId: 'i1',
      name: 'A',
      doseMg: 1,
      frequency: 'daily',
      weekday: null,
      times: ['08:00'],
      state: 'draft',
      startedOn: '2026-12-08',
      endedOn: null,
      memberId: null,
      memberEmail: null,
      kind: 'explicit',
    };
    const memberPost = {
      id: 'post-1',
      area: 'blog' as const,
      title: 'Nota',
      body: 'Texto',
      createdAt: '2026-12-08T00:00:00.000Z',
    };
    const answers: [number, unknown][] = [
      [200, null],
      [200, protocol],
      [200, {
        rows: [{
          accountId: 'a', displayName: 'Ana', completedSessions: 1, reactionCount: 0,
        }],
      }],
      [200, { status: 'omitted', reason: 'missing-price' }],
      [200, { compounds: [], protocols: [], stacks: [] }],
      [200, { status: 'omitted', reason: 'missing-duration' }],
      [200, { estimates: [] }],
      [200, { citations: [] }],
      [200, { citations: [] }],
      [404, { code: 'not_found', fields: [] }],
      [500, { code: 'unexpected', fields: [] }],
      [200, { posts: [memberPost] }],
      [201, memberPost],
      [200, { ...memberPost, title: 'Nota nova' }],
      [204, null],
      [200, { deletedGroup: true, ownerAccountId: null }],
    ];
    const client = new ApiClient('http://api.test', async () => {
      const next = answers.shift();
      if (!next) throw new Error('unexpected call');
      const [status, body] = next;
      return new Response(body === null ? '' : JSON.stringify(body), { status });
    });
    await client.deleteProtocol('token', 'p1');
    await expect(client.reuseProtocol('token', 'p1')).resolves.toMatchObject({ id: 'p1' });
    await expect(client.trainingRank('token')).resolves.toEqual([
      {
        accountId: 'a', displayName: 'Ana', completedSessions: 1, reactionCount: 0,
      },
    ]);
    await expect(client.cycleEstimate('token', { doseText: null })).resolves.toMatchObject({
      status: 'omitted',
    });
    await expect(client.cycleBoard('token')).resolves.toEqual({
      compounds: [], protocols: [], stacks: [],
    });
    await expect(client.cycleEstimatePreview('token', { doseText: '500 mcg' })).resolves.toMatchObject({
      status: 'omitted',
    });
    await expect(client.savedCycleEstimates('token')).resolves.toEqual([]);
    await expect(client.adminProductCitations('token', 'c1')).resolves.toEqual([]);
    await expect(client.publicCitations('c1')).resolves.toEqual([]);
    await expect(client.publicExerciseVideo('agachamento')).resolves.toBeNull();
    await expect(client.publicExerciseVideo('agachamento')).rejects.toThrow('API answered 500');
    await expect(client.memberPosts('token', 'blog')).resolves.toEqual([memberPost]);
    await expect(client.writeMemberPost('token', {
      area: 'blog', title: 'Nota', body: 'Texto',
    })).resolves.toEqual(memberPost);
    await expect(client.reviseMemberPost('token', 'post-1', {
      title: 'Nota nova', body: 'Texto',
    })).resolves.toMatchObject({ title: 'Nota nova' });
    await expect(client.deleteMemberPost('token', 'post-1')).resolves.toBeUndefined();
    await expect(client.closeAccount('token', { password: 'correct horse battery' })).resolves.toEqual({
      deletedGroup: true, ownerAccountId: null,
    });
    expect(answers).toHaveLength(0);
  });

  it('calls the clinical recommendation routes (005/FR-026)', async () => {
    const recommendation = {
      id: '00000000-0000-4000-8000-000000000001',
      textPt: 'O estudo relata menor tempo até o sono.',
      textEn: 'The study reports a shorter time to sleep.',
      populationPt: 'Adultos em um ensaio.',
      populationEn: 'Adults in one trial.',
      evidenceKindPt: 'Ensaio clínico.',
      evidenceKindEn: 'Clinical trial.',
      citationId: null,
      citation: null,
    };
    const input = {
      textPt: recommendation.textPt,
      textEn: recommendation.textEn,
      populationPt: recommendation.populationPt,
      populationEn: recommendation.populationEn,
      evidenceKindPt: recommendation.evidenceKindPt,
      evidenceKindEn: recommendation.evidenceKindEn,
      citationId: null,
    };
    const answers: unknown[] = [
      { recommendations: [recommendation], citations: [] },
      recommendation,
      { recommendations: [], citations: [] },
      recommendation,
      { recommendations: [recommendation] },
      { recommendations: [] },
    ];
    const client = new ApiClient('http://api.test', async () => {
      if (answers.length === 0) {
        return new Response(null, { status: 204 });
      }
      const body = answers.shift();
      if (!body) throw new Error('unexpected call');
      return new Response(JSON.stringify(body), { status: 200 });
    });
    await expect(client.adminProductRecommendations('token', 'p1'))
      .resolves.toMatchObject({ recommendations: [{ id: recommendation.id }] });
    await expect(client.adminSaveProductRecommendation('token', 'p1', input))
      .resolves.toMatchObject({ id: recommendation.id });
    await expect(client.adminArticleRecommendations('token', 'a1'))
      .resolves.toEqual({ recommendations: [], citations: [] });
    await expect(client.adminSaveArticleRecommendation('token', 'a1', input))
      .resolves.toMatchObject({ id: recommendation.id });
    await expect(client.publicProductRecommendations('p1')).resolves.toHaveLength(1);
    await expect(client.publicArticleRecommendations('sono')).resolves.toEqual([]);
    await expect(client.adminDeleteProductRecommendation('token', 'p1', recommendation.id))
      .resolves.toBeUndefined();
    await expect(client.adminDeleteArticleRecommendation('token', 'a1', recommendation.id))
      .resolves.toBeUndefined();
  });

  it('calls Google, e-mail change, provenance, and group export routes', async () => {
    const googleSession = {
      accessToken: 'access-1',
      accessExpiresAt: '2026-12-22T12:00:00.000Z',
      email: 'ana@example.com',
      csrfToken: 'csrf-1',
    };
    const field = {
      id: '00000000-0000-4000-8000-0000000000f1',
      field: 'name',
      value: 'Vial',
      class: 'import',
      sourceKey: 'src-a',
      importedAt: '2026-12-09T03:00:00.000Z',
      chosen: true,
      confirmed: false,
      factKind: 'name',
      citationCid: null,
      citationTitle: null,
      citationJournal: null,
      citationYear: null,
      citationPublicId: null,
      revision: 1,
    };
    const provenance = {
      values: [field],
      fields: [{ field: 'name', outcome: 'agreement' as const }],
      identityPairs: [],
    };
    const run = {
      id: '00000000-0000-4000-8000-0000000000aa',
      startedAt: '2026-12-09T03:00:00.000Z',
      finishedAt: null,
      status: 'succeeded' as const,
      createdCount: 1,
      updatedCount: 0,
      skippedCount: 0,
      failedCount: 0,
    };
    const emptyRows: Record<string, unknown>[] = [];
    const payload = {
      groupId: '00000000-0000-4000-8000-0000000000a1',
      exportedAt: '2026-12-22T12:00:00.000Z',
      members: [{ id: 'm1', name: 'Ana', role: 'owner' }],
      files: [],
      records: {
        group: emptyRows,
        inventoryItems: emptyRows,
        usageLogs: emptyRows,
        protocols: emptyRows,
        scheduledDoses: emptyRows,
        doseAdjustments: emptyRows,
        purchaseOrders: emptyRows,
        purchaseOrderItems: emptyRows,
        labResults: emptyRows,
        labResultValues: emptyRows,
        memberWeights: emptyRows,
        progressPhotos: emptyRows,
        profiles: emptyRows,
        routines: emptyRows,
        routineDays: emptyRows,
        routineExercises: emptyRows,
        trainingSessions: emptyRows,
        trainingSets: emptyRows,
        trainingPreferences: emptyRows,
        weightRecords: emptyRows,
        follows: emptyRows,
        sessionPosts: emptyRows,
        sessionComments: emptyRows,
        sessionReactions: emptyRows,
        diaryEntries: emptyRows,
        nutritionSettings: emptyRows,
        measurements: emptyRows,
        ownFoods: emptyRows,
        favoriteFoods: emptyRows,
        avoidedFoods: emptyRows,
        memberMeasures: emptyRows,
        savedMeals: emptyRows,
        savedMealItems: emptyRows,
        savedMealDiets: emptyRows,
        waterEntries: emptyRows,
        nutritionGoals: emptyRows,
        recordedTargets: emptyRows,
        nutritionAssessments: emptyRows,
        planItems: emptyRows,
        plannedDishes: emptyRows,
        homeFoods: emptyRows,
        planOutcomes: emptyRows,
        shoppingTicks: emptyRows,
        dayCheckIns: emptyRows,
        nutritionReminders: emptyRows,
        timelineMarks: emptyRows,
        memberDietChoices: emptyRows,
        prescriptionSuggestions: emptyRows,
        prescriptionAcceptances: emptyRows,
        nutritionGrants: emptyRows,
        nutritionGrantReads: emptyRows,
        routineActivations: emptyRows,
        routineWindows: emptyRows,
        injectionSites: emptyRows,
        injectionGroups: emptyRows,
        coachAccounts: emptyRows,
        coachLinks: emptyRows,
        mealPhotoAccess: emptyRows,
        memberPosts: emptyRows,
        cycleEstimates: emptyRows,
      },
    };
    const answers: unknown[] = [
      googleSession,
      { status: 'confirmation_sent' },
      { status: 'changed' },
      provenance,
      { ...provenance, values: [{ ...field, confirmed: true }] },
      { runs: [run] },
      { issues: [] },
      { token: 'export-1', expiresAt: '2026-12-22T12:10:00.000Z' },
      payload,
    ];
    const client = new ApiClient('http://api.test', async () => {
      const body = answers.shift();
      if (!body) throw new Error('unexpected call');
      return new Response(JSON.stringify(body), { status: 200 });
    });
    await expect(client.signInWithGoogle({ idToken: 'id-token', timeZone: 'UTC' }))
      .resolves.toMatchObject({ email: 'ana@example.com' });
    await expect(client.changeEmail('access-1', { email: 'nova@example.com', password: 'secret' }))
      .resolves.toBeUndefined();
    await expect(client.confirmEmailChange('change-token')).resolves.toBeUndefined();
    await expect(client.adminProductProvenance('op', 'p1')).resolves.toEqual(provenance);
    await expect(client.adminConfirmProductField('op', 'p1', {
      field: 'name', valueId: field.id, revision: 1,
    })).resolves.toEqual({ ...provenance, values: [{ ...field, confirmed: true }] });
    await expect(client.adminImportRuns('op')).resolves.toEqual([run]);
    await expect(client.adminProvenanceIssues('op')).resolves.toEqual([]);
    await expect(client.requestGroupExport('access-1', { password: 'secret' }))
      .resolves.toMatchObject({ token: 'export-1' });
    await expect(client.downloadGroupExport('access-1', 'export-1')).resolves.toEqual(payload);
  });
});

it('002/FR-029 the interface requires explicit removal confirmation from the API', async () => {
  const input = { email: 'editor@example.test', password: 'current password', code: '123456' };
  const client = new ApiClient('', answering(200, { removed: false }));
  await expect(client.adminRemoveFactor('session', input)).rejects.toThrow();
});
