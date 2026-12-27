import { expect, test } from '@playwright/test';
import { expectNoSensitiveClientStorage } from './support';
import {
  accountId, api, bearer, completeSession, composeSet, db, logSet, memberToken, newEmail, openDraft,
  openTraining, resetAttempts, signInMemberUi, signUpMember, sweepDrafts,
} from './training-support';

// 007/T-111: sessions, sets, preferences, rest, plates, and the local day. Real screens, real
// API, real Postgres; the draft job is called through its route.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-003.1 a work set of 100 kg for 6 reps at RPE 8 in a superset stores those values', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('set');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  await page.getByTestId('start-blank-session').click();
  await expect(page).toHaveURL(/\/treinos\/sessao\/[\w-]+$/u);

  // 016/FR-012: the set is composed by taps only; the extra-set panel has no text field.
  await expect(page.getByTestId('extra-set').locator('input, textarea, select')).toHaveCount(0);
  await composeSet(page, {
    slug: 'supino-reto', loadKg: 100, reps: 6, rpe: 8, superset: 'A',
  });
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('set-1')).toBeVisible();
  await expect(page.getByTestId('set-1')).toContainText('100 kg × 6');
  await expect(page.getByTestId('set-1')).toContainText('RPE 8');
  await expect(page.getByTestId('set-1')).toContainText('bi-set A');

  const client = await db();
  try {
    const { rows } = await client.query<{
      exercise_name: string; load_kg: string; reps: number; rpe: number; superset_group: string;
    }>(
      `SELECT s.exercise_name, s.load_kg::text, s.reps, s.rpe, s.superset_group
       FROM training_sets s
       JOIN training_sessions t ON t.id = s.session_id
       WHERE t.account_id = $1`,
      [await accountId(client, email)],
    );
    expect(rows).toEqual([{
      exercise_name: 'Supino reto', load_kg: '100.000', reps: 6, rpe: 8, superset_group: 'A',
    }]);
  } finally {
    await client.end();
  }
});

test('AC-003.2 RPE 0 or 11, a load above 1000 kg, or reps above 100 are refused', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('limits');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  // The API refuses each value out of range.
  const refused = [
    { rpe: 0 }, { rpe: 11 }, { loadKg: 1001 }, { reps: 101 },
  ];
  await refused.reduce(async (previous, change) => {
    await previous;
    const res = await request.post(`${api}/v1/app/training/sessions/${sessionId}/sets`, {
      headers: bearer(token),
      data: {
        exerciseName: 'Agachamento', loadKg: 100, reps: 6, kind: 'work', ...change,
      },
    });
    expect(res.status()).toBe(400);
  }, Promise.resolve());

  // The screen cannot express them: RPE is a chip from 6 to 10 and numbers move by steppers.
  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);
  const rpe = page.getByRole('group', { name: 'Esforço (RPE)' }).getByRole('button');
  await expect(rpe).toHaveText(['6', '7', '8', '9', '10']);
  await expect(page.getByTestId('set-load-down')).toBeDisabled();
  await expect(page.getByTestId('extra-set').locator('input, textarea, select')).toHaveCount(0);
  await expect(page.getByText('Nenhuma série ainda.')).toBeVisible();
});

test('AC-003.3 a draft with no sets cannot be completed and stays a draft', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('empty');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);
  await expect(page.getByTestId('complete-session')).toBeDisabled();

  const refused = await request.post(`${api}/v1/app/training/sessions/${sessionId}/complete`, {
    headers: bearer(token),
    data: {},
  });
  expect(refused.status()).toBe(400);
  const view = await request.get(`${api}/v1/app/training/sessions/${sessionId}`, {
    headers: bearer(token),
  });
  expect((await view.json() as { status: string }).status).toBe('draft');
});

test('AC-003.4 history, volume, and records ignore drafts', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('drafts');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const draftId = await openDraft(request, token);
  await logSet(request, token, draftId, {
    exerciseName: 'Remada', loadKg: 90, reps: 8, kind: 'work',
  });
  const doneId = await openDraft(request, token);
  await logSet(request, token, doneId, {
    exerciseName: 'Remada', loadKg: 90, reps: 8, kind: 'work',
  });
  await completeSession(request, token, doneId);

  await signInMemberUi(page, email);
  await page.goto('/treinos/historico');
  await expect(page.getByTestId(`history-${doneId}`)).toBeVisible();
  await expect(page.getByTestId(`history-${draftId}`)).toHaveCount(0);
  const history = await request.get(`${api}/v1/app/training/history`, { headers: bearer(token) });
  expect((await history.json() as { sessions: { id: string }[] }).sessions.map((s) => s.id))
    .toEqual([doneId]);
  const records = await request.get(`${api}/v1/app/training/records`, { headers: bearer(token) });
  expect((await records.json() as { records: { bestLoadKg: number }[] }).records).toHaveLength(1);
});

test('AC-003.5 the scheduled job deletes a draft idle for more than 24 hours', async ({ request }) => {
  test.setTimeout(120_000);
  const email = newEmail('sweep');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const draftId = await openDraft(request, token);

  const client = await db();
  try {
    await client.query(
      "UPDATE training_sessions SET updated_at = now() - interval '25 hours' WHERE id = $1",
      [draftId],
    );
  } finally {
    await client.end();
  }
  expect(await sweepDrafts(request)).toBeGreaterThanOrEqual(1);

  const gone = await request.get(`${api}/v1/app/training/sessions/${draftId}`, {
    headers: bearer(token),
  });
  expect(gone.status()).toBe(404);
  const history = await request.get(`${api}/v1/app/training/history`, { headers: bearer(token) });
  expect((await history.json() as { sessions: unknown[] }).sessions).toHaveLength(0);
});

test('AC-006.1 first use reads the default bar of 10 kg and step of 2.5 kg', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('defaults');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/treinos/ajustes');
  await expect(page.getByTestId('bar-kg-10')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('load-step-2.5')).toHaveAttribute('aria-pressed', 'true');
});

test('AC-006.2 the bar of 15 kg and step of 5 kg are stored on the server', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('prefs');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  await signInMemberUi(page, email);
  await page.goto('/treinos/ajustes');
  await expect(page.getByTestId('bar-kg-10')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('bar-kg-15').click();
  await page.getByTestId('load-step-5').click();
  await page.getByTestId('save-preferences').click();
  await expect(page.getByRole('status')).toContainText('Ajustes salvos');

  const read = await request.get(`${api}/v1/app/training/preferences`, { headers: bearer(token) });
  expect(await read.json() as { barKg: number; loadStepKg: number }).toMatchObject({
    barKg: 15, loadStepKg: 5,
  });
});

test('AC-006.3 a rest timer stopped at 90 seconds stores 90 and a reload shows 90', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  const email = newEmail('rest');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);

  await composeSet(page, { slug: 'puxada-alta', loadKg: 60, reps: 10 });
  await page.getByTestId('rest-start').click();
  await page.clock.runFor(90_000);
  await expect(page.getByTestId('rest-elapsed')).toHaveText('90s');
  await page.getByTestId('rest-stop').click();
  await expect(page.getByTestId('set-rest')).toHaveText('90s');
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('set-1-rest')).toHaveText('descanso 90s');

  await page.reload();
  await expect(page.getByTestId('set-1-rest')).toHaveText('descanso 90s');
});

test('AC-006.4 a 60 kg load on a 10 kg bar mounts one 25 kg plate per side; 61 kg stores the remainder', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('plates');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  // A 1 kg step lets the steppers reach 61 kg.
  const step = await request.put(`${api}/v1/app/training/preferences`, {
    headers: bearer(token), data: { loadStepKg: 1 },
  });
  expect(step.status()).toBe(200);
  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);

  await composeSet(page, { slug: 'levantamento-terra', loadKg: 60, reps: 5 });
  await expect(page.getByTestId('plates')).toContainText('Barra 10 kg + anilhas: 25 kg');
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('set-1')).toBeVisible();

  await page.getByTestId('set-load-up').click();
  await expect(page.getByTestId('set-load')).toHaveText('61 kg');
  await expect(page.getByTestId('plates')).toContainText('restam 0,5 kg');
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('set-2')).toBeVisible();

  const client = await db();
  try {
    type Plates = { barKg: number; platesKg: number[]; remainderKg: number };
    const { rows } = await client.query<{ plates: Plates }>(
      `SELECT s.plates FROM training_sets s
       JOIN training_sessions t ON t.id = s.session_id
       WHERE t.account_id = $1 ORDER BY s.position`,
      [await accountId(client, email)],
    );
    expect(rows[0]!.plates).toMatchObject({ barKg: 10, platesKg: [25], remainderKg: 0 });
    expect(rows[1]!.plates).toMatchObject({ barKg: 10, platesKg: [25], remainderKg: 0.5 });
  } finally {
    await client.end();
  }
});

test('AC-006.5 client storage and the service-worker cache hold no load, rest, or plates', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('storage');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await signInMemberUi(page, email);
  await page.goto(`/treinos/sessao/${sessionId}`);
  await composeSet(page, { slug: 'desenvolvimento', loadKg: 40, reps: 8 });
  await page.getByTestId('log-set').click();
  await expect(page.getByTestId('set-1')).toBeVisible();

  await expectNoSensitiveClientStorage(page);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const entries = (await Promise.all(names.map(async (name) => {
      const cache = await caches.open(name);
      const cachedRequests = await cache.keys();
      return Promise.all(cachedRequests.map(async (cachedRequest) => {
        const response = await cache.match(cachedRequest);
        return {
          url: cachedRequest.url,
          type: response?.headers.get('content-type') ?? '',
        };
      }));
    }))).flat();
    return entries;
  });
  expect(cached.every((entry) => !entry.url.includes('/v1/'))).toBe(true);
  expect(cached.every((entry) => !entry.type.includes('application/json'))).toBe(true);
});

test('AC-012.1 the session day is the group time zone day, not the UTC date', async ({ page, request }) => {
  test.setTimeout(120_000);
  // A zone where the local day already differs from the UTC date at run time, as
  // America/Sao_Paulo differs between 00:00 and 03:00 UTC.
  const now = new Date();
  const timeZone = now.getUTCHours() < 11 ? 'Pacific/Midway' : 'Pacific/Kiritimati';
  const expected = new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  expect(expected).not.toBe(now.toISOString().slice(0, 10));

  const email = newEmail('tz');
  await signUpMember(request, email, timeZone);
  await signInMemberUi(page, email);
  await openTraining(page);
  await page.getByTestId('start-blank-session').click();
  await expect(page).toHaveURL(/\/treinos\/sessao\/[\w-]+$/u);
  await expect(page.getByText(`Dia ${expected} · em andamento`)).toBeVisible();
});
