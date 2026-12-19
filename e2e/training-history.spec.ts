import { expect, test } from '@playwright/test';
import {
  api, bearer, completeSession, db, logSet, memberToken, newEmail, openDraft, resetAttempts,
  seedExercise, signInMemberUi, signUpMember,
} from './training-support';

// 007/T-112: history, volume, records, suggestions, and the on-screen labels. Real screens,
// real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

/** Creates a member with a token and answers both. */
async function member(request: Parameters<typeof signUpMember>[0], tag: string) {
  const email = newEmail(tag);
  await signUpMember(request, email);
  return { email, token: await memberToken(request, email) };
}

/** A routine with one day and one line; answers the routine and day ids. */
async function routineWithLine(
  request: Parameters<typeof signUpMember>[0],
  token: string,
  line: { exerciseName: string; setCount: number; repLow: number; repHigh: number },
) {
  const created = await request.post(`${api}/v1/app/training/routines`, {
    headers: bearer(token),
    data: { title: 'Rotina de progressão', days: [{ label: 'Dia A', lines: [{ ...line, restSeconds: null }] }] },
  });
  expect(created.status()).toBe(201);
  const routine = await created.json() as {
    id: string; days: { id: string; lines: { id: string }[] }[];
  };
  const day = routine.days[0]!;
  return { routineId: routine.id, dayId: day.id, lineId: day.lines[0]!.id };
}

test('AC-004.1 the previous set appears labeled as history and the load stepper starts there', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'previous');
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: 'Supino inclinado', loadKg: 80, reps: 5, kind: 'work',
  });
  await completeSession(request, token, done);
  const draft = await openDraft(request, token);

  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${draft}`);
  await page.getByTestId('set-exercise').click();
  await page.getByTestId('pick-muscle-chest').click();
  await page.getByTestId('pick-supino-inclinado').click();
  await expect(page.getByTestId('previous-set')).toContainText('histórico');
  await expect(page.getByTestId('previous-set')).toContainText('80 kg × 5');
  await expect(page.getByTestId('set-load')).toHaveText('80 kg');
  // Nothing is saved until the member confirms (016/FR-012).
  await expect(page.getByText('Nenhuma série ainda.')).toBeVisible();
});

test('AC-004.2 two work sets and one warm-up count as a volume of two', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  try {
    await seedExercise(client, { name: 'Supino de teste do volume', muscle: 'peito' });
  } finally {
    await client.end();
  }
  const { email, token } = await member(request, 'volume');
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: 'Supino de teste do volume', loadKg: 100, reps: 6, kind: 'work',
  });
  await logSet(request, token, done, {
    exerciseName: 'Supino de teste do volume', loadKg: 100, reps: 6, kind: 'work',
  });
  await logSet(request, token, done, {
    exerciseName: 'Supino de teste do volume', loadKg: 60, reps: 10, kind: 'warm-up',
  });
  await completeSession(request, token, done);

  await signInMemberUi(page, email);
  await page.goto('/treinos/historico');
  await expect(page.getByTestId('volume-peito')).toHaveText('peito · 2 séries de trabalho');
});

test('AC-004.3 a work set on an exercise without a primary muscle adds nothing to volume', async ({ request }) => {
  test.setTimeout(120_000);
  const { token } = await member(request, 'nomuscle');
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: `Exercício sem músculo ${Date.now()}`, loadKg: 50, reps: 8, kind: 'work',
  });
  await completeSession(request, token, done);

  const volume = await request.get(`${api}/v1/app/training/volume`, { headers: bearer(token) });
  expect(await volume.json()).toEqual({ volume: [], unclassifiedWorkSets: 1 });
});

test('XNU-105 history distinguishes unclassified work sets from no work sets', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'unclassified');
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: `Exercício livre ${Date.now()}`, loadKg: 40, reps: 10, kind: 'work',
  });
  await completeSession(request, token, done);

  await signInMemberUi(page, email);
  await page.goto('/treinos/historico');
  await expect(page.getByTestId('volume-unclassified')).toContainText('1 série registrada sem músculo principal classificado');
  await expect(page.getByText('Nenhuma série de trabalho registrada.')).toHaveCount(0);
  await expect(page.getByText(/Sessão livre/)).toBeVisible();
});

test('AC-004.4 the estimated one-rep max of 100 kg for 6 is 120, and the stored target is the work-set load', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'epley');
  const { routineId, dayId } = await routineWithLine(request, token, {
    exerciseName: 'Terra romeno', setCount: 3, repLow: 6, repHigh: 8,
  });
  const draftRes = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const sessionId = (await draftRes.json() as { id: string }).id;
  await logSet(request, token, sessionId, {
    exerciseName: 'Terra romeno', loadKg: 100, reps: 6, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  await signInMemberUi(page, email);
  await page.goto('/treinos/historico');
  const row = page.getByTestId('record-Terra romeno');
  await expect(row).toContainText('100 kg');
  await expect(row).toContainText('120 kg');
  await expect(row).toContainText('estimativa');

  const routine = await request.get(`${api}/v1/app/training/routines/${routineId}`, {
    headers: bearer(token),
  });
  expect(JSON.stringify(await routine.json())).toContain('"targetLoadKg":100');
});

test('AC-004.5 a warm-up at 200 kg does not beat a work set at 100 kg', async ({ request }) => {
  test.setTimeout(120_000);
  const { token } = await member(request, 'bestload');
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: 'Agachamento livre', loadKg: 200, reps: 3, kind: 'warm-up',
  });
  await logSet(request, token, done, {
    exerciseName: 'Agachamento livre', loadKg: 100, reps: 10, kind: 'work',
  });
  await completeSession(request, token, done);

  const records = await request.get(`${api}/v1/app/training/records`, { headers: bearer(token) });
  type RecordRow = { bestLoadKg: number; bestRepsAtBestLoad: number };
  const [record] = (await records.json() as { records: RecordRow[] }).records;
  expect(record).toMatchObject({ bestLoadKg: 100, bestRepsAtBestLoad: 10 });
});

test('AC-005.1 all work sets at the top of the range suggest one step up', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'stepup');
  const { dayId } = await routineWithLine(request, token, {
    exerciseName: 'Supino reto', setCount: 3, repLow: 6, repHigh: 8,
  });
  const draft = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const sessionId = (await draft.json() as { id: string }).id;
  await [1, 2, 3].reduce<Promise<void>>(async (chain) => {
    await chain;
    await logSet(request, token, sessionId, {
      exerciseName: 'Supino reto', loadKg: 100, reps: 8, kind: 'work',
    });
  }, Promise.resolve());
  await completeSession(request, token, sessionId);

  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);
  await expect(page.getByTestId('suggestion-Supino reto')).toContainText('sugestão de 102,5 kg');
});

test('AC-005.2 a work set below the high end suggests the highest work-set load of the session', async ({ request }) => {
  test.setTimeout(120_000);
  const { token } = await member(request, 'keep');
  const { dayId } = await routineWithLine(request, token, {
    exerciseName: 'Remada curvada', setCount: 3, repLow: 6, repHigh: 8,
  });
  const draft = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const sessionId = (await draft.json() as { id: string }).id;
  await logSet(request, token, sessionId, {
    exerciseName: 'Remada curvada', loadKg: 100, reps: 6, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  const suggestions = await request.get(`${api}/v1/app/training/sessions/${sessionId}/suggestions`, {
    headers: bearer(token),
  });
  const body = await suggestions.json() as { suggestions: { suggestedLoadKg: number }[] };
  const list = body.suggestions;
  expect(list).toHaveLength(1);
  expect(list[0]!.suggestedLoadKg).toBe(100);
});

test('AC-005.3 completing a session writes the routine target and the next session starts there', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'accept');
  const { routineId, dayId } = await routineWithLine(request, token, {
    exerciseName: 'Desenvolvimento militar', setCount: 3, repLow: 6, repHigh: 8,
  });
  const draft = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const sessionId = (await draft.json() as { id: string }).id;
  await logSet(request, token, sessionId, {
    exerciseName: 'Desenvolvimento militar', loadKg: 100, reps: 8, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  const routine = await request.get(`${api}/v1/app/training/routines/${routineId}`, {
    headers: bearer(token),
  });
  expect(JSON.stringify(await routine.json())).toContain('"targetLoadKg":102.5');

  await signInMemberUi(page, email);
  const nextDraft = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const next = (await nextDraft.json() as { id: string }).id;
  await page.goto(`/treinos/sessao/${next}`);
  const planned = page.locator('[data-testid^="planned-"]').first();
  await expect(planned).toContainText('alvo 102,5 kg');
  await expect(planned.locator('[data-testid^="load-"][aria-live]')).toHaveText('102,5 kg');
  await expect(page.getByText('Nenhuma série ainda.')).toBeVisible();
});

test(
  'AC-005.4 dismissing a suggestion does not erase the target complete already wrote',
  async ({ page, request }) => {
    test.setTimeout(120_000);
    const { email, token } = await member(request, 'dismiss');
    const { routineId, dayId } = await routineWithLine(request, token, {
      exerciseName: 'Rosca direta', setCount: 3, repLow: 6, repHigh: 8,
    });
    const draft = await request.post(`${api}/v1/app/training/sessions`, {
      headers: bearer(token),
      data: { routineDayId: dayId },
    });
    const sessionId = (await draft.json() as { id: string }).id;
    await logSet(request, token, sessionId, {
      exerciseName: 'Rosca direta', loadKg: 40, reps: 8, kind: 'work',
    });
    await completeSession(request, token, sessionId);

    await signInMemberUi(page, email);
    await page.goto(`/treinos/sessao/${sessionId}`);
    await expect(page.getByTestId('dismiss-Rosca direta')).toHaveCount(0);
    await expect(page.getByTestId('accept-Rosca direta')).toHaveCount(0);

    const routine = await request.get(`${api}/v1/app/training/routines/${routineId}`, {
      headers: bearer(token),
    });
    expect(JSON.stringify(await routine.json())).toContain('"targetLoadKg":42.5');
  },
);

test('XNU-130 completing writes the history-backed target without a separate accept step', async ({ request }) => {
  test.setTimeout(120_000);
  const { token } = await member(request, 'noaccept');
  const { routineId, dayId } = await routineWithLine(request, token, {
    exerciseName: 'Tríceps testa', setCount: 3, repLow: 6, repHigh: 8,
  });
  const draft = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const sessionId = (await draft.json() as { id: string }).id;
  await logSet(request, token, sessionId, {
    exerciseName: 'Tríceps testa', loadKg: 30, reps: 8, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  const routine = await request.get(`${api}/v1/app/training/routines/${routineId}`, {
    headers: bearer(token),
  });
  expect(JSON.stringify(await routine.json())).toContain('"targetLoadKg":32.5');
});

test('AC-014.1 records and suggestions are labeled as history or suggestion, never as a prescription', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'labels');
  const { dayId } = await routineWithLine(request, token, {
    exerciseName: 'Supino reto', setCount: 3, repLow: 6, repHigh: 8,
  });
  const draft = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: { routineDayId: dayId },
  });
  const sessionId = (await draft.json() as { id: string }).id;
  await logSet(request, token, sessionId, {
    exerciseName: 'Supino reto', loadKg: 100, reps: 8, kind: 'work',
  });
  await completeSession(request, token, sessionId);

  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);
  await expect(page.getByTestId('suggestion-Supino reto')).toContainText('sugestão');
  await expect(page.getByText(/prescrição/iu)).toHaveCount(0);

  await page.goto('/treinos/historico');
  await expect(page.getByTestId('record-Supino reto')).toContainText('estimativa');
  await expect(page.getByText(/prescrição/iu)).toHaveCount(0);

  const next = await openDraft(request, token);
  await page.goto(`/treinos/sessao/${next}`);
  await page.getByTestId('set-exercise').click();
  await page.getByTestId('pick-muscle-chest').click();
  await page.getByTestId('pick-supino-reto').click();
  await expect(page.getByTestId('previous-set')).toContainText('histórico');
  await expect(page.getByText(/prescrição/iu)).toHaveCount(0);
});

test('XNU-145 classified and unclassified work sets show together', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  try {
    await seedExercise(client, { name: 'Supino de teste do volume', muscle: 'peito' });
  } finally {
    await client.end();
  }
  const { email, token } = await member(request, 'mixed');
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: 'Supino de teste do volume', loadKg: 100, reps: 6, kind: 'work',
  });
  await logSet(request, token, done, {
    exerciseName: `Exercício livre ${Date.now()}`, loadKg: 40, reps: 10, kind: 'work',
  });
  await completeSession(request, token, done);

  await signInMemberUi(page, email);
  await page.goto('/treinos/historico');
  await expect(page.getByTestId('volume-peito')).toHaveText('peito · 1 séries de trabalho');
  await expect(page.getByTestId('volume-unclassified')).toContainText('1 série registrada sem músculo principal classificado');
});

test('XNU-145 a failed read shows a failure with a retry, not the empty state (009/FR-008)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email } = await member(request, 'failure');
  await signInMemberUi(page, email);

  const failing = /\/v1\/app\/training\/(volume|records|history)(\?|$)/u;
  await page.route(failing, (route) => route.abort());
  await page.goto('/treinos/historico');
  await Promise.all(['volume-error', 'records-error', 'sessions-error'].map((id) => expect(
    page.getByTestId(id),
  ).toContainText('Não foi possível carregar', { timeout: 30_000 })));
  await expect(page.getByText('Nenhuma série de trabalho registrada.')).toHaveCount(0);
  await expect(page.getByTestId('empty-sessions')).toHaveCount(0);

  await page.unroute(failing);
  await page.getByTestId('volume-error').getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Nenhuma série de trabalho registrada.')).toBeVisible();
});
