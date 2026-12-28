import { expect, test } from '@playwright/test';
import {
  api, bearer, db, logMeal, member, openLogger, openNutrition, pickFood,
  resetAttempts, seedFood, signInMemberUi,
} from './nutrition-support';
import choose from './choice';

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
  await openLogger(page, 'lunch');
  await pickFood(page, foodId, name);
  await choose(page.getByTestId('nutrition-unit'), 'oz');
  await page.getByTestId('nutrition-quantity').fill('2');
  await page.getByTestId('nutrition-log').click();

  await expect(page.getByTestId('meal-lunch')).toContainText(name);
  const diary = await page.request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
  });
  const { entries } = await diary.json() as { entries: { id: string; grams: number }[] };
  expect(entries).toHaveLength(1);
  expect(entries[0]!.grams).toBeCloseTo(56.699, 3);
  await expect(page.getByTestId(`diary-entry-${entries[0]!.id}`)).toContainText('57 kcal');
  await page.getByTestId(`diary-open-${entries[0]!.id}`).click();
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
  await openLogger(page, 'lunch');
  await pickFood(page, foodId, name);
  await choose(page.getByTestId('nutrition-unit'), 'scoop');
  await page.getByTestId('nutrition-quantity').fill('1');
  await page.getByTestId('nutrition-log').click();

  await expect(page.getByTestId('meal-lunch')).toContainText(name);
  const diary = await page.request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
  });
  const { entries } = await diary.json() as { entries: { id: string; grams: number }[] };
  expect(entries).toHaveLength(1);
  expect(entries[0]!.grams).toBe(30);
});

test('AC-002.2 a default serving refuses 1 scoop and stores 50 g', async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Whey padrão e2e ${Date.now()}`;
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: name,
      category: 'Suplementos',
      servingUnit: 'scoop',
      servingSizeGrams: 30,
      servingMarkedDefault: true,
      nutrients: { calories: 120, protein: 24 },
    });
  } finally {
    await client.end();
  }

  const a = await member(page.request, 'scoopdef');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await pickFood(page, foodId, name);
  await page.getByTestId('nutrition-unit').click();
  const units = page.getByRole('listbox').getByRole('option');
  await expect(units.filter({ hasText: /scoop|medida/iu })).toHaveCount(0);
  await expect(units.filter({ hasText: /^g$/u })).toHaveCount(1);
  await page.keyboard.press('Escape');

  const refused = await page.request.post(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
    data: { foodId, quantity: 1, unit: 'scoop' },
  });
  expect(refused.status()).toBe(400);
  const refusal = await refused.json() as { details?: string[]; message?: string };
  expect(JSON.stringify(refusal)).toMatch(/serving-default/u);

  await page.getByTestId('nutrition-quantity').fill('50');
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-lunch')).toContainText(name);

  const diary = await page.request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
  });
  const { entries } = await diary.json() as { entries: { id: string; grams: number }[] };
  expect(entries).toHaveLength(1);
  expect(entries[0]!.grams).toBe(50);

  const stored = await db();
  try {
    const row = await stored.query<{ grams: string }>(
      'SELECT grams::text FROM diary_entries WHERE id = $1',
      [entries[0]!.id],
    );
    expect(Number(row.rows[0]!.grams)).toBe(50);
  } finally {
    await stored.end();
  }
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
  await page.getByRole('tab', { name: 'Refeições' }).click();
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
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-totals')).toContainText('Proteína 20,0 g');
  // 011/FR-001: secondary nutrients live behind the entry's disclosure.
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId(`diary-open-${entryId}`).click();
  await expect(page.getByTestId(`diary-detail-${entryId}`)).toContainText('Leucina 2,0 g');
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

// 009/FR-008, XNU-122: the diary food search distinguishes loading, no-result, and failure.
test('009/FR-008 the diary food search communicates loading, no-result, and failure states', async ({ page }) => {
  test.setTimeout(120_000);
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
  const a = await member(page.request, 'states');
  await signInMemberUi(page, a.email);
  await openNutrition(page);

  await openLogger(page, 'lunch');

  // No-result: a real query the catalog cannot match names the state and the next action.
  const nonsense = `zzzz sem resultado ${Date.now()}`;
  await page.getByTestId('nutrition-food-search').fill(nonsense);
  await expect(page.getByTestId('nutrition-food-search-empty')).toContainText(
    `Nenhum alimento encontrado para “${nonsense}”`,
  );
  await expect(page.getByTestId('nutrition-food-search-empty').getByRole('button', { name: 'Criar meu alimento' })).toBeVisible();
  await expect(page.getByTestId('nutrition-results').getByRole('listitem')).toHaveCount(0);
  await expect(page.getByTestId('nutrition-log')).toHaveCount(0);

  // Loading: the real network is only slowed, and the status shows while the answer travels.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 1_500,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  try {
    await page.getByTestId('nutrition-food-search').fill('arroz');
    await expect(page.getByTestId('nutrition-food-search-loading')).toBeVisible();
  } finally {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
  }
  await expect(page.getByTestId('nutrition-food-search-loading')).toBeHidden();

  // Failure: fail the request at the network level while the browser stays online —
  // no canned answer is substituted, and the recovery below is answered by the real
  // API. A fresh term is required: the earlier no-result answer is cached under
  // `nonsense` and would not refetch. (context.setOffline is not used on purpose:
  // with the browser offline the query client pauses retries and the search would
  // never settle as a failure.)
  const offlineQuery = `${nonsense} falha`;
  let failFoodSearch = true;
  await page.route('**/v1/app/nutrition/foods?**', async (route) => {
    if (failFoodSearch) await route.abort('connectionrefused');
    else await route.continue();
  });
  try {
    await page.getByTestId('nutrition-food-search').fill(offlineQuery);
    await expect(page.getByTestId('nutrition-food-search-error')).toContainText(
      'Não foi possível buscar alimentos',
    );
    await expect(page.getByTestId('nutrition-food-search-error')).toBeVisible();
  } finally {
    failFoodSearch = false;
  }
  await page.getByTestId('nutrition-food-search-error').getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByTestId('nutrition-food-search-error')).toBeHidden();
  await expect(page.getByTestId('nutrition-food-search-empty')).toContainText(
    `Nenhum alimento encontrado para “${offlineQuery}”`,
  );
  await page.unrouteAll();
});
