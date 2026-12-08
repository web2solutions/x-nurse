import { expect, test, type Locator } from '@playwright/test';
import {
  api, bearer, db, memberToken, newEmail, openTraining, resetAttempts, signInMemberUi, signUpMember,
} from './training-support';

// XNU-106 (007/AC-002.1..AC-002.3, NFR-004): every number of a routine line has a visible label
// tied to its field, on desktop and on a phone, and creation and editing still save through the
// real screen, API, and Postgres.

const labels = ['Exercício', 'Séries', 'Repetições mínimas', 'Repetições máximas', 'Descanso em segundos'];

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function expectVisibleLabels(line: Locator) {
  await Promise.all(labels.map(async (label) => {
    // The visible text is a <label> for the field, so the field is found by that text.
    await expect(line.locator('label', { hasText: label })).toBeVisible();
    await expect(line.getByLabel(label, { exact: true })).toBeVisible();
  }));
}

test('routine line targets carry visible labels when creating and editing (XNU-106)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('labels');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  await page.getByTestId('new-routine').click();

  await page.getByTestId('routine-title').fill('Rotina rotulada');
  await page.getByTestId('day-0-label').fill('Dia A');
  const line = page.getByTestId('day-0-line-0');
  await expectVisibleLabels(line);
  await line.getByLabel('Exercício', { exact: true }).fill('Remada curvada');
  await line.getByLabel('Séries', { exact: true }).fill('4');
  await line.getByLabel('Repetições mínimas', { exact: true }).fill('6');
  await line.getByLabel('Repetições máximas', { exact: true }).fill('10');
  await line.getByLabel('Descanso em segundos', { exact: true }).fill('75');
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos$/u);

  const token = await memberToken(request, email);
  const read = async () => {
    const response = await request.get(`${api}/v1/app/training/routines`, { headers: bearer(token) });
    type Line = { setCount: number; repLow: number; repHigh: number; restSeconds: number | null };
    const { routines } = await response.json() as { routines: {
      id: string; days: { lines: Line[] }[];
    }[] };
    return routines[0]!;
  };
  const created = await read();
  expect(created.days[0]!.lines[0]).toMatchObject({
    setCount: 4, repLow: 6, repHigh: 10, restSeconds: 75,
  });

  // On a phone the labels stay visible, and an edit is saved.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByTestId(`routine-${created.id}`).click();
  const edited = page.getByTestId('day-0-line-0');
  await expectVisibleLabels(edited);
  await expect(edited.getByLabel('Descanso em segundos', { exact: true })).toHaveValue('75');
  await edited.getByLabel('Descanso em segundos', { exact: true }).fill('120');
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos$/u);
  expect((await read()).days[0]!.lines[0]!.restSeconds).toBe(120);
});
