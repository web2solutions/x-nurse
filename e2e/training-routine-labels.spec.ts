import { expect, test, type Locator } from '@playwright/test';
import {
  api, bearer, db, memberToken, newEmail, openNewRoutine, openTraining, resetAttempts,
  signInMemberUi, signUpMember,
} from './training-support';

// XNU-106 (007/AC-002.1..AC-002.3, NFR-004; 016/FR-009, FR-013): every number of a routine line
// has a visible label tied to its stepper, on desktop and on a phone; the exercise comes from the
// catalog picker; creation and editing still save through the real screen, API, and Postgres.

const labels = ['Séries', 'Repetições mínimas', 'Repetições máximas', 'Descanso'];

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
    // The visible text names the stepper group, so the group is found by that text.
    const group = line.getByRole('group', { name: label, exact: true });
    await expect(group).toBeVisible();
    await expect(group.getByText(label, { exact: true })).toBeVisible();
  }));
  await expect(line.locator('input, textarea, select')).toHaveCount(0);
}

async function tap(line: Locator, testId: string, times: number) {
  await Array.from({ length: times }).reduce(async (previous) => {
    await previous;
    await line.getByTestId(testId).click();
  }, Promise.resolve());
}

test('routine line targets carry visible labels when creating and editing (XNU-106)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('labels');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  await openNewRoutine(page);

  await page.getByTestId('routine-title-Rotina de força').click();
  await expect(page.getByTestId('day-0-label')).toHaveText('Dia A');
  await page.getByTestId('day-0-add-line').click();
  await page.getByTestId('pick-muscle-back').click();
  await page.getByTestId('pick-remada-curvada').click();
  const line = page.getByTestId('day-0-line-0');
  await expect(line).toContainText('Remada curvada');
  await expectVisibleLabels(line);
  // From the defaults 3 × 8–12 and 1:30 to 4 × 6–10 and 1:15.
  await tap(line, 'line-0-0-sets-up', 1);
  await tap(line, 'line-0-0-rep-low-down', 2);
  await tap(line, 'line-0-0-rep-high-down', 2);
  await tap(line, 'line-0-0-rest-down', 1);
  await expect(line.getByTestId('line-0-0-rest')).toHaveText('1:15');
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);

  const token = await memberToken(request, email);
  const read = async () => {
    const response = await request.get(`${api}/v1/app/training/routines`, { headers: bearer(token) });
    type Line = {
      exerciseName: string;
      setCount: number;
      repLow: number;
      repHigh: number;
      restSeconds: number | null;
    };
    const { routines } = await response.json() as { routines: {
      id: string; title: string; days: { label: string; lines: Line[] }[];
    }[] };
    return routines[0]!;
  };
  const created = await read();
  expect(created).toMatchObject({ title: 'Rotina de força', days: [{ label: 'Dia A' }] });
  expect(created.days[0]!.lines[0]).toMatchObject({
    exerciseName: 'Remada curvada', setCount: 4, repLow: 6, repHigh: 10, restSeconds: 75,
  });

  // On a phone the labels stay visible, and an edit is saved.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/treinos/planos');
  await page.getByTestId(`plan-edit-${created.id}`).click();
  const edited = page.getByTestId('day-0-line-0');
  await expectVisibleLabels(edited);
  await expect(edited.getByTestId('line-0-0-rest')).toHaveText('1:15');
  await tap(edited, 'line-0-0-rest-up', 3);
  await expect(edited.getByTestId('line-0-0-rest')).toHaveText('2:00');
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  expect((await read()).days[0]!.lines[0]!.restSeconds).toBe(120);
});
