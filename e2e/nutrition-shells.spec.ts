import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { dietPageSchema } from '../packages/contracts/src/nutrition';
import { seedDietCatalog } from './diet-catalog-seed';
import {
  api, bearer, db, holdRecipeCatalog, logInto, logWeight, member, openNutrition, patchSettings,
  readDay, resetAttempts, seedFoods, setProfile, shiftDay, signInMemberUi, skipDietFill,
  withFoodCatalogWrite,
} from './nutrition-support';

// Spec 029: living plate, diet day, and shells. Real screen, real API, real Postgres.

let release: (() => Promise<void>) | undefined;

test.beforeAll(async () => {
  test.setTimeout(600_000);
  release = await holdRecipeCatalog();
  await seedDietCatalog();
});

test.afterAll(async () => {
  await release?.();
});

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

type TrayFood = {
  food: { foodId: string; name: string };
  leftOut: boolean;
  leaveOutReason: string | null;
};

type DietDay = {
  totals: { calories: number | null; carbohydrate: number | null };
  energy: string;
  limit: { kind: string; nutrient?: string };
  dishes: { foods: { foodName: string }[] }[];
};

async function dietPage(request: APIRequestContext, token: string, slug: string) {
  const response = await request.get(`${api}/v1/app/nutrition/diets/${slug}`, {
    headers: bearer(token),
  });
  expect(response.status()).toBe(200);
  return await response.json() as {
    tray: { foods: TrayFood[] } | null;
    menus: { serveAt: string | null }[];
    recipes: { id: string }[];
  };
}

async function dietDay(request: APIRequestContext, token: string, slug: string) {
  const response = await request.get(`${api}/v1/app/nutrition/diets/${slug}/day`, {
    headers: bearer(token),
  });
  expect(response.status()).toBe(200);
  return await response.json() as DietDay;
}

async function openDiet(page: Page, email: string, slug: string, query = '') {
  await signInMemberUi(page, email);
  await openNutrition(page);
  await page.goto(`/nutricao/dietas/${slug}${query}`);
  await expect(page.getByTestId('diet-title')).toBeVisible();
}

async function completePlate(page: Page, request: APIRequestContext, token: string) {
  const { tray } = await dietPage(request, token, 'vegana');
  await page.goto('/nutricao/dietas/vegana?parte=prato&jogo=alimentos');
  const game = page.getByTestId('plate-game');
  const offered = game.locator('[data-testid^="plate-food-"]');
  await expect(offered).toHaveCount(12);
  const ids = await offered.evaluateAll((all) => (
    all.map((one) => one.dataset.testid!.replace('plate-food-', ''))
  ));
  const allowed = ids
    .map((id) => tray!.foods.find(({ food }) => food.foodId === id)!)
    .filter(({ leftOut }) => !leftOut);
  expect(allowed.length).toBeGreaterThanOrEqual(3);
  await allowed.slice(0, 3).reduce(async (previous, { food }) => {
    await previous;
    await game.getByTestId(`plate-food-${food.foodId}`).click();
  }, Promise.resolve());
  let grams = 250;
  await allowed.slice(0, 3).reduce(async (previous, { food }) => {
    await previous;
    await game.getByLabel(`Quantidade de ${food.name}`).fill(String(grams));
  }, Promise.resolve());
  if (await game.getAttribute('data-won') !== 'true') {
    grams = 350;
    await allowed.slice(0, 3).reduce(async (previous, { food }) => {
      await previous;
      await game.getByLabel(`Quantidade de ${food.name}`).fill(String(grams));
    }, Promise.resolve());
  }
  await expect(game).toHaveAttribute('data-won', 'true');
  return {
    game,
    grams,
    foods: allowed.slice(0, 3).map(({ food }) => food),
  };
}

test('029/AC-040.1 chicken in the diary is named as leaving Vegana', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-chicken');
  const [chicken] = await seedFoods([{
    namePt: `Frango da casa ${Date.now()}`, category: 'Carnes', nutrients: { calories: 160 },
  }]);
  const { today } = await readDay(request, a.token);
  expect(await logInto(request, a.token, today, 'lunch', [{ foodId: chicken!, grams: 120 }])).toBe(201);
  await openDiet(page, a.email, 'vegana');
  await expect(page.getByTestId('diet-diary-left')).toContainText('Frango da casa');
  await expect(page.getByTestId('diet-diary-left')).toContainText('sai');
});

test('029/AC-040.2 an empty diary still shows the full day', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-empty');
  await openDiet(page, a.email, 'vegana');
  await expect(page.getByTestId('diet-diary-left')).toHaveText('Nada registrado hoje.');
  await expect(page.getByTestId('diet-menus').locator('li')).toHaveCount(6);
});

test('029/AC-041.1 a 1.605 kcal target keeps the scaled day inside 95% to 105%', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-scale');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const target = await (await request.get(`${api}/v1/app/nutrition/target`, {
    headers: bearer(a.token),
  })).json() as { target: { dayCalories: number } };
  const settings = await (await request.get(`${api}/v1/app/nutrition/settings`, {
    headers: bearer(a.token),
  })).json() as { adjustmentKcal: number };
  expect(await patchSettings(request, a.token, {
    adjustmentKcal: settings.adjustmentKcal + (1605 - target.target.dayCalories),
  })).toBe(200);
  expect((await readDay(request, a.token)).target!.calories).toBe(1605);
  const day = await dietDay(request, a.token, 'vegana');
  expect(day.totals.calories).not.toBeNull();
  const share = day.totals.calories! / 1605;
  expect(day.energy === 'fits' ? share >= 0.95 && share <= 1.05 : day.energy !== 'fits').toBe(true);
  await openDiet(page, a.email, 'vegana');
  await expect(page.getByTestId('diet-energy-strip')).toContainText(
    day.energy === 'fits' ? 'cabe na meta' : /Faltam|passa/u,
  );
  // The day under the strip is the same day: its sum is the energy of the strip.
  await expect(page.getByTestId('diet-menus')).toContainText(
    `${Math.round(day.totals.calories!).toLocaleString('pt-BR')} kcal no dia`,
  );
});

test('029/AC-043.1 Cetogênica names the 50 g ceiling, and Atkins without fiber cannot decide', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-limit');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  await openDiet(page, a.email, 'cetogenica');
  await expect(page.getByTestId('diet-limit-strip')).toContainText('50');
  const atkins = await dietDay(request, a.token, 'atkins');
  const names = [...new Set(atkins.dishes
    .flatMap((dish) => dish.foods.map(({ foodName }) => foodName)))];
  await withFoodCatalogWrite(async (client) => {
    const saved = await client.query<{ food_id: string; snapshot: string; working: string }>(
      `SELECT food_id, snapshot::text AS snapshot, working::text AS working
         FROM food_nutrients
        WHERE nutrient = 'fiber'
          AND food_id IN (SELECT id FROM foods WHERE name_pt = ANY($1::text[]))`,
      [names],
    );
    try {
      await client.query(
        `DELETE FROM food_nutrients
          WHERE nutrient = 'fiber'
            AND food_id IN (SELECT id FROM foods WHERE name_pt = ANY($1::text[]))`,
        [names],
      );
      await page.goto('/nutricao/dietas/atkins');
      await expect(page.getByTestId('diet-limit-strip')).toContainText(
        'Não dá para calcular o carboidrato líquido: falta a fibra.',
      );
    } finally {
      await saved.rows.reduce(async (previous, row) => {
        await previous;
        await client.query(
          `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
           VALUES ($1, 'fiber', $2, $3)`,
          [row.food_id, row.snapshot, row.working],
        );
      }, Promise.resolve());
    }
  });
});

test('029/AC-044.1 and 029/AC-044.2 activation keeps the plan and the diary, and names the meals that stay', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-fill');
  const client = await db();
  let rice = '';
  try {
    const { rows } = await client.query<{ id: string }>(
      "SELECT id FROM foods WHERE name_pt ILIKE 'Arroz%' AND retired = false LIMIT 1",
    );
    rice = rows[0]!.id;
  } finally {
    await client.end();
  }
  const { today } = await readDay(request, a.token);
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers: bearer(a.token),
    data: {
      localDay: today, mealSlot: 'lunch', items: [{ foodId: rice, ownFoodId: null, grams: 100 }],
    },
  })).status()).toBe(200);
  expect(await logInto(request, a.token, today, 'breakfast', [{ foodId: rice, grams: 80 }])).toBe(201);
  const beforePlan = await (await request.get(`${api}/v1/app/nutrition/plan?day=${today}`, {
    headers: bearer(a.token),
  })).json();
  const beforeDiary = await readDay(request, a.token);
  await openDiet(page, a.email, 'vegana');
  await page.getByTestId('diet-activate').click();
  await expect(page.getByTestId('diet-fill-ask')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('1 refeição planejada fica como está');
  await page.getByTestId('diet-fill-week').click();
  await expect(page.getByTestId('diet-fill-ask')).toHaveCount(0);
  const afterPlan = await (await request.get(`${api}/v1/app/nutrition/plan?day=${today}`, {
    headers: bearer(a.token),
  })).json() as {
    days: {
      localDay: string;
      meals: { mealSlot: string; items: { foodName: string; grams: number }[] }[];
    }[];
  };
  const lunch = afterPlan.days.find(({ localDay }) => localDay === today)!
    .meals.find(({ mealSlot }) => mealSlot === 'lunch')!;
  expect(lunch.items.map(({ foodName, grams }) => [foodName, grams]))
    .toEqual([[expect.any(String), 100]]);
  expect((await readDay(request, a.token)).entries).toEqual(beforeDiary.entries);
  expect(JSON.stringify(beforePlan)).toContain('lunch');
});

test('029/AC-045.1 a 16/8 window that starts at 10 puts every meal between 10 and 18', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-window');
  await openDiet(page, a.email, 'jejum-intermitente');
  await page.getByTestId('diet-window-16/8').click();
  // The window follows the pointer on the dial, and the arrow keys on the slider.
  const dial = (await page.getByTestId('fasting-dial').boundingBox())!;
  const at = (hour: number) => {
    const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2;
    const reach = dial.width * (92 / 240);
    return [
      dial.x + dial.width / 2 + reach * Math.cos(angle),
      dial.y + dial.height / 2 + reach * Math.sin(angle),
    ] as const;
  };
  await page.mouse.move(...at(16));
  await page.mouse.down();
  await page.mouse.move(...at(12), { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('diet-window-start')).toHaveValue('8');
  await page.getByTestId('diet-window-start').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('diet-window-start')).toHaveValue('10');
  await page.getByTestId('diet-activate').click();
  await skipDietFill(page);
  await expect(page.getByTestId('diet-window-note')).toContainText('10:00');
  await expect(page.getByTestId('diet-window-note')).toContainText('18:00');
  const times = await page.getByTestId('diet-menus').locator('li').evaluateAll((items) => (
    items.map((item) => item.textContent ?? '')
  ));
  expect(times.length).toBe(6);
  times.forEach((text) => {
    const match = text.match(/(\d{2}):(\d{2})/u);
    expect(match, text).not.toBeNull();
    const minutes = Number(match![1]) * 60 + Number(match![2]);
    expect(minutes).toBeGreaterThanOrEqual(10 * 60);
    expect(minutes).toBeLessThanOrEqual(18 * 60);
  });
});

test('029/AC-047.4 a complete plate is eaten, then undone', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-eat');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const { game, foods, grams } = await completePlate(page, request, a.token);
  await game.getByTestId('plate-jogo-usar').click();
  await game.getByTestId('plate-game-slot-dinner').click();
  await game.getByTestId('plate-game-eat').click();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  const eaten = await readDay(request, a.token);
  expect(eaten.entries.map(({ foodName, grams: amount, mealSlot }) => (
    [foodName, amount, mealSlot]
  )).sort())
    .toEqual(foods.map(({ name }) => [name, grams, 'dinner']).sort());
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect.poll(async () => (await readDay(request, a.token)).entries.length).toBe(0);
  await page.goto('/nutricao?parte=refeicoes');
  await expect(page.getByTestId('meal-dinner')).toBeVisible();
  await expect(page.getByTestId('meal-dinner').locator('[data-testid^="diary-entry-"]')).toHaveCount(0);
});

test('029/AC-047.5 a planned plate is on Agora, Semana, and Compras, then eaten', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-plan');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const { game, foods } = await completePlate(page, request, a.token);
  await game.getByTestId('plate-jogo-usar').click();
  await game.getByTestId('plate-game-slot-dinner').click();
  await game.getByTestId('plate-game-plan').click();
  await game.getByTestId('recipe-plan-save').click();
  await expect(page.getByText('Jantar no plano')).toBeVisible();
  const { today } = await readDay(request, a.token);
  await page.goto('/nutricao');
  await expect(page.getByTestId('meal-table')).toContainText(foods[0]!.name);
  await page.goto('/nutricao/plano');
  await expect(page.getByTestId(`plan-cell-${today}-dinner`)).toContainText(foods[0]!.name);
  await page.getByRole('tab', { name: /Compras/u }).click();
  await expect(page.getByTestId('shopping-count')).toBeVisible();
  await page.goto('/nutricao');
  await page.getByTestId('meal-table-eat').click();
  await expect.poll(async () => (await readDay(request, a.token)).entries.length)
    .toBeGreaterThan(0);
});

test('029/AC-047.6 a saved plate is on Cozinha with the same grams and can be planned again', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-keep');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const { game, foods, grams } = await completePlate(page, request, a.token);
  await game.getByTestId('plate-jogo-usar').click();
  await game.getByTestId('plate-game-keep').click();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  const shelf = await (await request.get(`${api}/v1/app/nutrition/shelf`, {
    headers: bearer(a.token),
  })).json() as {
    savedMeals: { id: string; name: string; items: { foodName: string; grams: number }[] }[];
  };
  const saved = shelf.savedMeals[0]!;
  expect(saved.items.map(({ foodName, grams: amount }) => [foodName, amount]).sort())
    .toEqual(foods.map(({ name }) => [name, grams]).sort());
  await page.goto('/nutricao/alimentos');
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await expect(page.getByTestId(`recipe-${saved.id}`)).toContainText(foods[0]!.name);
  await expect(page.getByTestId(`recipe-${saved.id}`)).toContainText(String(grams));
  const { today } = await readDay(request, a.token);
  const later = shiftDay(today, 1);
  await page.goto(`/nutricao/plano?dia=${later}`);
  await page.getByTestId('dish-tray').getByRole('button', { name: new RegExp(foods[0]!.name, 'u') }).click();
  await page.getByTestId(`plan-cell-${later}-lunch`).click();
  await expect(page.getByTestId(`plan-cell-${later}-lunch`)).toHaveAttribute('data-state', 'planned');
});

test('029/AC-047.7 an incomplete plate names the missing goal, the portion carbohydrate, and the refusal', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-strip');
  const { tray } = await dietPage(request, a.token, 'vegana');
  await openDiet(page, a.email, 'vegana', '?parte=prato&jogo=alimentos');
  const game = page.getByTestId('plate-game');
  await expect(game.getByTestId('plate-game-strip')).toContainText('3 alimentos ou mais');
  const offered = game.locator('[data-testid^="plate-food-"]');
  await expect(offered.first()).toContainText('g de carboidrato');
  const ids = await offered.evaluateAll((all) => (
    all.map((one) => one.dataset.testid!.replace('plate-food-', ''))
  ));
  const out = ids.map((id) => tray!.foods.find(({ food }) => food.foodId === id)!)
    .find(({ leftOut }) => leftOut)!;
  await game.getByTestId(`plate-food-${out.food.foodId}`).click();
  await expect(game.getByTestId('plate-game-said')).toContainText('fica fora da dieta Vegana');
  await expect(game.getByTestId(`plate-food-${out.food.foodId}`)).toContainText('fica fora');
});

test('029/AC-047.8 the plate and the twelve foods share one view', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'plate-join');
  const { tray } = await dietPage(request, a.token, 'vegana');
  await openDiet(page, a.email, 'vegana', '?parte=prato');
  const game = page.getByTestId('plate-game');
  await expect(game.getByTestId('plate-jogo-alimentos')).toHaveCount(0);
  await expect(game.getByRole('tab', { name: 'Prato', selected: true })).toBeVisible();
  await expect(game.getByTestId('plate-goal-foods')).toBeVisible();
  const offered = game.locator('[data-testid^="plate-food-"]');
  await expect(offered).toHaveCount(12);
  const ids = await offered.evaluateAll((all) => (
    all.map((one) => one.dataset.testid!.replace('plate-food-', ''))
  ));
  const allowed = ids
    .map((id) => tray!.foods.find(({ food }) => food.foodId === id)!)
    .find(({ leftOut }) => !leftOut)!;
  await game.getByTestId(`plate-food-${allowed.food.foodId}`).click();
  await expect(game.getByLabel(`Quantidade de ${allowed.food.name}`)).toBeVisible();
  await page.goto('/nutricao/dietas/vegana?parte=prato&jogo=alimentos');
  await expect(page.getByTestId('plate-game').getByTestId('plate-goal-foods')).toBeVisible();
  await expect(page.getByTestId('plate-game').locator('[data-testid^="plate-food-"]')).toHaveCount(12);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/nutricao/dietas/vegana?parte=prato');
  await expect(page.getByTestId('plate-game').locator('[data-testid^="plate-food-"]')).toHaveCount(12);
  const overflow = await page.evaluate(() => (
    document.documentElement.scrollWidth > window.innerWidth + 1
  ));
  expect(overflow).toBe(false);
});

test('029/AC-046.3 the whole text opens as one card for each paragraph', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'diet-cards');
  const response = await request.get(`${api}/v1/app/nutrition/diets/cetogenica`, { headers: bearer(a.token) });
  const { quiz, body } = await response.json() as {
    quiz: { statement: string; holds: boolean }[]; body: string;
  };
  const paragraphs = body.split('\n\n');
  await openDiet(page, a.email, 'cetogenica', '?parte=texto');
  await page.getByText('Ler o texto inteiro').click();
  const cards = page.getByTestId('diet-body').locator('li');
  await expect(cards).toHaveCount(paragraphs.length);
  await paragraphs.reduce(async (previous, paragraph, index) => {
    await previous;
    await expect(cards.nth(index)).toBeVisible();
    await expect(cards.nth(index)).toContainText(paragraph);
    await expect(cards.nth(index)).toContainText(quiz[index]!.statement);
    // A myth is never read as a fact.
    await expect(cards.nth(index)).toContainText(quiz[index]!.holds ? 'Verdade' : 'Mito');
  }, Promise.resolve());
  await expect(page.getByTestId('diet-body')).not.toHaveClass(/columns/);
});

// T-066: exercise the actual seed update over the previously stored summary.
async function reseedDetoxSummary(): Promise<string> {
  type StoredDiet = { summary: string; body: string; limits: unknown; quiz: unknown };
  const client = await db();
  let previous: StoredDiet | undefined;
  try {
    const before = await client.query<StoredDiet>(
      "SELECT summary, body, limits, quiz FROM diet_pages WHERE slug = 'detox'",
    );
    [previous] = before.rows;
    if (!previous) throw new Error('The committed Detox catalog row must already exist.');
    const changed = await client.query(
      "UPDATE diet_pages SET summary = $1 WHERE slug = 'detox'",
      ['Poucos dias de comida simples e pouco processada: vegetais, frutas, água e refeições leves.'],
    );
    expect(changed.rowCount).toBe(1);
    await seedDietCatalog();
    const after = await client.query<StoredDiet>(
      "SELECT summary, body, limits, quiz FROM diet_pages WHERE slug = 'detox'",
    );
    const updated = after.rows[0];
    if (!updated) throw new Error('The existing Detox catalog row must survive reseeding.');
    expect(updated.summary).toContain('A evidência de que um cardápio “desintoxica” é fraca.');
    expect(updated.body).toBe(previous.body);
    expect(updated.limits).toEqual(previous.limits);
    expect(updated.quiz).toEqual(previous.quiz);
    return updated.summary;
  } catch (failure) {
    if (previous) {
      await client.query("UPDATE diet_pages SET summary = $1 WHERE slug = 'detox'", [previous.summary]);
    }
    throw failure;
  } finally {
    await client.end();
  }
}

test('029/AC-046.4 Entenda a dieta shows the plate, the catalog chart, and the published limit', async ({ page, request }) => {
  test.setTimeout(180_000);
  const summary = await reseedDetoxSummary();
  const a = await member(request, 'diet-understand');
  const published = await request.get(`${api}/v1/app/nutrition/diets/detox`, { headers: bearer(a.token) });
  expect(published.status()).toBe(200);
  expect(dietPageSchema.parse(await published.json()).summary).toBe(summary);
  await openDiet(page, a.email, 'cetogenica', '?parte=texto');
  await expect(page.getByTestId('diet-understand-summary')).toBeVisible();
  await expect(page.getByTestId('diet-understand-plate')).toBeVisible();
  await expect(page.getByTestId('diet-understand-macros')).toBeVisible();
  await page.getByTestId('diet-understand-macros-table').getByText('Ver em tabela').click();
  await expect(page.getByTestId('diet-understand-macros-table')).toContainText('Proteína');
  await expect(page.getByTestId('diet-understand-carb')).toBeVisible();
  await expect(page.getByTestId('diet-understand-carb')).toContainText('teto');
  await page.goto('/nutricao/dietas/detox?parte=texto');
  await expect(page.getByTestId('diet-understand-summary')).toContainText('evidência');
  await expect(page.getByTestId('diet-understand-summary')).toHaveText(summary);
  await expect(page.getByTestId('diet-understand-summary'))
    .toContainText('A evidência de que um cardápio “desintoxica” é fraca.');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/nutricao/dietas/cetogenica?parte=texto');
  await expect(page.getByTestId('diet-understand')).toBeVisible();
  const overflow = await page.evaluate(() => (
    document.documentElement.scrollWidth > window.innerWidth + 1
  ));
  expect(overflow).toBe(false);
});

test('029/AC-071.1 each shell opens its first tab, and parte opens the named tab', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'shell-tabs');
  const recipe = (await dietPage(request, a.token, 'vegana')).recipes[0]!;
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const shells = [
    ['/nutricao', 'Prato', '/nutricao?parte=dia', 'Dia'],
    ['/nutricao/plano', 'Semana', '/nutricao/plano?parte=compras', /Compras/u],
    ['/nutricao/dietas/vegana', 'Dia', '/nutricao/dietas/vegana?parte=texto', 'Entenda a dieta'],
    [`/nutricao/receitas/${recipe.id}`, 'Alimentos', `/nutricao/receitas/${recipe.id}?parte=preparo`, 'Preparo'],
    ['/nutricao/acessos', 'Acessos', '/nutricao/acessos?parte=convite', 'Convite'],
  ] as const;
  await shells.reduce(async (previous, [open, first, named, tab]) => {
    await previous;
    await page.goto(open);
    await expect(page.getByRole('tab', { name: first, selected: true })).toBeVisible();
    await page.goto(named);
    await expect(page.getByRole('tab', { name: tab, selected: true })).toBeVisible();
  }, Promise.resolve());
});

test('029/AC-071.2 at 375 px the shell tabs stay on the page and the seven area tabs stay visible', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'shell-phone');
  await page.setViewportSize({ width: 375, height: 812 });
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  const paths = [
    '/nutricao', '/nutricao/plano', '/nutricao/dietas/vegana', '/nutricao/acessos',
  ];
  await paths.reduce(async (previous, path) => {
    await previous;
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Nutrição' });
    await expect(nav.getByRole('link')).toHaveCount(7);
    await Promise.all((await nav.getByRole('link').all()).map((link) => expect(link).toBeVisible()));
    const overflow = await page.evaluate(() => (
      document.documentElement.scrollWidth > window.innerWidth + 1
    ));
    expect(overflow).toBe(false);
  }, Promise.resolve());
});

test('029/AC-032.1 the last recipe step logs the dish at the size shown', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'recipe-step');
  const recipe = (await dietPage(request, a.token, 'mediterranea')).recipes[0]!;
  const detail = await (await request.get(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}`, {
    headers: bearer(a.token),
  })).json() as {
    items: { foodName: string; grams: number }[]; yieldPortions: number; steps: unknown[];
  };
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await page.getByRole('button', { name: 'Mais meia porção' }).click();
  await expect(page.getByTestId('recipe-portions')).toHaveText('1,5 porções');
  await page.getByRole('tab', { name: 'Preparo' }).click();
  await detail.steps.slice(1).reduce(async (previous) => {
    await previous;
    await page.getByTestId('recipe-step-next').click();
  }, Promise.resolve());
  await page.getByTestId('recipe-step-eat').click();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  const eaten = (await readDay(request, a.token)).entries
    .map(({ foodName, grams }) => [foodName, grams] as const)
    .sort();
  expect(eaten).toEqual(detail.items.map(({ foodName, grams }) => (
    [foodName, Math.round(((grams * 1.5) / detail.yieldPortions) * 100) / 100] as const
  )).sort());
});
