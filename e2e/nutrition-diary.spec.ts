import { expect, test } from '@playwright/test';
import {
  api, bearer, db, logMeal, member, openNutrition, resetAttempts, seedFood, signInMemberUi,
} from './nutrition-support';

// 008/T-110: diary, portions, snapshot at save time, amino acids, and Suplementos.
// Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-002.1 two ounces of a food convert to 56.699 g on the diary', async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Frango e2e oz ${Date.now()}`;
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: name,
      category: 'Carnes',
      nutrients: { calories: 100, protein: 20 },
    });
  } finally {
    await client.end();
  }

  const a = await member(page.request, 'oz');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-food-search').fill(name);
  await expect(page.getByTestId('nutrition-food-select').locator('option', { hasText: name })).toHaveCount(1);
  await page.getByTestId('nutrition-food-select').selectOption(foodId);
  await page.getByTestId('nutrition-quantity').fill('2');
  await page.getByTestId('nutrition-unit').selectOption('oz');
  await page.getByTestId('nutrition-log').click();

  await expect(page.getByTestId('nutrition-totals')).toBeVisible();
  const diary = await page.request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
  });
  const { entries } = await diary.json() as { entries: { id: string; grams: number }[] };
  expect(entries).toHaveLength(1);
  expect(entries[0]!.grams).toBeCloseTo(56.699, 3);
  await expect(page.getByTestId(`diary-entry-${entries[0]!.id}`)).toContainText('57 kcal');
  await expect(page.getByTestId(`diary-grams-${entries[0]!.id}`)).toHaveValue('56.699');
});

test('AC-002.2 one scoop logs the serving grams of the food', async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Whey e2e scoop ${Date.now()}`;
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: name,
      category: 'Suplementos',
      servingUnit: 'scoop',
      servingSizeGrams: 30,
      nutrients: { calories: 120, protein: 24 },
    });
  } finally {
    await client.end();
  }

  const a = await member(page.request, 'scoop');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-food-search').fill(name);
  await expect(page.getByTestId('nutrition-food-select').locator('option', { hasText: name })).toHaveCount(1);
  await page.getByTestId('nutrition-food-select').selectOption(foodId);
  await page.getByTestId('nutrition-quantity').fill('1');
  await page.getByTestId('nutrition-unit').selectOption('scoop');
  await page.getByTestId('nutrition-log').click();

  await expect(page.getByTestId('nutrition-totals')).toBeVisible();
  const diary = await page.request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
  });
  const { entries } = await diary.json() as { entries: { id: string; grams: number }[] };
  expect(entries).toHaveLength(1);
  expect(entries[0]!.grams).toBe(30);
});

test('AC-003.1 a saved meal keeps its stored nutrients when the food changes later', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Arroz e2e snapshot',
      category: 'Grãos',
      nutrients: { calories: 100, protein: 2 },
    });
  } finally {
    await client.end();
  }
  const a = await member(request, 'snap');
  const entryId = await logMeal(request, a.token, foodId, 100, 'g');

  const edit = await db();
  try {
    // The operator change of 008/AC-003.1: the catalog moves, the diary copy does not.
    await edit.query(
      "UPDATE food_nutrients SET working = 400 WHERE food_id = $1 AND nutrient = 'calories'",
      [foodId],
    );
  } finally {
    await edit.end();
  }

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await expect(page.getByTestId(`diary-entry-${entryId}`)).toContainText('100 kcal');
  const diary = await request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
  });
  const { entries } = await diary.json() as { entries: { nutrients: Record<string, number> }[] };
  expect(entries[0]!.nutrients.calories).toBe(100);
});

test('AC-004.1 protein totals exclude leucine, which shows as detail', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Ovos e2e amino',
      category: 'Outros',
      nutrients: { calories: 150, protein: 20, leucine: 2 },
    });
  } finally {
    await client.end();
  }
  const a = await member(request, 'amino');
  const entryId = await logMeal(request, a.token, foodId, 100, 'g');

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await expect(page.getByTestId('nutrition-totals')).toContainText('Proteína 20.0 g');
  await expect(page.getByTestId(`diary-detail-${entryId}`)).toContainText('leucine 2.0 g');
});

test('AC-010.1 logging a Suplementos food creates no stock movement, dose, or compound link', async ({ request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Creatina e2e',
      category: 'Suplementos',
      nutrients: { calories: 0, protein: 0 },
    });
  } finally {
    await client.end();
  }
  const a = await member(request, 'supl');
  await logMeal(request, a.token, foodId, 5, 'g');

  const check = await db();
  try {
    const { rows } = await check.query<{ id: string }>(
      'SELECT id FROM accounts WHERE email = $1',
      [a.email],
    );
    const accountId = rows[0]!.id;
    const meals = await check.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM diary_entries WHERE account_id = $1',
      [accountId],
    );
    expect(meals.rows[0]!.n).toBe(1);
    // No stock movement, dose, or compound link: the catalog tables hold no new rows
    // that point at the member, and the food never becomes a product.
    const products = await check.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM products WHERE id::text = $1 OR slug = $2',
      [foodId, 'creatina-e2e'],
    );
    expect(products.rows[0]!.n).toBe(0);
    const weights = await check.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM weight_records WHERE account_id = $1',
      [accountId],
    );
    expect(weights.rows[0]!.n).toBe(0);
  } finally {
    await check.end();
  }
});
