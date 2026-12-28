import { expect, test } from '@playwright/test';
import {
  accountId, api, bearer, db, logInto, logMeal, logWeight, member, openLogger, openNutrition,
  pickFood, readDay, resetAttempts, seedFoods, setProfile, shiftDay, signInMemberUi,
} from './nutrition-support';
import choose from './choice';

// Spec 014, delivery 1, the day screen. Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const profile = {
  biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 180, activity: 'moderate',
} as const;

const kcal = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);

test('AC-001.2 an entry with no meal moves to Jantar', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{ namePt: 'Sopa e2e', nutrients: { calories: 50 } }]);
  const a = await member(request, 'move');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await expect(page.getByTestId('meal-none').getByTestId(`diary-entry-${entryId}`)).toBeVisible();
  await page.getByTestId(`diary-open-${entryId}`).click();
  await choose(page.getByTestId(`diary-slot-${entryId}`), 'dinner');
  await page.getByTestId(`diary-save-${entryId}`).click();
  await expect(page.getByTestId('meal-dinner').getByTestId(`diary-entry-${entryId}`)).toBeVisible();
  await expect(page.getByTestId('meal-none')).toHaveCount(0);
});

test('AC-003.2 a future day is refused and cannot be opened from the screen', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{ namePt: 'Amanhã e2e', nutrients: { calories: 50 } }]);
  const a = await member(request, 'future');
  const { today } = await readDay(request, a.token);
  const status = await logInto(request, a.token, shiftDay(today, 1), 'lunch', [{ foodId: foodId!, grams: 100 }]);
  expect(status).toBe(400);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await expect(page.getByTestId('day-next')).toBeDisabled();
});

test('AC-004.1 a retired food keeps its name in the diary', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{ namePt: 'Nome guardado e2e', nutrients: { calories: 50 } }]);
  const a = await member(request, 'retired');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');
  const client = await db();
  try {
    await client.query('UPDATE foods SET retired = true WHERE id = $1', [foodId]);
  } finally {
    await client.end();
  }
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await expect(page.getByTestId(`diary-entry-${entryId}`)).toContainText('Nome guardado e2e');
});

test('AC-005.1 and AC-005.2 the plate shows eaten, target, and left, and lists the sources', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [less, more] = await seedFoods([
    { namePt: 'Pouca proteína e2e', nutrients: { calories: 240, protein: 5 } },
    { namePt: 'Muita proteína e2e', nutrients: { calories: 1_000, protein: 60 } },
  ]);
  const a = await member(request, 'balance');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today } = await readDay(request, a.token);
  await logInto(request, a.token, today, 'lunch', [
    { foodId: less!, grams: 100 }, { foodId: more!, grams: 100 },
  ]);
  const target = (await readDay(request, a.token)).target!.calories;

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('1.240');
  await expect(page.getByTestId('nutrition-totals')).toContainText(`de ${kcal(target)} kcal`);
  await expect(page.getByTestId('nutrition-left')).toHaveText(`faltam ${kcal(target - 1_240)} kcal`);
  // 029/FR-004: the plate holds the foods that were eaten, not a chart of macronutrients.
  // The plate opens on the meal that comes next, so the strip leads to the one that was eaten.
  await page.getByTestId('strip-lunch').click();
  const meal = page.getByTestId('meal-lunch');
  await expect(meal.getByTestId(/^diary-entry-/u)).toHaveCount(2);
  await expect(meal).toContainText('Almoço');
  // 008/FR-017: the calculation notice stays beside the target.
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByText('Não é orientação médica')).toBeVisible();

  await page.getByTestId('nutrition-macro-protein').click();
  const sources = page.getByTestId('nutrition-sources').getByRole('listitem');
  await expect(sources).toHaveCount(2);
  await expect(sources.nth(0)).toContainText('Muita proteína e2e');
  await expect(sources.nth(0)).toContainText('60,0 g');
  await expect(sources.nth(1)).toContainText('5,0 g');
});

test('AC-006.1 and AC-006.2 a new goal keeps yesterday, and an older day has no target', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'history');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today, target } = await readDay(request, a.token);
  const yesterday = shiftDay(today, -1);
  const client = await db();
  try {
    // The target of today becomes one recorded yesterday, as if the member had started then.
    await client.query(
      'UPDATE recorded_targets SET effective_day = $2 WHERE account_id = $1',
      [await accountId(client, a.email), yesterday],
    );
  } finally {
    await client.end();
  }
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  const saved = page.waitForResponse((response) => response.url().includes('/nutrition/settings') && response.request().method() === 'PUT');
  await page.getByTestId('settings-goal-lose-fat').click();
  await page.getByTestId('target-save').click();
  expect((await saved).ok()).toBe(true);
  const changed = (await readDay(request, a.token)).target!.calories;
  expect(changed).not.toBe(target!.calories);

  await page.getByTestId('nutrition-nav-hoje').click();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-totals')).toContainText(`de ${kcal(changed)} kcal`);
  await page.getByTestId('day-previous').click();
  await expect(page.getByTestId('nutrition-totals')).toContainText(`de ${kcal(target!.calories)} kcal`);
  await page.getByTestId('day-previous').click();
  await expect(page.getByTestId('nutrition-no-target')).toContainText('Não há meta registrada para este dia');
  await expect(page.getByTestId('nutrition-left')).toHaveCount(0);
});

test('AC-007.1 a newer weight of Progresso feeds the target and is named', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'weights');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today, target } = await readDay(request, a.token);
  const client = await db();
  try {
    await client.query(
      'UPDATE weight_records SET local_day = $2 WHERE account_id = $1',
      [await accountId(client, a.email), shiftDay(today, -3)],
    );
  } finally {
    await client.end();
  }
  const list = await request.get(`${api}/v1/app/progress`, { headers: bearer(a.token) });
  const { memberId } = await list.json() as { memberId: string };
  const progress = await request.put(`${api}/v1/app/progress/${shiftDay(today, -1)}`, {
    headers: bearer(a.token), data: { memberId, weightKg: 78, note: null },
  });
  expect(progress.ok()).toBe(true);
  expect((await readDay(request, a.token)).target!.calories).toBeLessThan(target!.calories);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-weight')).toContainText('78,0 kg');
  await expect(page.getByTestId('nutrition-weight')).toContainText('ontem, em Progresso');
});

test('AC-008.1 and AC-008.2 each nutrient has its unit and collagen stays out', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{
    namePt: 'Ovo e2e unidades',
    nutrients: {
      calories: 143, protein: 13, sodium: 70, vitaminA: 835, collagen: 3,
    },
  }]);
  const a = await member(request, 'units');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId(`diary-open-${entryId}`).click();
  const detail = page.getByTestId(`diary-detail-${entryId}`);
  await expect(detail).toContainText('Sódio 70,0 mg');
  await expect(detail).toContainText('Vitamina A 835,0 µg');
  await expect(detail).not.toContainText('Colágeno');
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-micros')).toContainText('70,0 mg');
});

test('AC-009.1 and AC-009.2 a meal repeats with its grams and names what left the catalog', async ({ page, request }) => {
  test.setTimeout(150_000);
  const [bread, egg] = await seedFoods([
    { namePt: 'Pão e2e repetir', nutrients: { calories: 250 } },
    { namePt: 'Ovo e2e repetir', nutrients: { calories: 143 } },
  ]);
  const a = await member(request, 'repeat');
  const { today } = await readDay(request, a.token);
  const items = [{ foodId: bread!, grams: 50 }, { foodId: egg!, grams: 100 }];
  expect(await logInto(request, a.token, shiftDay(today, -1), 'breakfast', items)).toBe(201);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId('meal-repeat-breakfast').click();
  const meal = page.getByTestId('meal-breakfast');
  await expect(meal).toContainText('Pão e2e repetir');
  await expect(meal).toContainText('50 g');
  await expect(meal).toContainText('Ovo e2e repetir');
  await expect(meal).toContainText('100 g');

  const client = await db();
  try {
    await client.query('UPDATE foods SET retired = true WHERE id = $1', [egg]);
  } finally {
    await client.end();
  }
  await page.getByTestId('day-copy').click();
  await choose(page.getByTestId('copy-slot'), 'breakfast');
  await page.getByTestId('copy-confirm').click();
  await expect(page.getByRole('status').filter({ hasText: 'Fora do catálogo: Ovo e2e repetir' })).toBeVisible();
  const { entries } = await readDay(request, a.token);
  expect(entries.filter((entry) => entry.foodName === 'Pão e2e repetir')).toHaveLength(2);
  expect(entries.filter((entry) => entry.foodName === 'Ovo e2e repetir')).toHaveLength(1);
});

test('029/AC-005.5 a copied day is undone, and what was logged before it stays', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [bread] = await seedFoods([{ namePt: 'Pão e2e copiar', nutrients: { calories: 250 } }]);
  const a = await member(request, 'copy-undo');
  const { today } = await readDay(request, a.token);
  const log = async (day: string, grams: number) => {
    expect(await logInto(request, a.token, day, 'breakfast', [{ foodId: bread!, grams }])).toBe(201);
  };
  await log(shiftDay(today, -1), 50);
  await log(today, 70);
  const logged = async () => (await readDay(request, a.token)).entries.map(({ grams }) => grams)
    .sort((one, other) => one - other);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('day-copy').click();
  await choose(page.getByTestId('copy-slot'), 'breakfast');
  await page.getByTestId('copy-confirm').click();
  const undo = page.getByRole('button', { name: 'Desfazer' });
  await expect(undo).toBeVisible();
  expect(await logged()).toEqual([50, 70]);
  await undo.click();
  await expect(page.getByText('Desfeito', { exact: true })).toBeVisible();
  expect(await logged()).toEqual([70]);
});

test('AC-013.1 and AC-013.2 water adds up, undoes the last, and suggests no goal', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'water');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Dia' }).click();
  const total = page.getByTestId('water-total');
  await page.getByTestId('water-add-200').click();
  await expect(total).toHaveText('200 ml');
  await page.getByTestId('water-undo').click();
  await expect(total).toHaveText('0 ml');
  await page.getByTestId('water-goal-open').click();
  await expect(page.getByTestId('water-goal')).toHaveValue('');
  await page.getByTestId('water-goal').fill('2000');
  await page.getByTestId('water-goal-save').click();
  await page.getByTestId('water-add-300').click();
  await expect(total).toHaveText('300 ml de 2.000 ml');
  await page.getByTestId('water-add-300').click();
  await expect(total).toHaveText('600 ml de 2.000 ml');
  await page.getByTestId('water-undo').click();
  await expect(total).toHaveText('300 ml de 2.000 ml');
});

test('AC-014.1 and AC-014.2 a deletion is undone in time and final after it', async ({ page, request }) => {
  test.setTimeout(150_000);
  const [foodId] = await seedFoods([{ namePt: 'Desfazer e2e', nutrients: { calories: 90 } }]);
  const a = await member(request, 'undo');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');
  const row = page.getByTestId(`diary-entry-${entryId}`);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId(`diary-delete-${entryId}`).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('0');
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(row).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await expect(row).toBeVisible();

  const deleted = page.waitForResponse((response) => response.request().method() === 'DELETE');
  await page.getByTestId(`diary-delete-${entryId}`).click();
  expect((await deleted).ok()).toBe(true);
  await page.reload();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-totals')).toBeVisible();
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await expect(row).toHaveCount(0);
});

test('FR-014 leaving the page during the six seconds keeps the deletion', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{ namePt: 'Sair e2e', nutrients: { calories: 90 } }]);
  const a = await member(request, 'leave');
  const entryId = await logMeal(request, a.token, foodId!, 100, 'g');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId(`diary-delete-${entryId}`).click();
  await page.getByTestId('nutrition-nav-alimentos').click();
  await expect.poll(async () => (await readDay(request, a.token)).entries.length).toBe(0);
});

test('AC-015.1 every kind of row is exported and deleted, and no other account reads it', async ({ request }) => {
  test.setTimeout(150_000);
  const [foodId] = await seedFoods([{ namePt: 'Exportar e2e', nutrients: { calories: 90 } }]);
  const a = await member(request, 'all-rows');
  const b = await member(request, 'all-rows-b');
  const headers = bearer(a.token);
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today } = await readDay(request, a.token);
  await logInto(request, a.token, today, 'lunch', [{ foodId: foodId!, grams: 100 }]);
  const path = `${api}/v1/app/nutrition`;
  const writes = [
    request.post(`${path}/own-foods`, {
      headers,
      data: {
        name: 'Privado e2e',
        brand: null,
        portionGrams: 30,
        values: {
          calories: 120,
          protein: 24,
          carbohydrate: 3,
          fat: 1,
          fiber: null,
          sodium: null,
          calcium: null,
        },
      },
    }),
    request.put(`${path}/favorites`, { headers, data: { foodId, ownFoodId: null, favorite: true } }),
    request.post(`${path}/saved-meals`, {
      headers, data: { name: 'Salva e2e', items: [{ foodId, ownFoodId: null, grams: 100 }] },
    }),
    request.post(`${path}/water`, { headers, data: { localDay: today, millilitres: 300 } }),
    request.put(`${path}/goals`, { headers, data: { waterMl: 2_000, weightKg: 77.7 } }),
    request.post(`${path}/marks`, { headers, data: { localDay: today, text: 'Marco e2e' } }),
  ];
  (await Promise.all(writes)).forEach((response) => (
    expect(response.ok(), response.url()).toBe(true)
  ));

  const exported = await (await request.get(`${path}/export`, { headers })).text();
  ['Exportar e2e', 'Privado e2e', 'Salva e2e', '"millilitres":300', '2000', '77.7', 'Marco e2e'].forEach((text) => (
    expect(exported).toContain(text)
  ));
  const other = await (await request.get(`${path}/export`, { headers: bearer(b.token) })).text();
  expect(other).not.toContain('Privado e2e');

  expect((await request.delete(`${path}/data`, { headers })).ok()).toBe(true);
  const client = await db();
  try {
    const id = await accountId(client, a.email);
    const tables = [
      'diary_entries', 'own_foods', 'favorite_foods', 'saved_meals', 'water_entries',
      'recorded_targets', 'nutrition_goals', 'timeline_marks',
    ];
    const counts = tables.map((table) => (
      `SELECT count(*)::int AS n FROM ${table} WHERE account_id = $1`
    ));
    const { rows } = await client.query<{ n: number }>(
      counts.join(' UNION ALL '),
      [id],
    );
    expect(rows.map(({ n }) => n)).toEqual(tables.map(() => 0));
  } finally {
    await client.end();
  }
});

test('029/AC-005.1 a logged plate undone in time leaves the diary', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const names = [`Prato um ${tag}`, `Prato dois ${tag}`];
  const ids = await seedFoods(names.map((namePt) => ({ namePt, nutrients: { calories: 100 } })));
  const a = await member(request, 'undo-plate');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await pickFood(page, ids[0]!, names[0]!);
  await pickFood(page, ids[1]!, names[1]!);
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [logged] = await Promise.all([
    readDay(request, a.token),
    expect(page.getByText('2 alimentos em Almoço')).toBeVisible(),
  ]);
  expect(logged.entries).toHaveLength(2);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('0');
  expect((await readDay(request, a.token)).entries).toEqual([]);
  await page.reload();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('0');
});

test('029/AC-005.2 a refused write says so and shows what the server has', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Plano recusado ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 100 } }]);
  const a = await member(request, 'refused');
  const { today } = await readDay(request, a.token);
  const headers = bearer(a.token);
  // XNU-365: Today and Nutrition share this query. Cache an empty day first.
  // Only the new read on entering Nutrition can then display the planned lunch.
  await signInMemberUi(page, a.email);
  await expect(page.getByTestId('today-nutrition')).toBeVisible();
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers,
    data: { localDay: today, mealSlot: 'lunch', items: [{ foodId, ownFoodId: null, grams: 150 }] },
  })).status()).toBe(200);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await expect(page.getByTestId('meal-eat-lunch')).toBeVisible();
  await expect(page.getByTestId('meal-eat-lunch')).toBeEnabled();
  // Another device takes the meal out of the plan while this screen still shows it.
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers, data: { localDay: today, mealSlot: 'lunch', items: [] },
  })).status()).toBe(200);
  await page.getByTestId('meal-eat-lunch').click();
  await expect(page.getByTestId('nutrition-failure')).toHaveText('Não há plano para esta refeição.');
  await expect(page.getByTestId('meal-plan-lunch')).toHaveCount(0);
  expect((await readDay(request, a.token)).entries).toEqual([]);
});
