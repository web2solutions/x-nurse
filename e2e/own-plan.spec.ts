import { expect, test } from '@playwright/test';
import {
  api, bearer, db, memberToken, newEmail, openNewRoutine, openTraining, resetAttempts,
  signInMemberUi, signUpMember,
} from './training-support';

// 007/FR-002 and 016/FR-009: a routine the member builds becomes the active plan, and that
// plan can change an exercise, add another from the catalog search, and keep the saved names.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('a built routine becomes the active plan and can add an exercise by search', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = newEmail('own-plan');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await openTraining(page);
  await openNewRoutine(page);

  await page.getByTestId('routine-title-Minha rotina').click();
  await page.getByTestId('day-0-add-line').click();
  await page.getByTestId('pick-search').fill('Remada curvada');
  await page.getByTestId('pick-remada-curvada').click();
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);
  await expect(page.getByRole('heading', { name: 'Minha rotina' })).toBeVisible();
  await expect(page.getByText('Remada curvada')).toBeVisible();

  const token = await memberToken(request, email);
  const read = async () => {
    const response = await request.get(`${api}/v1/app/training/plan`, { headers: bearer(token) });
    return (await response.json() as {
      plan: null | {
        title: string;
        days: { lines: { id: string; exerciseName: string; setCount: number }[] }[];
      };
    }).plan;
  };
  const created = await read();
  expect(created?.title).toBe('Minha rotina');
  expect(created?.days[0]?.lines.map((line) => line.exerciseName)).toEqual(['Remada curvada']);
  const line = created!.days[0]!.lines[0]!;
  await page.getByTestId(`sets-${line.id}-up`).click();
  await expect(page.getByTestId(`sets-${line.id}`)).toHaveText(String(line.setCount + 1));

  await page.getByTestId('plan-add-line').click();
  await page.getByTestId('pick-search').fill('Supino reto');
  await page.getByTestId('pick-supino-reto').click();
  await expect(page.getByText('Supino reto')).toBeVisible();

  const saved = await read();
  expect(saved?.days[0]?.lines.map((row) => row.exerciseName)).toEqual(['Remada curvada', 'Supino reto']);
  expect(saved?.days[0]?.lines[0]?.setCount).toBe(line.setCount + 1);
});
