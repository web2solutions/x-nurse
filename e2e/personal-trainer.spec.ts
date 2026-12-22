import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  accountId, api, bearer, db, memberToken, newEmail, resetAttempts, signInMemberUi, signUpMember,
} from './training-support';

// 016 (XNU-206): the personal trainer through the real screens, the real API, and Postgres.
// Every number is moved by a stepper or a chip; no step of a flow types into a field.

type PlanLine = {
  id: string;
  exerciseName: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  targetLoadKg: number | null;
};
type PlanBody = {
  plan: null | {
    id: string;
    answers: { goal: string; daysPerWeek: number };
    days: { id: string; label: string; lines: PlanLine[] }[];
  };
};
type CatalogBody = {
  exercises: {
    slug: string;
    name: string;
    pattern: string;
    primaryMuscle: string;
    secondaryMuscles: string[];
    equipment: string;
    level: string;
    steps: string[];
    alternatives: string[];
  }[];
};

const root = fileURLToPath(new URL('..', import.meta.url));

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function member(request: APIRequestContext, tag: string) {
  const email = newEmail(tag);
  await signUpMember(request, email);
  return { email, token: await memberToken(request, email) };
}

async function activePlan(request: APIRequestContext, token: string): Promise<PlanBody['plan']> {
  const read = await request.get(`${api}/v1/app/training/plan`, { headers: bearer(token) });
  expect(read.status()).toBe(200);
  return (await read.json() as PlanBody).plan;
}

async function catalog(request: APIRequestContext, token: string): Promise<CatalogBody['exercises']> {
  const read = await request.get(`${api}/v1/app/training/catalog`, { headers: bearer(token) });
  expect(read.status()).toBe(200);
  return (await read.json() as CatalogBody).exercises;
}

/** Taps through the wizard: hypertrophy, 4 days, 60 min, full gym, intermediate. */
async function tapWizard(page: Page, equipment = 'gym'): Promise<void> {
  await page.goto('/treinos/novo-plano');
  const steps = ['goal-hypertrophy', 'days-4', 'minutes-60', `equipment-${equipment}`, 'level-intermediate'];
  await steps.reduce(async (previous, testId) => {
    await previous;
    await expect(page.locator('main').locator('input, textarea, select')).toHaveCount(0);
    await page.getByTestId(testId).click();
  }, Promise.resolve());
  await expect(page.getByTestId('plan-preview')).toBeVisible();
}

/** The seed's trainer demo (016/FR-019) for one account: a plan and twelve weeks on it. */
function seedTrainer(id: string): void {
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/trainer-demo.ts', [id, '0']),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

test('AC-001.1 the catalog has at least 140 complete exercises', async ({ request }) => {
  const { token } = await member(request, 'catalog');
  const exercises = await catalog(request, token);
  expect(exercises.length).toBeGreaterThanOrEqual(140);
  const slugs = new Set(exercises.map((entry) => entry.slug));
  exercises.forEach((entry) => {
    expect(entry.steps.length, entry.slug).toBeGreaterThan(0);
    expect(entry.primaryMuscle, entry.slug).not.toBe('');
    expect(entry.equipment, entry.slug).not.toBe('');
    expect(entry.level, entry.slug).not.toBe('');
    expect(entry.alternatives.length, entry.slug).toBeGreaterThan(0);
    entry.alternatives.forEach((alternative) => {
      expect(slugs.has(alternative), alternative).toBe(true);
    });
  });
});

test('AC-002.1 AC-003.1 the sheet animates the figure and lights the worked muscles', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email } = await member(request, 'sheet');
  await signInMemberUi(page, email);
  await page.goto('/treinos/exercicios/supino-reto');
  await expect(page.getByRole('heading', { level: 1, name: 'Supino reto' })).toBeVisible();
  const figure = page.getByTestId('sheet-figure').locator('[data-figure="moving"]');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure).toBeVisible();
  await expect(figure).toHaveAttribute('aria-label', /Supino reto/u);
  const first = await figure.innerHTML();
  // The drawing advances only while it intersects the viewport. A loaded CI
  // runner can miss the first frames inside five seconds.
  await expect.poll(() => figure.innerHTML(), { timeout: 15_000 }).not.toBe(first);

  const body = page.getByTestId('sheet-body');
  await expect(body).toHaveAttribute('data-lit', 'chest');
  await expect(body).toHaveAttribute('data-also', /arms/u);
  await expect(body).toHaveAttribute('data-also', /shoulders/u);
  await expect(page.getByTestId('sheet-steps').locator('li').first()).toBeVisible();
  await expect(page.getByTestId('sheet-alternatives')).toBeVisible();
});

test('AC-002.2 with reduced motion the poses sit side by side and nothing animates', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { email } = await member(request, 'calm');
  await signInMemberUi(page, email);
  await page.goto('/treinos/exercicios/agachamento');
  const still = page.getByTestId('sheet-figure').locator('[data-figure="still"]');
  await expect(still).toBeVisible();
  expect(Number(await still.getAttribute('data-poses'))).toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-figure="moving"]')).toHaveCount(0);
});

test('AC-004.1 back and dumbbells list only back exercises with dumbbells', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'filter');
  const exercises = await catalog(request, token);
  const expected = exercises
    .filter((entry) => entry.primaryMuscle === 'back' && entry.equipment === 'dumbbell')
    .map((entry) => entry.slug);
  expect(expected.length).toBeGreaterThan(0);
  await signInMemberUi(page, email);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/treinos/exercicios');
  await expect(page.getByTestId('exercise-count')).toContainText(String(exercises.length));
  await page.getByRole('application', { name: /Corpo em 3D/u }).getByRole('button', { name: 'Costas' }).click();
  await expect(page).toHaveURL(/musculo=back/u);
  await page.getByTestId('filter-gear-dumbbell').click();
  await expect(page).toHaveURL(/equipamento=dumbbell/u);
  await expect(page).toHaveURL(/musculo=back/u);
  await expect(page.getByTestId('exercise-count')).toHaveText(`${expected.length} exercícios`);
  const listed = page.getByRole('region', { name: 'Lista de exercícios' }).locator('a[data-testid^="exercise-"]');
  await expect(listed).toHaveCount(expected.length);
  const shown = await listed.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid')));
  expect(shown.sort()).toEqual(expected.map((slug) => `exercise-${slug}`).sort());
});

test('AC-005.1 AC-007.1 AC-008.1 the wizard builds a 4-day plan by taps, swaps, and saves', async ({ page, request }) => {
  test.setTimeout(180_000);
  const { email, token } = await member(request, 'wizard');
  const exercises = await catalog(request, token);
  const bySlug = new Map(exercises.map((entry) => [entry.slug, entry]));
  await signInMemberUi(page, email);
  await page.goto('/treinos');
  await expect(page.getByTestId('today-no-plan')).toBeVisible();
  await tapWizard(page);
  await expect(page.getByTestId('plan-preview').locator(':scope > li')).toHaveCount(4);

  // Swap the first exercise of the first day for an alternative of the same pattern and muscle.
  const firstName = (await page.getByTestId('preview-0-0').locator('p').first().innerText()).trim();
  const original = exercises.find((entry) => entry.name === firstName)!;
  await page.getByTestId('swap-0-0').click();
  const offered = page.locator('[data-testid^="alternative-"]');
  await expect(offered.first()).toBeVisible();
  const offeredSlugs = (await offered.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid'))))
    .map((testId) => testId!.replace('alternative-', ''));
  offeredSlugs.forEach((slug) => {
    expect(bySlug.get(slug)?.pattern, slug).toBe(original.pattern);
    expect(bySlug.get(slug)?.primaryMuscle, slug).toBe(original.primaryMuscle);
  });
  const chosen = bySlug.get(offeredSlugs[0]!)!;
  await offered.first().click();
  await expect(page.getByTestId('preview-0-0')).toContainText(chosen.name);

  await page.getByTestId('use-plan').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  const plan = await activePlan(request, token);
  expect(plan?.answers).toMatchObject({ goal: 'hypertrophy', daysPerWeek: 4 });
  expect(plan?.days).toHaveLength(4);
  expect(plan?.days[0]!.lines[0]!.exerciseName).toBe(chosen.name);

  await page.goto('/treinos');
  await expect(page.getByTestId('today-next')).toContainText(plan!.days[0]!.label);
});

test('AC-006.1 AC-006.2 the same answers give the same plan, and home needs no gym gear', async ({ request }) => {
  const { token } = await member(request, 'rules');
  const exercises = await catalog(request, token);
  const equipmentOf = new Map(exercises.map((entry) => [entry.slug, entry.equipment]));
  const preview = async (equipment: string) => {
    const response = await request.post(`${api}/v1/app/training/plan/preview`, {
      headers: bearer(token),
      data: {
        goal: 'hypertrophy', daysPerWeek: 4, sessionMinutes: 60, equipment, level: 'intermediate',
      },
    });
    expect(response.status()).toBe(200);
    return await response.json() as { days: { lines: { slug: string }[] }[] };
  };
  expect(await preview('gym')).toEqual(await preview('gym'));
  const home = await preview('home');
  const gear = home.days.flatMap((day) => day.lines.map((line) => equipmentOf.get(line.slug)));
  expect(gear.length).toBeGreaterThan(0);
  gear.forEach((one) => expect(['barbell', 'machine', 'cable']).not.toContain(one));
});

test('AC-009.1 plus on sets raises the count by one and saves it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const { email, token } = await member(request, 'stepper');
  await signInMemberUi(page, email);
  await tapWizard(page);
  await page.getByTestId('use-plan').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  const line = (await activePlan(request, token))!.days[0]!.lines[0]!;
  await expect(page.getByTestId(`sets-${line.id}`)).toHaveText(String(line.setCount));
  const saved = page.waitForResponse((res) => res.url().includes(`/plan/lines/${line.id}`) && res.ok());
  await page.getByTestId(`sets-${line.id}-up`).click();
  await saved;
  await expect(page.getByTestId(`sets-${line.id}`)).toHaveText(String(line.setCount + 1));
  expect((await activePlan(request, token))!.days[0]!.lines[0]!.setCount).toBe(line.setCount + 1);
});

test(
  'AC-011.1 AC-012.1 AC-013.1 AC-014.1 a planned workout is logged by taps and writes the next load',
  async ({ page, request }) => {
    test.setTimeout(240_000);
    const { email, token } = await member(request, 'live');
    await signInMemberUi(page, email);
    await tapWizard(page);
    await page.getByTestId('use-plan').click();
    await expect(page).toHaveURL(/\/treinos\/plano$/u);
    const plan = (await activePlan(request, token))!;
    const day = plan.days[0]!;
    const line = day.lines[0]!;

    await page.getByTestId(`start-day-${day.id}`).click();
    await expect(page).toHaveURL(/\/treinos\/sessao\/[\w-]+$/u);
    await Promise.all(day.lines.map(async (one) => {
      await expect(page.getByTestId(`planned-${one.id}`)).toBeVisible();
      await expect(page.getByTestId(`planned-${one.id}`).locator('[data-testid*="-set-"]')).toHaveCount(one.setCount);
    }));
    await expect(page.locator('main').locator('input, textarea, select')).toHaveCount(0);

    // The load moves by the step; every set confirms the planned top of the range.
    await page.getByTestId(`load-${line.id}-up`).click();
    await page.getByTestId(`load-${line.id}-up`).click();
    const load = await page.getByTestId(`load-${line.id}`).innerText();
    await expect(page.getByTestId(`reps-${line.id}`)).toHaveText(String(line.repHigh));
    const positions = Array.from({ length: line.setCount }, (_unused, at) => at + 1);
    await positions.reduce(async (previous, at) => {
      await previous;
      await page.getByTestId(`done-${line.id}`).click();
      await expect(page.getByTestId(`planned-${line.id}-set-${at}`)).toContainText(`${load} × ${line.repHigh}`);
      await expect(page.getByTestId('rest-bar')).toBeVisible();
    }, Promise.resolve());

    // An extra exercise comes from the catalog picker.
    await page.getByTestId('set-exercise').click();
    await expect(page.getByRole('dialog', { name: 'Escolher exercício' })).toBeVisible();
    await page.getByTestId('pick-muscle-core').click();
    await page.getByTestId('pick-prancha').click();
    await expect(page.getByTestId('set-exercise-chosen')).toContainText('Prancha');

    await page.getByTestId('complete-session').click();
    const summary = page.getByTestId('session-summary');
    await expect(summary).toBeVisible();
    await expect(page.getByTestId(`suggestion-${line.exerciseName}`)).toBeVisible();

    const client = await db();
    try {
      const { rows } = await client.query<{ load_kg: string; reps: number }>(
        `SELECT s.load_kg::text, s.reps FROM training_sets s
         JOIN training_sessions t ON t.id = s.session_id
         WHERE t.account_id = $1 AND s.exercise_name = $2`,
        [await accountId(client, email), line.exerciseName],
      );
      expect(rows).toHaveLength(line.setCount);
      rows.forEach((row) => expect(row.reps).toBe(line.repHigh));
      const logged = Number(rows[0]!.load_kg);
      const next = (await activePlan(request, token))!.days[0]!.lines[0]!;
      expect(next.targetLoadKg).not.toBeNull();
      expect(next.targetLoadKg!).toBeGreaterThan(logged);

      // The next session of that day starts at the written target.
      await page.goto('/treinos/plano');
      await page.getByTestId(`start-day-${day.id}`).click();
      await expect(page.getByTestId(`planned-${line.id}`)).toContainText('alvo');
      const shown = await page.getByTestId(`load-${line.id}`).innerText();
      expect(Number(shown.replace(/\s*kg$/u, '').replace(',', '.'))).toBe(next.targetLoadKg);
    } finally {
      await client.end();
    }
  },
);

test(
  'AC-015.1 AC-016.1 AC-017.1 AC-019.1 the seeded history shows strength, the missed week, and the plateau',
  async ({ page, request }) => {
    test.setTimeout(300_000);
    const { email, token } = await member(request, 'history');
    const client = await db();
    let id = '';
    try {
      id = await accountId(client, email);
    } finally {
      await client.end();
    }
    seedTrainer(id);
    const plan = (await activePlan(request, token))!;
    const stalled = plan.days[0]!.lines[0]!.exerciseName;

    // AC-019.1: Today shows the plan, and the week strip and records have content.
    await signInMemberUi(page, email);
    await page.goto('/treinos');
    await expect(page.getByTestId('today-next')).toBeVisible();
    await expect(page.getByTestId('today-records')).toBeVisible();

    // AC-015.1: the 1RM per session is the Epley estimate of the logged sets.
    const evolution = await request.get(`${api}/v1/app/training/evolution?weeks=12`, { headers: bearer(token) });
    const body = await evolution.json() as {
      period: { from: string; to: string };
      weeks: { weekStart: string; sessions: number; tonnageKg: number | null }[];
      means: { sessions: number | null };
    };
    // The chart opens on the exercise with the most sessions; its table must match the sets.
    await page.goto('/treinos/evolucao?semanas=12');
    await expect(page.getByTestId('period-12')).toHaveAttribute('aria-pressed', 'true');
    const shownTrend = (await page.getByRole('group', { name: 'Exercício' })
      .locator('[aria-pressed="true"]').innerText()).trim();
    const sql = await db();
    try {
      const { rows } = await sql.query<{ local_day: string; estimate: string }>(
        `SELECT t.local_day::text, max(round(s.load_kg * (1 + s.reps / 30.0), 1))::text AS estimate
         FROM training_sets s JOIN training_sessions t ON t.id = s.session_id
         WHERE t.account_id = $1 AND s.exercise_name = $2 AND s.kind = 'work'
           AND t.local_day BETWEEN $3 AND $4
         GROUP BY t.local_day ORDER BY t.local_day`,
        [id, shownTrend, body.period.from, body.period.to],
      );
      expect(rows.length).toBeGreaterThan(5);
      const table = page.getByTestId('strength-table');
      await table.getByText('Ver em tabela').click();
      await expect(table.locator('tbody tr')).toHaveCount(rows.length);
      const last = Number(rows.at(-1)!.estimate);
      await expect(table.locator('tbody tr').last())
        .toContainText(`${last.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} kg`);
    } finally {
      await sql.end();
    }

    // AC-016.1: the missed week is a gap, and the mean of sessions leaves it out.
    const gaps = body.weeks.filter((week) => (
      week.sessions === 0 && week.weekStart < body.period.to
    ));
    expect(gaps.length).toBeGreaterThanOrEqual(1);
    // The seed trains an earlier plan, then the active one (016/FR-020), so the mean leaves the
    // gap out and averages the trained weeks of both.
    const trained = body.weeks.filter((week) => week.sessions > 0);
    const mean = trained.reduce((sum, week) => sum + week.sessions, 0) / trained.length;
    expect(body.means.sessions).toBeCloseTo(mean, 1);
    await expect(page.getByTestId('mean-sessions'))
      .toContainText(body.means.sessions!.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));
    const sessions = page.getByTestId('sessions-chart');
    await sessions.getByText('Ver em tabela').click();
    await expect(sessions.locator('tbody')).toContainText('sem treino');
    const tonnage = page.getByTestId('tonnage-chart');
    await tonnage.getByText('Ver em tabela').click();
    await expect(tonnage.locator('tbody')).toContainText('sem treino');

    // AC-017.1: Performance names the stalled exercise and its sessions without a rise.
    await page.goto('/treinos/evolucao?semanas=12&parte=performance');
    const plateau = page.getByTestId('fact-plateau').filter({ hasText: stalled });
    await expect(plateau).toBeVisible();
    await expect(plateau).toContainText(/\d+ sessões sem subir/u);
    await expect(plateau).toContainText('Sugestão calculada');
  },
);

test('AC-018.1 the bar and body weight are set by taps and saved', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'taps');
  await signInMemberUi(page, email);
  await page.goto('/treinos/ajustes');
  await expect(page.locator('main').locator('input, textarea, select')).toHaveCount(0);
  await page.getByTestId('bar-kg-15').click();
  await page.getByTestId('save-preferences').click();
  await expect(page.getByText('Ajustes salvos')).toBeVisible();
  const prefs = await request.get(`${api}/v1/app/training/preferences`, { headers: bearer(token) });
  expect(await prefs.json() as { barKg: number }).toMatchObject({ barKg: 15 });

  await page.getByTestId('weight-kg-plus1').click();
  await expect(page.getByTestId('weight-kg')).toHaveText('71 kg');
  const saved = page.waitForResponse((res) => res.url().includes('/v1/app/training/weight') && res.status() === 201);
  await page.getByTestId('save-weight').click();
  await saved;
});

test('NFR-003 another account reads none of the plan or its evolution', async ({ page, request }) => {
  test.setTimeout(180_000);
  const owner = await member(request, 'owner');
  await signInMemberUi(page, owner.email);
  await tapWizard(page);
  await page.getByTestId('use-plan').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  const plan = (await activePlan(request, owner.token))!;

  const other = await member(request, 'other');
  expect(await activePlan(request, other.token)).toBeNull();
  const patch = await request.patch(`${api}/v1/app/training/plan/lines/${plan.days[0]!.lines[0]!.id}`, {
    headers: bearer(other.token),
    data: {
      kind: 'numbers', setCount: 9, repLow: 6, repHigh: 10, restSeconds: 90,
    },
  });
  expect(patch.status()).toBe(404);
  const evolution = await request.get(`${api}/v1/app/training/evolution?weeks=4`, { headers: bearer(other.token) });
  expect((await evolution.json() as { plannedPerWeek: number | null }).plannedPerWeek).toBeNull();
});

test('a failed trainer read shows a failure with a retry, never the empty state (009/FR-008)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email } = await member(request, 'trainer-failure');
  await signInMemberUi(page, email);

  const failing = /\/v1\/app\/training\/(performance|today)(\?|$)/u;
  await page.route(failing, (route) => route.abort());
  await page.goto('/treinos');
  await expect(page.getByTestId('today-error')).toContainText('Não foi possível carregar', { timeout: 30_000 });
  await expect(page.getByTestId('today-no-plan')).toHaveCount(0);

  await page.goto('/treinos/evolucao?parte=performance');
  await expect(page.getByTestId('facts-error')).toContainText('Não foi possível carregar', { timeout: 30_000 });
  await expect(page.getByTestId('facts-empty')).toHaveCount(0);

  await page.unroute(failing);
  await page.getByTestId('facts-error').getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByTestId('facts-empty')).toBeVisible();
});
