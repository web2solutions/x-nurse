import { expect, test, type Page } from '@playwright/test';
import {
  db, logMeal, member, openNutrition, readDay, resetAttempts, seedFoods, signInMemberUi,
} from './nutrition-support';

// 029/FR-005 (XNU-439): a Desfazer notice lives six seconds of answered page time. When the
// main thread is held past those six seconds — the first software-rendered 3D drawing held
// the page for about that long — the notice must still be there and the undo must work, for
// a write and for a deletion. Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

/** Holds the page main thread, as the first software-rendered 3D drawing held it. */
async function holdPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const end = Date.now() + 7_000;
    while (Date.now() < end) { /* nothing on the page answers while this runs */ }
  });
}

test('029/AC-005.1 a write undone after the page was held for seven seconds leaves nothing', async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Segurado escreve ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 50 } }]);
  const a = await member(request, 'held-write');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId(`diary-open-${entryId}`).click();
  await page.getByTestId(`diary-grams-${entryId}`).fill('150');
  await page.getByTestId(`diary-save-${entryId}`).click();
  const undo = page.getByRole('button', { name: 'Desfazer' });
  await expect(undo).toBeVisible();
  const written = (await readDay(request, a.token)).entries.find((one) => one.id === entryId);
  expect(written?.grams).toBe(150);
  // A wall clock would already have taken the notice away while the page was held.
  await holdPage(page);
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(page.getByText('Desfeito')).toBeVisible();

  const entry = (await readDay(request, a.token)).entries.find((one) => one.id === entryId);
  expect(entry?.grams).toBe(100);
});

test('029/AC-005.1 a deletion undone after the page was held for seven seconds never reaches the server', async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Segurado apaga ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 50 } }]);
  const a = await member(request, 'held-delete');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId(`diary-delete-${entryId}`).click();
  const undo = page.getByRole('button', { name: 'Desfazer' });
  await expect(undo).toBeVisible();
  await expect(page.getByTestId('meal-none')).toHaveCount(0);
  // The held page must not send the deletion behind the still-visible notice, either.
  await holdPage(page);
  await expect(undo).toBeVisible();
  expect((await readDay(request, a.token)).entries.map((one) => one.id)).toContain(entryId);

  await undo.click();
  await expect(page.getByTestId('meal-none').getByTestId(`diary-entry-${entryId}`)).toBeVisible();
  expect((await readDay(request, a.token)).entries.map((one) => one.id)).toContain(entryId);
});
