import { expect, test, type Page } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import {
  api, bearer, changeSetFile, createOperator, db, importPrograms, memberToken, newEmail,
  openDraft, openNewRoutine, openTraining, resetAttempts, seedProgram, signInMemberUi,
  signInOperatorUi,
  signUpMember, site, ptSite, withLaunchState,
} from './training-support';

// 007/T-110: programs and routines — import, catalog, detached copies, backoffice edits, and
// the member/operator boundary. Real screens, real API, real Postgres. The launch-dependent
// reads hold the switch through withLaunchState: CI runs parallel workers and an unlocked
// flip from another spec can land in the middle of a page load.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function openProgramEdit(page: Page, programId: string, title: string) {
  await page.getByRole('link', { name: 'Programas' }).first().click();
  await expect(page).toHaveURL(/\/medicina-esportiva\/programas$/u);
  await page.getByLabel('Buscar programa').fill(title);
  const row = page.getByTestId(`admin-program-${programId}`);
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Abrir linha' }).click();
  await page.getByRole('tab', { name: 'Edição', exact: true }).click();
}

test('AC-001.1 an imported program shows in the catalog with its structure; the public page hides the source key', async ({ page, request }) => {
  test.setTimeout(120_000);
  const externalId = `prog-${Date.now()}`;
  const out = importPrograms(changeSetFile([{
    sourceKey: 'e2e-source',
    externalId,
    title: 'Força total E2E',
    days: [
      {
        label: 'Dia A',
        exercises: [{
          name: 'Supino', sets: 3, repLow: 6, repHigh: 8, rest: 120,
        }],
      },
      {
        label: 'Dia B',
        exercises: [{
          name: 'Agachamento', sets: 4, repLow: 5, repHigh: 5, rest: 180,
        }],
      },
    ],
  }]));
  expect(out).toContain('"applied":1');

  const client = await db();
  let programId = '';
  try {
    const { rows } = await client.query<{ id: string; source_key: string }>(
      'SELECT id, source_key FROM programs WHERE external_id = $1',
      [externalId],
    );
    expect(rows).toHaveLength(1);
    programId = rows[0]!.id;
    const sourceKey = rows[0]!.source_key;

    const email = newEmail('catalog');
    await signUpMember(request, email);
    await signInMemberUi(page, email);
    await openTraining(page);
    await expect(page.getByTestId(`program-${programId}`)).toContainText('Força total E2E');
    await expect(page.getByTestId(`program-${programId}`)).toContainText('2 dias');
    // 016/FR-023: the program page shows every day the program promises.
    await page.getByTestId(`program-${programId}`).click();
    await expect(page.getByTestId('program-day-Dia A')).toBeVisible();
    await expect(page.getByTestId('program-day-Dia B')).toBeVisible();
    await openTraining(page);

    // The public page shows the structure and never the source key (007/FR-009).
    await withLaunchState(false, async () => {
      const visitor = await page.context().browser()!.newPage();
      await visitor.goto(`${ptSite(site, '/programas')}/${programId}`);
      await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Força total E2E');
      await expect(visitor.getByText('3 séries de 6–8 repetições · descanso 120s')).toBeVisible();
      await expect(visitor.getByText('4 séries de 5–5 repetições · descanso 180s')).toBeVisible();
      expect(await visitor.content()).not.toContain(sourceKey);
      await visitor.close();
    });
  } finally {
    await client.end();
  }
});

test('AC-001.2 retiring a program hides it from the catalog and the public page; the started copy still opens', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let programId = '';
  try {
    programId = await seedProgram(client, {
      title: 'Programa para aposentar',
      days: [{
        label: 'Único',
        lines: [{
          exerciseName: 'Remada', setCount: 3, repLow: 8, repHigh: 10,
        }],
      }],
    });
  } finally {
    await client.end();
  }

  const email = newEmail('retire');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const started = await request.post(`${api}/v1/app/training/programs/${programId}/start`, {
    headers: bearer(token),
    data: {},
  });
  expect(started.status()).toBe(201);
  const routine = await started.json() as { id: string; title: string };

  const operator = createOperator('catalog editor');
  await signInOperatorUi(page, operator);
  await openProgramEdit(page, programId, 'Programa para aposentar');
  await page.getByTestId(`retire-program-${programId}`).click();
  await confirmOfficeWrite(page, true);
  await expect(page.getByTestId(`admin-program-${programId}`)).toContainText('aposentado');

  const catalog = await request.get(`${api}/v1/app/training/programs`, { headers: bearer(token) });
  expect((await catalog.json() as { programs: { id: string }[] }).programs.map((p) => p.id))
    .not.toContain(programId);
  const visitor = await page.context().browser()!.newPage();
  const hidden = await visitor.goto(`${ptSite(site, '/programas')}/${programId}`);
  expect(hidden?.status()).toBe(404);
  await visitor.close();

  // The detached copy still opens.
  const copy = await request.get(`${api}/v1/app/training/routines/${routine.id}`, {
    headers: bearer(token),
  });
  expect(copy.status()).toBe(200);
  expect((await copy.json() as { title: string }).title).toBe('Programa para aposentar');
});

test('AC-002.1 starting a published program copies days and lines with no link back', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let programId = '';
  try {
    programId = await seedProgram(client, {
      title: 'Cópia destacada',
      days: [
        {
          label: 'Dia 1',
          lines: [{
            exerciseName: 'Supino', setCount: 3, repLow: 6, repHigh: 8,
          }],
        },
        {
          label: 'Dia 2',
          lines: [{
            exerciseName: 'Agachamento', setCount: 4, repLow: 5, repHigh: 5,
          }],
        },
      ],
    });
  } finally {
    await client.end();
  }

  const email = newEmail('copy');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  // 016/FR-020: with no plan yet, using a program makes its copy the active plan at once.
  await page.getByTestId(`program-${programId}`).click();
  await page.getByTestId('use-program').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cópia destacada');

  const token = await memberToken(request, email);
  const routines = await request.get(`${api}/v1/app/training/routines`, { headers: bearer(token) });
  const list = (await routines.json() as { routines: {
    title: string; days: { label: string; lines: { exerciseName: string; setCount: number }[] }[];
  }[] }).routines;
  expect(list).toHaveLength(1);
  expect(list[0]!.title).toBe('Cópia destacada');
  expect(list[0]!.days.map((day) => day.label)).toEqual(['Dia 1', 'Dia 2']);
  expect(list[0]!.days[0]!.lines[0]).toMatchObject({ exerciseName: 'Supino', setCount: 3 });
  expect(JSON.stringify(list[0])).not.toContain('programId');
  expect(JSON.stringify(list[0])).not.toContain(programId);
});

test('AC-002.2 renaming the catalog program does not rename the member copy', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let programId = '';
  try {
    programId = await seedProgram(client, {
      title: 'Nome original',
      days: [{
        label: 'Dia A',
        lines: [{
          exerciseName: 'Puxada', setCount: 3, repLow: 8, repHigh: 10,
        }],
      }],
    });
  } finally {
    await client.end();
  }
  const email = newEmail('rename');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  await request.post(`${api}/v1/app/training/programs/${programId}/start`, {
    headers: bearer(token),
    data: {},
  });

  const operator = createOperator('catalog editor');
  await signInOperatorUi(page, operator);
  await openProgramEdit(page, programId, 'Nome original');
  await page.getByTestId(`program-title-${programId}`).fill('Nome trocado pelo editor');
  await page.getByTestId(`save-program-${programId}`).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId(`program-title-${programId}`)).toHaveValue('Nome trocado pelo editor');

  const routines = await request.get(`${api}/v1/app/training/routines`, { headers: bearer(token) });
  expect((await routines.json() as { routines: { title: string }[] }).routines[0]!.title)
    .toBe('Nome original');
});

test('AC-002.3 a routine built without a program is saved with the chosen days', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('builder');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  await openNewRoutine(page);

  // 016/FR-009, FR-013: title by chip, exercises from the catalog picker, numbers by steppers.
  await page.getByTestId('routine-title-Rotina de hipertrofia').click();
  await page.getByTestId('day-0-add-line').click();
  await page.getByTestId('pick-muscle-legs').click();
  await page.getByTestId('pick-agachamento-bulgaro').click();
  const line = page.getByTestId('day-0-line-0');
  await line.getByTestId('line-0-0-sets-up').click();
  await line.getByTestId('line-0-0-rep-low-down').click();
  await line.getByTestId('line-0-0-rep-low-down').click();
  await line.getByTestId('line-0-0-rep-high-down').click();
  await line.getByTestId('line-0-0-rep-high-down').click();
  await page.getByTestId('add-day').click();
  await expect(page.getByTestId('day-1-label')).toHaveText('Dia B');
  await page.getByTestId('day-1-add-line').click();
  await page.getByTestId('pick-muscle-chest').click();
  await page.getByTestId('pick-supino-reto').click();
  const second = page.getByTestId('day-1-line-0');
  await second.getByTestId('line-1-0-sets-up').click();
  await second.getByTestId('line-1-0-sets-up').click();
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);

  const token = await memberToken(request, email);
  const routines = await request.get(`${api}/v1/app/training/routines`, { headers: bearer(token) });
  const list = (await routines.json() as { routines: {
    title: string;
    days: {
      label: string;
      lines: {
        exerciseName: string;
        setCount: number;
        repLow: number;
        repHigh: number;
        restSeconds: number | null;
      }[];
    }[];
  }[] }).routines;
  expect(list).toHaveLength(1);
  expect(list[0]!.title).toBe('Rotina de hipertrofia');
  expect(list[0]!.days.map((day) => day.label)).toEqual(['Dia A', 'Dia B']);
  expect(list[0]!.days[0]!.lines[0]).toMatchObject({
    exerciseName: 'Agachamento búlgaro', setCount: 4, repLow: 6, repHigh: 10, restSeconds: 90,
  });
  expect(list[0]!.days[1]!.lines[0]).toMatchObject({
    exerciseName: 'Supino reto', setCount: 5, repLow: 8, repHigh: 12, restSeconds: 90,
  });
});

test('a new routine opens with a labeled day, no typed field, and cannot save empty', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('blank');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  await openNewRoutine(page);

  await expect(page.getByTestId('day-0-label')).toHaveText('Dia A');
  await expect(page.getByTestId('day-0-line-0')).toHaveCount(0);
  await expect(page.locator('main').locator('input, textarea, select')).toHaveCount(0);
  await expect(page.getByTestId('save-routine')).toBeDisabled();
  await page.getByTestId('add-day').click();
  await expect(page.getByTestId('day-1-label')).toHaveText('Dia B');
  await expect(page.getByTestId('save-routine')).toBeDisabled();
});

test('AC-013.1 an operator title edit is recorded and the next import skips the program', async ({ page }) => {
  test.setTimeout(120_000);
  const externalId = `skip-${Date.now()}`;
  const row = {
    sourceKey: 'e2e-source',
    externalId,
    title: 'Título importado',
    days: [{
      label: 'Dia A',
      exercises: [{
        name: 'Supino', sets: 3, repLow: 6, repHigh: 8,
      }],
    }],
  };
  expect(importPrograms(changeSetFile([row]))).toContain('"applied":1');

  const client = await db();
  let programId = '';
  try {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM programs WHERE external_id = $1',
      [externalId],
    );
    programId = rows[0]!.id;
  } finally {
    await client.end();
  }

  const operator = createOperator('catalog editor');
  await signInOperatorUi(page, operator);
  await openProgramEdit(page, programId, 'Título importado');
  await page.getByTestId(`program-title-${programId}`).fill('Título do operador');
  await page.getByTestId(`save-program-${programId}`).click();
  await confirmOfficeWrite(page);
  await page.getByLabel('Buscar programa').fill('Título do operador');
  await expect(page.getByTestId(`admin-program-${programId}`)).toContainText('Título do operador');
  await expect(page.getByTestId(`admin-program-${programId}`)).toContainText('editado');

  const out = importPrograms(changeSetFile([{ ...row, title: 'Título importado de novo' }]));
  expect(out).toContain('"skipped":1');
  expect(out).toContain('"applied":0');

  const check = await db();
  try {
    const { rows } = await check.query<{ title: string; operator_edited_at: string | null }>(
      'SELECT title, operator_edited_at FROM programs WHERE external_id = $1',
      [externalId],
    );
    expect(rows[0]!.title).toBe('Título do operador');
    expect(rows[0]!.operator_edited_at).not.toBeNull();
  } finally {
    await check.end();
  }
});

test('AC-013.2 a retired program leaves the member catalog', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let programId = '';
  try {
    programId = await seedProgram(client, {
      title: 'Saindo do catálogo',
      days: [{
        label: 'Dia A',
        lines: [{
          exerciseName: 'Supino', setCount: 3, repLow: 8, repHigh: 10,
        }],
      }],
    });
  } finally {
    await client.end();
  }
  const email = newEmail('gone');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const before = await request.get(`${api}/v1/app/training/programs`, { headers: bearer(token) });
  expect((await before.json() as { programs: { id: string }[] }).programs.map((p) => p.id))
    .toContain(programId);

  const operator = createOperator('catalog editor');
  await signInOperatorUi(page, operator);
  await openProgramEdit(page, programId, 'Saindo do catálogo');
  await page.getByTestId(`retire-program-${programId}`).click();
  await confirmOfficeWrite(page, true);
  await expect(page.getByTestId(`admin-program-${programId}`)).toContainText('aposentado');

  const after = await request.get(`${api}/v1/app/training/programs`, { headers: bearer(token) });
  expect((await after.json() as { programs: { id: string }[] }).programs.map((p) => p.id))
    .not.toContain(programId);
});

test('AC-013.3 a catalog editor cannot open a member session', async ({ request }) => {
  test.setTimeout(120_000);
  const email = newEmail('boundary');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await request.post(`${api}/v1/app/training/sessions/${sessionId}/sets`, {
    headers: bearer(token),
    data: {
      exerciseName: 'Supino', loadKg: 100, reps: 6, kind: 'work',
    },
  });

  const operator = createOperator('catalog editor');
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: operator, password: 'operator long password' },
  });
  expect(signIn.status()).toBe(200);
  const operatorToken = (await signIn.json() as { token: string }).token;

  const denied = await request.get(`${api}/v1/app/training/sessions/${sessionId}`, {
    headers: bearer(operatorToken),
  });
  expect([401, 403]).toContain(denied.status());
  expect(await denied.text()).not.toContain('loadKg');
});
