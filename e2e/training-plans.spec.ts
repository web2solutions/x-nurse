import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { publishProduct, signUpCustomer } from './support';
import {
  accountId, api, bearer, changeSetFile, completeSession, db, importPrograms, logSet,
  memberToken, newEmail, openDraft, resetAttempts, seedProgram, signInMemberUi, signUpMember,
} from './training-support';
import choose from './choice';

// 016/FR-020 to FR-026 (XNU-206, second round): plans with history and statistics, the real
// week, complete team programs, honest records, navigable widgets, and every Agenda action.
// Real screens, the real API, and Postgres; the clock is the server's, so each test reads
// today's weekday in the member's time zone instead of pinning a date.

type Plan = {
  id: string;
  title: string;
  origin: 'wizard' | 'team' | 'own';
  active: boolean;
  weekdays: number[];
  sessionsDone: number;
  archivedAt: string | null;
};

const root = fileURLToPath(new URL('..', import.meta.url));
// The team programs the seed publishes (016/FR-023), read from the file the seed reads.
const demoPrograms = JSON.parse(readFileSync(
  new URL('../tools/seed/data/demo-programs.json', import.meta.url),
  'utf8',
)) as unknown[];
const timeZone = 'America/Sao_Paulo';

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
  await signUpMember(request, email, timeZone);
  return { email, token: await memberToken(request, email) };
}

async function plans(request: APIRequestContext, token: string): Promise<Plan[]> {
  const read = await request.get(`${api}/v1/app/training/plans`, { headers: bearer(token) });
  expect(read.status()).toBe(200);
  return (await read.json() as { plans: Plan[] }).plans;
}

/** Today's ISO weekday (1 = Monday … 7 = Sunday) and local day in the member's time zone. */
function today(): { weekday: number; localDay: string } {
  const now = new Date();
  const localDay = new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
  const short = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(now);
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(short) + 1;
  return { weekday, localDay };
}

/** Five catalog lines per day: what a complete team program day holds (016/FR-023). */
const fullDay = (label: string, names: string[]) => ({
  label,
  lines: names.map((exerciseName) => ({
    exerciseName, setCount: 3, repLow: 8, repHigh: 12, restSeconds: 90,
  })),
});

async function teamProgram(title: string): Promise<string> {
  const client = await db();
  try {
    return await seedProgram(client, {
      title,
      days: [
        fullDay('Dia A', ['Supino reto', 'Remada curvada', 'Agachamento livre', 'Desenvolvimento com halteres', 'Prancha']),
        fullDay('Dia B', ['Levantamento terra', 'Puxada alta', 'Leg press', 'Supino inclinado', 'Rosca direta']),
      ],
    });
  } finally {
    await client.end();
  }
}

/** Builds and saves a wizard plan by taps (016/FR-005). */
async function wizardPlan(page: Page): Promise<void> {
  await page.goto('/treinos/novo-plano');
  await ['goal-strength', 'days-3', 'minutes-60', 'equipment-gym', 'level-intermediate']
    .reduce(async (previous, testId) => {
      await previous;
      await page.getByTestId(testId).click();
    }, Promise.resolve());
  await page.getByTestId('use-plan').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
}

function seedTrainer(id: string): void {
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/trainer-demo.ts', [id, '0']),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

async function seededMember(request: APIRequestContext, tag: string) {
  const { email, token } = await member(request, tag);
  const client = await db();
  try {
    seedTrainer(await accountId(client, email));
  } finally {
    await client.end();
  }
  return { email, token };
}

test('AC-020.1 a team program becomes the active plan, and the first plan comes back from Meus planos', async ({ page, request }) => {
  test.setTimeout(180_000);
  const programId = await teamProgram(`Programa da equipe ${Date.now()}`);
  const { email, token } = await member(request, 'switch');
  await signInMemberUi(page, email);
  await wizardPlan(page);
  const [wizard] = await plans(request, token);
  expect(wizard).toMatchObject({ origin: 'wizard', active: true });

  // Using a team program asks first, then makes its copy the one active plan.
  await page.goto(`/treinos/programas/${programId}`);
  await page.getByTestId('use-program').click();
  await expect(page.getByRole('dialog')).toContainText(wizard!.title);
  await page.getByTestId('confirm-switch').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  const afterUse = await plans(request, token);
  expect(afterUse.filter((plan) => plan.active)).toHaveLength(1);
  const team = afterUse.find((plan) => plan.origin === 'team')!;
  expect(team.active).toBe(true);
  await page.goto('/treinos');
  await expect(page.getByTestId('today-plan-link')).toHaveText(team.title);

  // Meus planos keeps the wizard plan; one tap and a confirmation bring it back.
  await page.goto('/treinos/planos');
  await expect(page.getByTestId(`plan-card-${team.id}`)).toContainText('Ativo');
  await page.getByTestId(`plan-activate-${wizard!.id}`).click();
  await page.getByTestId('confirm-switch').click();
  await expect(page.getByTestId(`plan-activate-${team.id}`)).toBeVisible();
  const afterBack = await plans(request, token);
  expect(afterBack.filter((plan) => plan.active).map((plan) => plan.id)).toEqual([wizard!.id]);
  await page.goto('/treinos');
  await expect(page.getByTestId('today-plan-link')).toHaveText(wizard!.title);

  // Using the same program again reactivates its copy instead of adding a second one.
  await page.goto(`/treinos/programas/${programId}`);
  await expect(page.getByTestId('program-used-before')).toBeVisible();
  await page.getByTestId('use-program').click();
  await page.getByTestId('confirm-switch').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  const again = await plans(request, token);
  expect(again.filter((plan) => plan.origin === 'team')).toHaveLength(1);
  expect(again.find((plan) => plan.active)?.id).toBe(team.id);
});

test('AC-020.2 a change to the member copy leaves the team program as it was', async ({ page, request }) => {
  test.setTimeout(150_000);
  const programId = await teamProgram(`Programa intacto ${Date.now()}`);
  const { email, token } = await member(request, 'detached');
  await signInMemberUi(page, email);
  await page.goto(`/treinos/programas/${programId}`);
  await page.getByTestId('use-program').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  const team = (await plans(request, token)).find((plan) => plan.origin === 'team')!;

  await page.goto('/treinos/planos');
  await page.getByTestId(`plan-edit-${team.id}`).click();
  const line = page.getByTestId('day-0-line-0');
  await line.getByTestId('line-0-0-sets-up').click();
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);

  const client = await db();
  try {
    const { rows } = await client.query<{ set_count: number }>(
      `SELECT e.set_count FROM program_exercises e JOIN program_days d ON d.id = e.day_id
       WHERE d.program_id = $1 AND d.position = 0 AND e.position = 0`,
      [programId],
    );
    expect(rows).toEqual([{ set_count: 3 }]);
  } finally {
    await client.end();
  }
  const routine = await request.get(`${api}/v1/app/training/routines/${team.id}`, { headers: bearer(token) });
  const body = await routine.json() as { days: { lines: { setCount: number }[] }[] };
  expect(body.days[0]!.lines[0]!.setCount).toBe(4);
});

test('AC-021.1 an earlier plan shows the sessions and tonnage of its own logged sessions', async ({ page, request }) => {
  test.setTimeout(360_000);
  const { email, token } = await seededMember(request, 'stats');
  const earlier = (await plans(request, token)).find((plan) => !plan.active && plan.origin === 'wizard')!;
  expect(earlier.sessionsDone).toBeGreaterThan(0);

  const client = await db();
  let sql = { sessions: 0, tonnage: 0 };
  try {
    const { rows } = await client.query<{ sessions: number; tonnage: string }>(
      `SELECT count(DISTINCT t.id)::int AS sessions,
         COALESCE(sum(s.load_kg * s.reps) FILTER (WHERE s.kind <> 'warm-up'), 0)::text AS tonnage
       FROM training_sessions t LEFT JOIN training_sets s ON s.session_id = t.id
       WHERE t.routine_id = $1 AND t.status = 'completed'`,
      [earlier.id],
    );
    sql = { sessions: rows[0]!.sessions, tonnage: Number(rows[0]!.tonnage) };
  } finally {
    await client.end();
  }
  expect(earlier.sessionsDone).toBe(sql.sessions);
  const stats = await request.get(`${api}/v1/app/training/plans/${earlier.id}/stats`, { headers: bearer(token) });
  const body = await stats.json() as { tonnageKg: number; plan: { sessionsPlanned: number } };
  expect(Math.abs(body.tonnageKg - sql.tonnage)).toBeLessThanOrEqual(1);

  await signInMemberUi(page, email);
  await page.goto('/treinos/planos');
  await page.getByTestId(`plan-open-${earlier.id}`).click();
  await expect(page).toHaveURL(new RegExp(`/treinos/planos/${earlier.id}$`, 'u'));
  await expect(page.getByTestId('stats-sessions'))
    .toContainText(`${sql.sessions} de ${body.plan.sessionsPlanned}`);
  const tons = body.tonnageKg >= 1000
    ? `${(body.tonnageKg / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} t`
    : `${body.tonnageKg.toLocaleString('pt-BR')} kg`;
  await expect(page.getByTestId('stats-tonnage')).toContainText(tons);
  await expect(page.getByTestId('stats-adherence-chart')).toBeVisible();
  await expect(page.getByTestId('plan-stats-days')).toBeVisible();

  // Archiving keeps the history; the plan moves to the archived list and can come back.
  await page.getByTestId('stats-archive').click();
  await page.getByTestId('confirm-archive').click();
  await page.goto('/treinos/planos');
  await expect(page.getByTestId(`plan-card-${earlier.id}`)).toContainText('Arquivado');
  const archived = (await plans(request, token)).find((plan) => plan.id === earlier.id)!;
  expect(archived.archivedAt).not.toBeNull();
  expect(archived.sessionsDone).toBe(sql.sessions);
});

test('AC-022.1 AC-022.2 the week marks today, and a day off the plan is a rest day with the next workout', async ({ page, request }) => {
  test.setTimeout(150_000);
  const { email, token } = await member(request, 'week');
  await signInMemberUi(page, email);
  await wizardPlan(page);
  const now = today();
  const others = [1, 2, 3, 4, 5, 6, 7].filter((day) => day !== now.weekday);

  // Training today: the hero names today's workout and today's cell is planned and current.
  await page.goto('/treinos/plano');
  const chosen = new Set((await plans(request, token))[0]!.weekdays);
  const toggle = async (day: number) => {
    const before = (await plans(request, token))[0]!.weekdays.length;
    await page.getByTestId(`weekday-${day}`).click();
    await expect.poll(async () => (await plans(request, token))[0]!.weekdays.length)
      .not.toBe(before);
  };
  if (!chosen.has(now.weekday)) {
    await toggle(now.weekday);
  }
  await page.goto('/treinos');
  const cell = page.getByTestId(`week-day-${now.localDay}`);
  await expect(cell).toHaveAttribute('aria-current', 'date');
  await expect(cell).toHaveAttribute('data-status', 'planned');
  await expect(page.getByTestId('today-day')).toContainText('Hoje:');

  // Trained today: the planned day reads as done, never as rest, and names the next workout.
  const done = await openDraft(request, token);
  await logSet(request, token, done, {
    exerciseName: 'Agachamento livre', loadKg: 60, reps: 8, kind: 'work',
  });
  await completeSession(request, token, done);
  await page.reload();
  await expect(page.getByTestId('today-day')).toHaveText('Treino de hoje feito');
  await expect(page.getByTestId('today-next-on')).toContainText('Próximo treino:');
  await expect(cell).toHaveAttribute('data-status', 'done');
  const client = await db();
  try {
    await client.query('DELETE FROM training_sessions WHERE id = $1', [done]);
  } finally {
    await client.end();
  }

  // Off today: the hero says rest and names the next planned day.
  await page.goto('/treinos/plano');
  if (!(await plans(request, token))[0]!.weekdays.includes(others[0]!)) {
    await toggle(others[0]!);
  }
  await toggle(now.weekday);
  expect((await plans(request, token))[0]!.weekdays).not.toContain(now.weekday);
  await page.goto('/treinos');
  await expect(page.getByTestId('today-day')).toHaveText('Hoje é descanso');
  await expect(page.getByTestId('today-next-on')).toContainText('Próximo treino:');
  await expect(page.getByTestId(`week-day-${now.localDay}`)).toHaveAttribute('data-status', 'rest');
});

test('AC-023.1 every seeded team program lists each day it promises with 5 to 8 exercises', async ({ page, request }) => {
  test.setTimeout(180_000);
  expect(importPrograms(changeSetFile([...demoPrograms]))).toContain('exit:0');
  const client = await db();
  let programs: { id: string; title: string; days: number }[] = [];
  try {
    const { rows } = await client.query<{ id: string; title: string; days: number }>(
      `SELECT p.id, p.title, count(d.id)::int AS days FROM programs p
       JOIN program_days d ON d.program_id = p.id
       WHERE p.source_key = 'demo-seed' AND p.retired_at IS NULL GROUP BY p.id, p.title`,
    );
    programs = rows;
  } finally {
    await client.end();
  }
  expect(programs.map((program) => program.days).sort()).toEqual([2, 3, 3, 4]);
  const { email } = await member(request, 'programs');
  await signInMemberUi(page, email);
  await programs.reduce(async (previous, program) => {
    await previous;
    await page.goto(`/treinos/programas/${program.id}`);
    const days = page.locator('[data-testid^="program-day-"]');
    await expect(days).toHaveCount(program.days);
    const counts = await days.evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll('li').length));
    counts.forEach((count) => {
      expect(count, program.title).toBeGreaterThanOrEqual(5);
      expect(count, program.title).toBeLessThanOrEqual(8);
    });
  }, Promise.resolve());
});

test('AC-024.1 a body-weight pull-up record reads in repetitions, never as an estimated 1RM', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email, token } = await member(request, 'reps');
  // A record is a session that beats the earlier best: yesterday 9 repetitions, today 11.
  const pullUps = async (reps: number) => {
    const session = await openDraft(request, token);
    await logSet(request, token, session, {
      exerciseName: 'Barra fixa', loadKg: 0, reps, kind: 'work',
    });
    await completeSession(request, token, session);
    return session;
  };
  const first = await pullUps(9);
  const client = await db();
  try {
    await client.query(
      'UPDATE training_sessions SET local_day = local_day - 1 WHERE id = $1',
      [first],
    );
  } finally {
    await client.end();
  }
  await pullUps(11);

  await signInMemberUi(page, email);
  await page.goto('/treinos');
  const record = page.getByTestId('record-barra-fixa');
  await expect(record).toContainText('11 repetições');
  await expect(record).not.toContainText('1RM');
  await expect(record).not.toContainText('kg');
});

test('AC-025.1 the weekday, record, streak, and count on Today open their detail', async ({ page, request }) => {
  test.setTimeout(360_000);
  const { email, token } = await seededMember(request, 'widgets');
  await signInMemberUi(page, email);
  await page.goto('/treinos');

  const done = page.locator('[data-testid^="week-day-"][data-status="done"]').first();
  // The demo seed stops at yesterday. On Monday this week has no finished day yet.
  if (await done.count() === 0) {
    const draft = await openDraft(request, token);
    await logSet(request, token, draft, {
      exerciseName: 'Supino reto', loadKg: 40, reps: 8, kind: 'work',
    });
    await completeSession(request, token, draft);
    await page.reload();
  }
  await expect(done).toBeVisible();
  const doneDay = (await done.getAttribute('data-testid'))!.replace('week-day-', '');
  await done.click();
  await expect(page).toHaveURL(new RegExp(`/treinos/historico\\?dia=${doneDay}$`, 'u'));
  await expect(page.locator('[data-testid^="history-sets-"]').first()).toBeVisible();

  await page.goto('/treinos');
  const record = page.locator('[data-testid^="record-"]').first();
  const slug = (await record.getAttribute('data-testid'))!.replace('record-', '');
  await record.click();
  await expect(page).toHaveURL(new RegExp(`/treinos/exercicios/${slug}#historico$`, 'u'));
  await expect(page.locator('#historico')).toBeInViewport();

  await page.goto('/treinos');
  await page.getByTestId('today-streak').click();
  await expect(page).toHaveURL(/\/treinos\/evolucao#consistencia$/u);
  await expect(page.locator('#consistencia')).toBeInViewport();

  await page.goto('/treinos');
  await page.getByTestId('week-count').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
});

test('AC-026.1 every Treinos screen of a trained member loads without a failed request or console error', async ({ page, request }) => {
  test.setTimeout(360_000);
  const { email, token } = await seededMember(request, 'sweep');
  const [active] = (await plans(request, token)).filter((plan) => plan.active);
  await signInMemberUi(page, email);
  // Failures count from the signed-in screens on; the sign-in page probes the session first.
  const failures: string[] = [];
  // 033: a customer who is not a professional gets 404 from GET /v1/professional/me.
  // The shell probes that route on every signed-in screen; the browser logs the 404.
  let professionalMisses = 0;
  page.on('response', (response) => {
    if (!response.url().startsWith(api) || response.status() < 400) {
      return;
    }
    if (response.status() === 404 && response.url().endsWith('/v1/professional/me')) {
      professionalMisses += 1;
      return;
    }
    failures.push(`${response.status()} ${response.url()}`);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') {
      return;
    }
    const text = message.text();
    if (professionalMisses > 0 && text.includes('status of 404')) {
      professionalMisses -= 1;
      return;
    }
    failures.push(`console: ${text}`);
  });
  const routes = [
    '/treinos', '/treinos/plano', '/treinos/planos', `/treinos/planos/${active!.id}`,
    '/treinos/exercicios', '/treinos/exercicios/supino-reto', '/treinos/evolucao',
    '/treinos/evolucao?parte=performance', '/treinos/historico', '/treinos/ajustes',
    '/treinos/novo-plano', '/agenda',
  ];
  await routes.reduce(async (previous, route) => {
    await previous;
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Não foi possível carregar')).toHaveCount(0);
  }, Promise.resolve());
  expect(failures).toEqual([]);
});

test('AC-026.2 every Agenda action is stored and shown, and the destructive ones ask first', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill('AG-1');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const row = () => page.getByTestId('protocol-row').filter({ hasText: product.name }).first();
  const status = page.getByRole('status');

  await row().getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog').getByLabel('Dose (mg)').fill('0,75');
  await page.getByRole('dialog').getByLabel('Horário', { exact: true }).fill('07:30');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(status).toHaveText('Protocolo atualizado.');
  await page.reload();
  await expect(row()).toContainText('0,75');
  await expect(row()).toContainText('07:30');

  await row().getByRole('button', { name: 'Pausar' }).click();
  await expect(status).toHaveText('Protocolo pausado.');
  await page.reload();
  await expect(row().getByRole('button', { name: 'Retomar' })).toBeVisible();
  await row().getByRole('button', { name: 'Retomar' }).click();
  await expect(status).toHaveText('Protocolo retomado.');
  await page.reload();
  await expect(row().getByRole('button', { name: 'Pausar' })).toBeVisible();

  // Completing asks first; cancelling keeps the protocol active.
  await row().getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByRole('dialog', { name: `Concluir ${product.name}?` })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(row().getByRole('button', { name: 'Pausar' })).toBeVisible();
  await row().getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('dialog', { name: `Concluir ${product.name}?` })
    .getByRole('button', { name: 'Concluir' }).click();
  await page.reload();
  await expect(row().getByTestId('ended-on')).toBeVisible();

  await row().getByRole('button', { name: 'Reutilizar' }).click();
  await expect(status).toHaveText('Rascunho criado a partir do protocolo concluído.');
  await page.reload();
  await expect(page.getByTestId('protocol-row').filter({ hasText: product.name })).toHaveCount(2);

  // Deleting asks first and cannot be undone; the confirmed row is gone after a reload.
  const rows = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await rows.first().getByRole('button', { name: `Excluir ${product.name}` }).click();
  await expect(page.getByText('Esta ação não pode ser desfeita')).toBeVisible();
  await page.getByRole('dialog', { name: `Excluir ${product.name}?` })
    .getByRole('button', { name: 'Excluir' }).click();
  await page.reload();
  await expect(rows).toHaveCount(1);
});
