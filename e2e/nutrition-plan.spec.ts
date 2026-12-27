import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import {
  api, bearer, db, logWeight, member, openNutrition, pickFood, readDay, resetAttempts, seedFoods,
  setProfile, shiftDay, signInMemberUi, withFoodCatalogWrite,
} from './nutrition-support';

// Spec 014, delivery 2, the plan of the week. Real screens, API, and Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const root = `${api}/v1/app/nutrition`;
const profile = {
  biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 180, activity: 'moderate',
} as const;

type Portion = { foodId: string; grams: number };
type PlanBody = {
  days: {
    localDay: string;
    meals: {
      mealSlot: string;
      outcome: string | null;
      items: { id: string; foodName: string; grams: number }[];
    }[];
    target: { calories: number } | null;
  }[];
  adherence: { planned: number; eaten: number };
};

const kcal = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);

async function readPlan(request: APIRequestContext, token: string, day: string): Promise<PlanBody> {
  const res = await request.get(`${root}/plan?day=${day}`, { headers: bearer(token) });
  expect(res.status()).toBe(200);
  return await res.json() as PlanBody;
}

const mealsOf = (plan: PlanBody, day: string) => (
  plan.days.find(({ localDay }) => localDay === day)!.meals
    .map(({ mealSlot, items }) => [mealSlot, items.map(({ foodName, grams }) => [foodName, grams])])
);

async function planMeal(
  request: APIRequestContext,
  token: string,
  localDay: string,
  mealSlot: string,
  items: readonly Portion[],
): Promise<number> {
  const res = await request.put(`${root}/plan/meals`, {
    headers: bearer(token),
    data: { localDay, mealSlot, items: items.map((item) => ({ ...item, ownFoodId: null })) },
  });
  return res.status();
}

async function openPlan(page: Page, email: string, day?: string): Promise<void> {
  await signInMemberUi(page, email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-plano').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Plano da semana' })).toBeVisible();
  if (day !== undefined) {
    await page.goto(`/nutricao/plano?dia=${day}&parte=dia`);
    await expect(page.getByTestId('plan-day')).toHaveAttribute('data-day', day);
  }
}

test('AC-041.1 lunch planned for tomorrow shows its energy against the target', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const names = [`Arroz ${tag}`, `Frango ${tag}`];
  const ids = await seedFoods([
    { namePt: names[0]!, nutrients: { calories: 130 } },
    { namePt: names[1]!, nutrients: { calories: 160 } },
  ]);
  const a = await member(request, 'plan-first');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today, target } = await readDay(request, a.token);
  const tomorrow = shiftDay(today, 1);
  await openPlan(page, a.email, tomorrow);
  await page.getByTestId('plan-edit-lunch').click();
  await pickFood(page, ids[0]!, names[0]!);
  await page.getByLabel(`Quantidade de ${names[0]}`).fill('200');
  await pickFood(page, ids[1]!, names[1]!);
  await page.getByLabel(`Quantidade de ${names[1]}`).fill('150');
  await expect(page.getByTestId('plan-meal-total')).toHaveText(`O dia fica com 500 de ${kcal(target!.calories)} kcal`);
  await page.getByTestId('plan-meal-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('plan-meal-lunch')).toContainText('500 kcal');
  await expect(page.getByTestId('plan-against')).toContainText(`de ${kcal(target!.calories)} kcal`);
  await expect(page.getByTestId('plan-against')).toContainText(`faltam ${kcal(target!.calories - 500)} kcal`);
  await page.getByRole('tab', { name: 'Semana' }).click();
  await expect(page.getByTestId(`plan-cell-${tomorrow}-lunch`)).toContainText(names[0]!);
  expect(mealsOf(await readPlan(request, a.token, tomorrow), tomorrow))
    .toEqual([['lunch', [[names[0], 200], [names[1], 150]]]]);

  // With no food, the meal leaves the plan.
  await page.getByTestId(`plan-cell-${tomorrow}-lunch`).click();
  await page.getByRole('button', { name: `Tirar ${names[0]}` }).click();
  await page.getByRole('button', { name: `Tirar ${names[1]}` }).click();
  await page.getByRole('button', { name: 'Tirar do plano' }).click();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('plan-meal-lunch')).not.toContainText('kcal');
});

test('029/AC-008.1 029/AC-009.1 the plan dialog shows the nutrition of the whole meal', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const names = [`Arroz ${tag}`, `Tomate ${tag}`, `Quinoa ${tag}`];
  const ids = await seedFoods([
    {
      namePt: names[0]!,
      nutrients: {
        calories: 130, protein: 2, carbohydrate: 32, fat: 1, fiber: 2, iron: 1,
      },
    },
    {
      namePt: names[1]!,
      nutrients: {
        calories: 20, protein: 1, carbohydrate: 4, fat: 0, fiber: 1,
      },
    },
    {
      namePt: names[2]!,
      nutrients: {
        calories: 120, protein: 4, carbohydrate: 40, fat: 2, fiber: 0, iron: 2,
      },
    },
  ]);
  const a = await member(request, 'plan-whole-meal');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  // Another suite clears every published index for a while, so this one holds the food catalog.
  await withFoodCatalogWrite(async (client) => {
    await client.query('UPDATE foods SET glycemic_index = 70, glycemic_source = $1 WHERE id = $2', ['e2e', ids[0]]);
    await openPlan(page, a.email);
    await page.getByRole('tab', { name: 'Dia' }).click();
    await page.getByTestId('plan-edit-dinner').click();
    const whole = page.getByTestId('meal-profile');
    await pickFood(page, ids[0]!, names[0]!);
    await pickFood(page, ids[1]!, names[1]!);
    await expect(page.getByTestId(`nutrition-item-${ids[1]}`)).toBeVisible();
    await page.getByLabel(`Quantidade de ${names[0]}`).fill('200');
    await page.getByLabel(`Quantidade de ${names[1]}`).fill('100');
    await expect(page.getByTestId('meal-calories')).toHaveText('280 kcal');
    await expect(page.getByTestId('meal-protein')).toHaveText('5,0 g');
    await expect(page.getByTestId('meal-carbohydrate')).toHaveText('68,0 g');
    await expect(page.getByTestId('meal-fat')).toHaveText('2,0 g');
    // 2 mg of iron are a quarter of the day of this member. The tomato has no value for it.
    await expect(page.getByTestId('meal-nutrient-iron')).toContainText('25%');
    await expect(page.getByTestId('meal-nutrient-iron')).toContainText('1 de 2 alimentos com o dado');
    await expect(page.getByTestId('meal-nutrient-vitaminC')).toContainText('sem dado');
    await expect(whole.getByTestId('meal-glycemic')).toContainText('70');
    await expect(whole.getByTestId('meal-glycemic')).toContainText('cobre 95% do carboidrato');
    await expect(whole.getByTestId('meal-glycemic')).toContainText(names[1]!);

    // With the quinoa, less than 75% of the carbohydrate has an index.
    await pickFood(page, ids[2]!, names[2]!);
    await page.getByLabel(`Quantidade de ${names[2]}`).fill('100');
    await expect(page.getByTestId('meal-calories')).toHaveText('400 kcal');
    await expect(whole.getByTestId('meal-glycemic')).toContainText('Sem número');
    await expect(whole.getByTestId('meal-glycemic')).toContainText(names[2]!);
    await expect(page.getByTestId('meal-nutrient-iron')).toContainText('50%');
  });
});

test('029/AC-016.1 the day puts the planned meal on the plate, and confirming it writes the diary', async ({ page, request }) => {
  test.setTimeout(150_000);
  const names = [`Aveia ${Date.now()}`, `Feijao ${Date.now()}`];
  const [oat, bean] = await seedFoods(names.map((namePt) => ({
    namePt,
    nutrients: {
      calories: 200, protein: 10, carbohydrate: 30, fat: 4,
    },
  })));
  const a = await member(request, 'day-plate');
  const { today } = await readDay(request, a.token);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  // Today may have a dish that fits (029/FR-010); a day that is over and has no food says so.
  await page.getByTestId('day-previous').click();
  await expect(page.getByTestId('meal-table-empty')).toContainText('vazio');
  await page.getByTestId('day-today').click();
  // The last meal of the day is always still to come.
  expect(await planMeal(request, a.token, today, 'supper', [{ foodId: bean!, grams: 100 }])).toBe(200);
  const logged = await request.post(`${root}/diary/meals`, {
    headers: bearer(a.token),
    data: {
      localDay: today,
      mealSlot: 'breakfast',
      eatenAt: null,
      items: [{
        foodId: oat!, ownFoodId: null, quantity: 50, unit: 'g',
      }],
    },
  });
  expect(logged.status()).toBe(201);
  await page.reload();
  const table = page.getByTestId('meal-table');
  await expect(table).toHaveAttribute('data-slot', 'supper');
  await expect(table.getByTestId('meal-table-state')).toHaveText('Planejado, ainda não comido');
  await expect(table).toContainText('200 kcal');
  await expect(table.getByTestId('dish-facts')).toContainText('30 g');
  await table.getByTestId('meal-profile-toggle').click();
  await expect(table.getByTestId('meal-carbohydrate')).toHaveText('30,0 g');
  await page.getByTestId('strip-breakfast').click();
  await expect(page.getByTestId('meal-breakfast')).toContainText(names[0]!);
  await page.getByRole('tab', { name: 'Prato' }).click();
  await page.getByTestId('strip-supper').click();
  await table.getByTestId('meal-table-eat').click();
  await expect(table.getByTestId('meal-table-state')).toHaveText('No diário');
  expect((await readDay(request, a.token)).entries.map(({ foodName }) => foodName).sort())
    .toEqual([...names].sort());

  await page.getByTestId('nutrition-nav-plano').click();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('meal-table')).toHaveAttribute('data-slot', 'supper');
  await expect(page.getByTestId('meal-table-edit')).toHaveCount(0);
});

test('AC-041.2 a planned day is copied to two others, and a week to the next one', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Aveia ${Date.now()}`;
  const [oat] = await seedFoods([{ namePt: name, nutrients: { calories: 380 } }]);
  const a = await member(request, 'plan-copy');
  const { today } = await readDay(request, a.token);
  expect(await planMeal(request, a.token, today, 'breakfast', [{ foodId: oat!, grams: 40 }])).toBe(200);
  expect(await planMeal(request, a.token, today, 'supper', [{ foodId: oat!, grams: 20 }])).toBe(200);
  const [first, second] = [shiftDay(today, 1), shiftDay(today, 2)];
  expect(await planMeal(request, a.token, first, 'lunch', [{ foodId: oat!, grams: 99 }])).toBe(200);
  await openPlan(page, a.email);
  await page.getByTestId('plan-copy').click();
  await page.getByTestId(`plan-copy-to-${first}`).check();
  await page.getByTestId(`plan-copy-to-${second}`).check();
  await expect(page.getByTestId('plan-copy-replaces')).toBeVisible();
  await page.getByTestId('plan-copy-confirm').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const copied = [['breakfast', [[name, 40]]], ['supper', [[name, 20]]]];
  expect(mealsOf(await readPlan(request, a.token, first), first)).toEqual(copied);
  expect(mealsOf(await readPlan(request, a.token, second), second)).toEqual(copied);

  await page.getByTestId('plan-copy-week').click();
  await page.getByTestId('plan-copy-confirm').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const next = shiftDay(today, 7);
  expect(mealsOf(await readPlan(request, a.token, next), next)).toEqual(copied);
});

test('AC-041.3 a past day and a logged meal keep their plan', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Pão ${Date.now()}`;
  const [bread] = await seedFoods([{ namePt: name, nutrients: { calories: 250 } }]);
  const a = await member(request, 'plan-closed');
  const { today } = await readDay(request, a.token);
  const portion = [{ foodId: bread!, grams: 50 }];
  const yesterday = shiftDay(today, -1);
  expect(await planMeal(request, a.token, yesterday, 'lunch', portion)).toBe(400);
  expect(await planMeal(request, a.token, today, 'breakfast', portion)).toBe(200);
  const close = () => request.post(`${root}/plan/outcomes`, {
    headers: bearer(a.token),
    data: {
      localDay: today, mealSlot: 'breakfast', outcome: 'eaten', eatenAt: null,
    },
  });
  // Two taps at the same time log the meal once.
  const answers = await Promise.all([close(), close()]);
  expect(answers.map((answer) => answer.status()).sort()).toEqual([204, 400]);
  expect((await readDay(request, a.token)).entries).toHaveLength(1);
  expect(await planMeal(request, a.token, today, 'breakfast', [])).toBe(400);

  await openPlan(page, a.email);
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('plan-meal-breakfast')).toContainText('comido como planejado');
  await expect(page.getByTestId('plan-edit-breakfast')).toHaveCount(0);
  await expect(page.getByTestId('plan-edit-lunch')).toBeVisible();
  await page.goto(`/nutricao/plano?dia=${yesterday}&parte=dia`);
  await expect(page.getByTestId('plan-day')).toHaveAttribute('data-day', yesterday);
  await expect(page.getByTestId('plan-edit-lunch')).toHaveCount(0);
});

test('AC-042.1 only the chosen foods change, inside their limits, and are shown before saving', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const names = [`Arroz ${tag}`, `Frango ${tag}`, `Azeite ${tag}`];
  const ids = await seedFoods([
    {
      namePt: names[0]!,
      nutrients: {
        calories: 130, protein: 3, carbohydrate: 28, fat: 0.3,
      },
    },
    {
      namePt: names[1]!,
      nutrients: {
        calories: 165, protein: 31, carbohydrate: 0, fat: 3.6,
      },
    },
    {
      namePt: names[2]!,
      nutrients: {
        calories: 884, protein: 0, carbohydrate: 0, fat: 100,
      },
    },
  ]);
  const a = await member(request, 'plan-adjust');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today } = await readDay(request, a.token);
  const grams = [300, 200, 10];
  expect(await planMeal(request, a.token, today, 'lunch', ids.map((foodId, index) => ({
    foodId, grams: grams[index]!,
  })))).toBe(200);
  const stored = async () => (
    (await readPlan(request, a.token, today)).days.find(({ localDay }) => localDay === today)!
      .meals[0]!.items
  );
  const before = await stored();
  await openPlan(page, a.email);
  await page.getByTestId('plan-adjust').click();
  await page.getByTestId(`plan-adjust-${before[0]!.id}`).getByRole('checkbox').check();
  await page.getByTestId(`plan-adjust-${before[1]!.id}`).getByRole('checkbox').check();
  await expect(page.getByTestId(`plan-adjust-${before[0]!.id}`).getByLabel('passa a')).toBeVisible();
  await expect(page.getByTestId(`plan-adjust-${before[1]!.id}`).getByLabel('passa a')).toBeVisible();
  await expect(page.getByTestId(`plan-adjust-${before[2]!.id}`).getByLabel('passa a')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('Cálculo a partir da sua meta');
  expect(await stored()).toEqual(before);
  await page.getByTestId('plan-adjust-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const after = await stored();
  expect(after[2]).toEqual(before[2]);
  expect(after[0]!.grams).toBeGreaterThan(300);
  after.forEach((item, index) => {
    expect(item.grams).toBeGreaterThanOrEqual(grams[index]! / 2);
    expect(item.grams).toBeLessThanOrEqual(grams[index]! * 2);
  });
});

test('AC-043.1 and AC-043.2 a planned meal is eaten, undone, and replaced on the day screen', async ({ page, request }) => {
  test.setTimeout(180_000);
  const tag = Date.now();
  const names = [`Feijão ${tag}`, `Pizza ${tag}`];
  const ids = await seedFoods([
    { namePt: names[0]!, nutrients: { calories: 100 } },
    { namePt: names[1]!, nutrients: { calories: 270 } },
  ]);
  const a = await member(request, 'plan-eat');
  const { today } = await readDay(request, a.token);
  const portion = [{ foodId: ids[0]!, grams: 200 }];
  expect(await planMeal(request, a.token, today, 'lunch', portion)).toBe(200);
  expect(await planMeal(request, a.token, today, 'dinner', portion)).toBe(200);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await expect(page.getByTestId('meal-plan-lunch')).toContainText(`${names[0]} 200 g`);
  await page.getByTestId('meal-eat-lunch').click();
  await expect(page.getByTestId('meal-outcome-lunch')).toHaveText('Comido como planejado');
  expect((await readDay(request, a.token)).entries).toMatchObject([
    { foodName: names[0], grams: 200, mealSlot: 'lunch' },
  ]);
  await page.getByTestId('meal-reopen-lunch').click();
  await expect(page.getByTestId('meal-eat-lunch')).toBeVisible();
  expect((await readDay(request, a.token)).entries).toEqual([]);

  await page.getByTestId('meal-replace-dinner').click();
  await pickFood(page, ids[1]!, names[1]!);
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-outcome-dinner')).toContainText('Trocado');
  expect((await readDay(request, a.token)).entries).toMatchObject([
    { foodName: names[1], grams: 100, mealSlot: 'dinner' },
  ]);
});

test('AC-043.3 Plano and Evolução count three of four past meals, and not the one of today', async ({ page, request }) => {
  test.setTimeout(150_000);
  const [food] = await seedFoods([{ namePt: `Sopa ${Date.now()}`, nutrients: { calories: 60 } }]);
  const a = await member(request, 'plan-adherence');
  const { today } = await readDay(request, a.token);
  const portion = [{ foodId: food!, grams: 100 }];
  const slots = ['breakfast', 'lunch', 'dinner', 'supper'];
  await slots.reduce<Promise<void>>(async (chain, slot) => {
    await chain;
    expect(await planMeal(request, a.token, today, slot, portion)).toBe(200);
  }, Promise.resolve());
  const client = await db();
  try {
    // The plan of today becomes the one of yesterday, as if the night had passed.
    await client.query(
      `UPDATE plan_items SET local_day = $2
       WHERE account_id = (SELECT id FROM accounts WHERE email = $1)`,
      [a.email, shiftDay(today, -1)],
    );
  } finally {
    await client.end();
  }
  expect(await planMeal(request, a.token, today, 'lunch', portion)).toBe(200);
  await slots.slice(0, 3).reduce<Promise<void>>(async (chain, mealSlot) => {
    await chain;
    const res = await request.post(`${root}/plan/outcomes`, {
      headers: bearer(a.token),
      data: {
        localDay: shiftDay(today, -1), mealSlot, outcome: 'eaten', eatenAt: null,
      },
    });
    expect(res.status()).toBe(204);
  }, Promise.resolve());
  await openPlan(page, a.email);
  await expect(page.getByTestId('plan-adherence')).toContainText('3 de 4');
  await page.getByTestId('nutrition-nav-evolucao').click();
  await expect(page.getByTestId('tile-plan')).toContainText('3 de 4');
});

test('AC-044.1 the list sums a food of two days and keeps its tick after a reload', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Arroz ${Date.now()}`;
  const [rice] = await seedFoods([{ namePt: name, category: 'Grãos', nutrients: { calories: 130 } }]);
  const a = await member(request, 'plan-shopping');
  // Monday and Tuesday of the next week, so both days are in one list on any day of the year.
  const { today } = await readDay(request, a.token);
  const monday = (await readPlan(request, a.token, shiftDay(today, 7))).days[0]!.localDay;
  expect(await planMeal(request, a.token, monday, 'lunch', [{ foodId: rice!, grams: 600 }])).toBe(200);
  expect(await planMeal(request, a.token, shiftDay(monday, 1), 'dinner', [{ foodId: rice!, grams: 650 }])).toBe(200);
  await openPlan(page, a.email, monday);
  await page.goto(`/nutricao/plano?dia=${monday}&parte=compras`);
  const line = page.getByTestId(`shopping-${rice}`);
  await expect(line).toHaveCount(1);
  await expect(line).toContainText('1,25 kg');
  await line.getByRole('checkbox').check();
  await expect(page.getByTestId('shopping-count')).toHaveText('1 de 1');
  await expect.poll(async () => {
    const res = await request.get(`${root}/plan?day=${monday}`, { headers: bearer(a.token) });
    return (await res.json() as { shopping: { ticked: boolean }[] }).shopping[0]!.ticked;
  }).toBe(true);
  await page.reload();
  await expect(line.getByRole('checkbox')).toBeChecked();
});

test('AC-048.1 the plan, its outcomes, and the list are private, exported, and deleted', async ({ request }) => {
  test.setTimeout(120_000);
  const [food] = await seedFoods([{ namePt: `Exporta ${Date.now()}`, nutrients: { calories: 100 } }]);
  const a = await member(request, 'plan-export');
  const b = await member(request, 'plan-other');
  const headers = bearer(a.token);
  const { today } = await readDay(request, a.token);
  expect(await planMeal(request, a.token, today, 'lunch', [{ foodId: food!, grams: 10 }])).toBe(200);
  expect((await request.post(`${root}/plan/outcomes`, {
    headers,
    data: {
      localDay: today, mealSlot: 'lunch', outcome: 'eaten', eatenAt: null,
    },
  })).status()).toBe(204);
  expect((await request.put(`${root}/plan/shopping`, {
    headers, data: { localDay: today, key: food, ticked: true },
  })).status()).toBe(204);
  const read = async (token: string) => (
    (await (await request.get(`${root}/export`, { headers: bearer(token) })).json()).plan
  );
  const empty = {
    items: [], outcomes: [], shopping: [], dishes: [],
  };
  expect(await read(a.token)).toMatchObject({
    items: [{ grams: 10 }], outcomes: [{ outcome: 'eaten' }], shopping: [{ foodKey: food }],
  });
  expect(await read(b.token)).toEqual(empty);
  expect((await request.delete(`${root}/data`, { headers })).status()).toBe(204);
  expect(await read(a.token)).toEqual(empty);
});

test('a closed meal says why, and the week bar opens copy and the next week', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Pão ${Date.now()}`;
  const [bread] = await seedFoods([{ namePt: name, nutrients: { calories: 250 } }]);
  const a = await member(request, 'plan-usable');
  const { today } = await readDay(request, a.token);
  const yesterday = shiftDay(today, -1);
  const portion = [{ foodId: bread!, grams: 50 }];
  expect(await planMeal(request, a.token, today, 'breakfast', portion)).toBe(200);
  expect(await planMeal(request, a.token, today, 'lunch', portion)).toBe(200);
  expect((await request.post(`${root}/plan/outcomes`, {
    headers: bearer(a.token),
    data: {
      localDay: today, mealSlot: 'breakfast', outcome: 'eaten', eatenAt: null,
    },
  })).status()).toBe(204);
  const client = await db();
  try {
    await client.query(
      `UPDATE plan_items SET local_day = $2
       WHERE account_id = (SELECT id FROM accounts WHERE email = $1)
         AND meal_slot = 'lunch'`,
      [a.email, yesterday],
    );
  } finally {
    await client.end();
  }

  await openPlan(page, a.email);
  await expect(page.getByTestId('plan-previous')).toHaveText('Semana anterior');
  await expect(page.getByTestId('plan-next')).toHaveText('Próxima semana');
  const range = await page.getByTestId('plan-range').innerText();
  await page.getByTestId('plan-next').click();
  await expect(page.getByTestId('plan-range')).not.toHaveText(range);
  await page.getByTestId('plan-previous').click();
  await expect(page.getByTestId('plan-range')).toHaveText(range);

  await page.getByTestId(`plan-cell-${today}-breakfast`).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('plan-lock')).toHaveText(
    'Refeição já registrada: o plano dela fica como estava.',
  );
  await page.getByTestId(`plan-cell-${today}-lunch`).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto(`/nutricao/plano?dia=${yesterday}&parte=dia`);
  await expect(page.getByTestId('plan-day')).toHaveAttribute('data-day', yesterday);
  await expect(page.getByTestId('plan-lock')).toHaveText(
    'Dia que passou: o plano fica como estava, para comparar com o que você comeu.',
  );
  await page.getByRole('tab', { name: 'Semana' }).click();
  await expect(page.getByTestId(`plan-cell-${yesterday}-lunch`)).toContainText('passou');
  await page.getByTestId(`plan-cell-${yesterday}-lunch`).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByTestId('plan-lock')).toHaveText(
    'Dia que passou: o plano fica como estava, para comparar com o que você comeu.',
  );

  await page.goto('/nutricao/plano');
  await page.getByTestId('plan-copy').click();
  await expect(page.getByRole('dialog')).toContainText('Copiar');
});

test('NFR-002 at 375 px the plan and its dialogs have no side scroll', async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Alimento com nome bem comprido ${Date.now()}`;
  const [food] = await seedFoods([{ namePt: name, nutrients: { calories: 100 } }]);
  const a = await member(request, 'plan-phone');
  const { today } = await readDay(request, a.token);
  expect(await planMeal(request, a.token, today, 'lunch', [{ foodId: food!, grams: 150 }])).toBe(200);
  await page.setViewportSize({ width: 375, height: 812 });
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/plano?parte=dia');
  await expect(page.getByTestId('plan-meal-lunch')).toContainText(name);
  const overflow = () => page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ));
  expect(await overflow()).toBe(0);
  await page.getByTestId('plan-copy').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await overflow()).toBe(0);
  await page.keyboard.press('Escape');
  await page.getByTestId('plan-edit-lunch').click();
  await expect(page.getByTestId('plan-meal-total')).toBeVisible();
  expect(await overflow()).toBe(0);
});
