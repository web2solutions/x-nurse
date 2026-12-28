import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Locator, type Page,
} from '@playwright/test';
import {
  accountId, api, bearer, db, holdRecipeCatalog, logInto, logWeight, member, openNutrition, readDay,
  recipeCatalogLockTimeout,
  resetAttempts, seedFoods,
  setProfile, shiftDay, signInMemberUi,
} from './nutrition-support';

// Spec 029, delivery 4: Agora and Semana. Real screens, API, and Postgres.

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

type PlanMeal = {
  mealSlot: string;
  outcome: string | null;
  dish: { name: string } | null;
  items: { foodName: string; grams: number; food: { foodId: string | null } | null }[];
};
type Plan = {
  today: string;
  days: { localDay: string; meals: PlanMeal[]; planned: { calories: number } }[];
  shopping: { key: string; foodName: string }[];
};
type Next = { mealSlot: string | null; dishes: { recipeId: string | null; name: string }[] };

async function read<Body>(request: APIRequestContext, token: string, path: string): Promise<Body> {
  const res = await request.get(`${root}/${path}`, { headers: bearer(token) });
  expect(res.status(), path).toBe(200);
  return await res.json() as Body;
}

async function write(
  request: APIRequestContext,
  token: string,
  path: string,
  data: unknown,
  method = 'PUT',
): Promise<void> {
  const res = await request.fetch(`${root}/${path}`, { method, headers: bearer(token), data });
  expect(res.ok(), `${method} ${path}: ${res.status()}`).toBe(true);
}

const planMeal = (
  request: APIRequestContext,
  token: string,
  localDay: string,
  mealSlot: string,
  foodId: string,
  grams: number,
) => write(request, token, 'plan/meals', {
  localDay, mealSlot, items: [{ foodId, ownFoodId: null, grams }],
});

/** What a week has, without the ids, which a write gives anew. */
const contents = ({ days }: Plan) => days.map(({ localDay, meals }) => ({
  localDay,
  meals: meals.map(({ mealSlot, dish, items }) => ({
    mealSlot,
    dish: dish?.name ?? null,
    items: items.map(({ foodName, grams }) => [foodName, grams]),
  })),
}));

async function enter(page: Page, email: string, path = ''): Promise<void> {
  await signInMemberUi(page, email);
  await openNutrition(page);
  if (path !== '') {
    await page.goto(path);
  }
}

/** Drags as a hand does, step by step, with both ends on the screen. */
async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await from.scrollIntoViewIfNeeded();
  const [start, end] = [await from.boundingBox(), await to.boundingBox()];
  await page.mouse.move(start!.x + start!.width / 2, start!.y + start!.height / 2);
  await page.mouse.down();
  await page.mouse.move(end!.x + end!.width / 2, end!.y + end!.height / 2, { steps: 12 });
  await page.mouse.up();
}

const undo = (page: Page) => page.getByRole('button', { name: 'Desfazer' }).last();
const unique = (name: string) => `${name} ${Date.now()}`;
const kcal = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);

test('029/AC-010.1 the dish planned for dinner is on the plate after lunch was logged', async ({ page, request }) => {
  const names = [unique('Arroz'), unique('Sopa')];
  const [rice, soup] = await seedFoods(names.map((namePt) => (
    {
      namePt,
      nutrients: {
        calories: 100, protein: 5, carbohydrate: 15, fat: 2,
      },
    }
  )));
  const a = await member(request, 'now-dinner');
  const { today } = await readDay(request, a.token);
  expect(await logInto(request, a.token, today, 'lunch', [{ foodId: rice!, grams: 200 }])).toBe(201);
  await planMeal(request, a.token, today, 'dinner', soup!, 300);
  await enter(page, a.email);
  const table = page.getByTestId('meal-table');
  await expect(table).toHaveAttribute('data-slot', 'dinner');
  await expect(table).toContainText(names[1]!);
  await expect(page.getByTestId('strip-dinner')).toHaveAttribute('aria-current', 'step');
  await expect(page.getByTestId('strip-lunch')).toHaveAttribute('data-state', 'logged');
});

test('029/AC-010.3 with every meal logged the day is closed and tomorrow is offered', async ({ page, request }) => {
  const [oat] = await seedFoods([{ namePt: unique('Aveia'), nutrients: { calories: 380 } }]);
  const a = await member(request, 'now-closed');
  const { today } = await readDay(request, a.token);
  await ['breakfast', 'morning-snack', 'lunch', 'afternoon-snack', 'dinner', 'supper']
    .reduce(async (before, slot) => {
      await before;
      expect(await logInto(request, a.token, today, slot, [{ foodId: oat!, grams: 30 }])).toBe(201);
    }, Promise.resolve());
  await enter(page, a.email);
  await expect(page.getByTestId('day-closed')).toContainText('O dia está fechado');
  await page.getByTestId('day-closed').getByRole('link', { name: 'Ver amanhã' }).click();
  await expect(page.getByTestId('plan-day')).toHaveAttribute('data-day', shiftDay(today, 1));
});

test('029/AC-011.1 and 029/AC-012.1 the plate says what it passes, and logs the size on the screen', async ({ page, request }) => {
  const [sugar] = await seedFoods([{
    namePt: unique('Tapioca'),
    nutrients: {
      calories: 400, protein: 0, carbohydrate: 100, fat: 0,
    },
  }]);
  const a = await member(request, 'now-size');
  await setProfile(request, a.token, profile);
  await logWeight(request, a.token, 80);
  const { today, target } = await read<{
    today: string; target: { carbohydrate: number };
  }>(request, a.token, 'day');
  const grams = Number((target.carbohydrate + 6).toFixed(3));
  await planMeal(request, a.token, today, 'supper', sugar!, grams);
  await enter(page, a.email);
  const table = page.getByTestId('meal-table');
  await expect(table).toHaveAttribute('data-slot', 'supper');
  await expect(table).toContainText('passa 6 g');
  const size = table.getByTestId('meal-table-size');
  await size.focus();
  await page.keyboard.press('Home');
  await expect(table.getByTestId('meal-table-after')).toContainText('50% da porção');
  await expect(table).not.toContainText('passa 6 g');
  await size.fill('1.5');
  await expect(table.getByTestId('meal-table-after')).toContainText('150% da porção');
  await table.getByTestId('meal-table-eat').click();
  await expect(page.getByTestId('strip-supper')).toHaveAttribute('data-state', 'logged');
  const [entry] = (await readDay(request, a.token)).entries;
  expect(entry!.grams).toBeCloseTo(grams * 1.5, 2);
  expect(entry!.nutrients.carbohydrate).toBeCloseTo(grams * 1.5, 1);
});

test('029/AC-007.1 the size goes from end to end in one drag, on a slow network too', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [rice] = await seedFoods([{ namePt: unique('Arroz'), nutrients: { calories: 100 } }]);
  const a = await member(request, 'now-slider');
  const { today } = await readDay(request, a.token);
  await planMeal(request, a.token, today, 'supper', rice!, 100);
  await enter(page, a.email);
  const size = page.getByTestId('meal-table-size');
  await expect(size).toHaveValue('1');
  await page.route(/\/v1\/app\/nutrition\//u, async (route) => {
    await new Promise((resolve) => { setTimeout(resolve, 2_000); });
    await route.continue();
  });
  // A write of the same screen is on its way while the slider moves.
  await page.getByRole('tab', { name: 'Dia' }).click();
  const watered = page.waitForResponse((response) => (
    response.url().includes('/v1/app/nutrition/water') && response.request().method() === 'POST'
  ));
  await page.getByTestId('water-add-200').click();
  await page.getByRole('tab', { name: 'Prato' }).click();
  await expect(size).toBeVisible();
  // The shell strip and the plate sit above the slider; a drag needs the track on the screen.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await size.scrollIntoViewIfNeeded();
  const box = (await size.boundingBox())!;
  const at = (part: number) => (
    [box.x + 10 + (box.width - 20) * part, box.y + box.height / 2] as const
  );
  await page.mouse.move(...at(1 / 3));
  await page.mouse.down();
  await page.mouse.move(...at(-0.2), { steps: 10 });
  await expect(size).toHaveValue('0.5');
  await page.mouse.move(...at(1.2), { steps: 25 });
  await page.mouse.up();
  await expect(size).toHaveValue('2');
  await watered;
  await expect(page.getByTestId('strip-water')).toContainText('200 ml');
  await expect(size).toHaveValue('2');
  await expect(page.getByTestId('meal-table-after')).toContainText('200% da porção');
  await size.press('Home');
  await expect(size).toHaveValue('0.5');
  await size.press('End');
  await expect(size).toHaveValue('2');
});

test('029/AC-013.1 Comi outra coisa reaches every way to log, with the recent foods first', async ({ page, request }) => {
  const name = unique('Banana');
  const [banana] = await seedFoods([{ namePt: name, nutrients: { calories: 90 } }]);
  const a = await member(request, 'now-other');
  const { today } = await readDay(request, a.token);
  expect(await logInto(request, a.token, shiftDay(today, -1), 'lunch', [{ foodId: banana!, grams: 120 }])).toBe(201);
  await planMeal(request, a.token, today, 'supper', banana!, 100);
  await enter(page, a.email);
  await page.getByTestId('meal-table-add').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId(`nutrition-food-${banana}`)).toContainText('Última vez: 120 g');
  await ['Recentes', 'Favoritos', 'Refeições', 'Meus', 'Catálogo'].reduce(async (before, tab) => {
    await before;
    await dialog.getByRole('tab', { name: tab }).click();
    await expect(dialog.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
  }, Promise.resolve());
  await expect(dialog.getByRole('button', { name: /código de barras/iu })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /foto/iu })).toBeVisible();
});

test('029/AC-014.1 a past day opened from Agora is logged, edited, and deleted', async ({ page, request }) => {
  // The deletion alone waits six seconds for an undo.
  test.setTimeout(90_000);
  const [oat] = await seedFoods([{ namePt: unique('Aveia'), nutrients: { calories: 380 } }]);
  const a = await member(request, 'now-past');
  const { today } = await readDay(request, a.token);
  const past = shiftDay(today, -1);
  expect(await logInto(request, a.token, today, 'breakfast', [{ foodId: oat!, grams: 10 }])).toBe(201);
  await enter(page, a.email);
  // Two quick taps: the second comes before the screen shows the first, and both count.
  await page.getByTestId('day-previous').evaluate(async (previous) => {
    const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((one) => one.textContent?.trim() === 'Dia');
    (previous as HTMLElement).click();
    await new Promise((resolve) => { setTimeout(resolve); });
    tab?.click();
  });
  await expect(page.getByTestId(`week-${past}`)).toHaveAttribute('aria-current', 'date');
  await page.getByRole('tab', { name: 'Prato' }).click();
  // No dish is suggested for a day that is over.
  await expect(page.getByTestId('meal-table-empty')).toBeVisible();
  await page.getByTestId('strip-lunch').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByTestId(`nutrition-food-${oat}`).click();
  await dialog.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('strip-lunch')).toHaveAttribute('data-state', 'logged');
  const logged = (await readDay(request, a.token, past)).entries[0]!;
  // The strip leads to the meal, where the food opens for editing.
  await page.getByTestId('strip-lunch').click();
  await page.getByTestId(`diary-open-${logged.id}`).click();
  await page.getByTestId(`diary-grams-${logged.id}`).fill('77');
  await page.getByTestId(`diary-save-${logged.id}`).click();
  await expect(page.getByTestId(`diary-entry-${logged.id}`)).toContainText('77 g');
  await undo(page).click();
  await expect(page.getByTestId(`diary-entry-${logged.id}`)).not.toContainText('77 g');
  expect((await readDay(request, a.token, past)).entries[0]!.grams).toBe(logged.grams);
  await page.getByTestId(`diary-delete-${logged.id}`).click();
  await expect(page.getByTestId(`diary-entry-${logged.id}`)).toHaveCount(0);
  await expect.poll(async () => (await readDay(request, a.token, past)).entries.length, {
    timeout: 20_000,
  }).toBe(0);
});

test('029/FR-005 water, favorites, a copied plan, and the shopping list go back', async ({ page, request }) => {
  test.setTimeout(150_000);
  const [oat] = await seedFoods([{ namePt: unique('Aveia'), nutrients: { calories: 380, iron: 4 } }]);
  const a = await member(request, 'now-undo');
  await setProfile(request, a.token, profile);
  const { today } = await readDay(request, a.token);
  const water = async () => (
    await read<{ water: { totalMl: number } }>(request, a.token, 'day')
  ).water.totalMl;
  expect(await logInto(request, a.token, today, 'breakfast', [{ foodId: oat!, grams: 100 }])).toBe(201);
  await enter(page, a.email);
  await page.getByRole('tab', { name: 'Dia' }).click();
  // Vitamins and minerals say what part of the day they are (029/T-035).
  await expect(page.getByTestId('micro-share-iron')).toContainText('da referência do dia');
  await page.getByRole('tab', { name: 'Prato' }).click();
  // Without a graphics card the first drawing of the plate holds the page for seconds, longer
  // than a notice stays, so the writes start when the plate is drawn.
  await expect(page.getByTestId('plate-stage').first()).toHaveAttribute('data-live', 'true', { timeout: 30_000 });
  await page.getByRole('tab', { name: 'Dia' }).click();
  await page.getByTestId('water-add-300').click();
  await expect(page.getByTestId('strip-water')).toContainText('300 ml');
  await undo(page).click();
  await expect(page.getByTestId('strip-water')).toContainText('0 ml');
  expect(await water()).toBe(0);
  // Another device drinks before the notice is used, and its record stays.
  await page.getByTestId('water-add-200').click();
  await expect(page.getByTestId('strip-water')).toContainText('200 ml');
  await write(request, a.token, 'water', { localDay: today, millilitres: 40 }, 'POST');
  await undo(page).click();
  await expect(page.getByTestId('strip-water')).toContainText('40 ml');
  expect(await water()).toBe(40);
  await page.getByTestId('water-undo').click();
  await expect(page.getByTestId('water-total')).toHaveText(/^0 ml/u);
  await page.getByTestId('water-add-500').click();
  await expect(page.getByTestId('strip-water')).toContainText('500 ml');
  // The notice of the earlier removal leaves first, so the one that comes is of this removal.
  const removed = page.getByText('Último registro de água removido');
  await expect(removed).toHaveCount(0);
  await page.getByTestId('water-undo').click();
  await expect(page.getByTestId('water-total')).toHaveText(/^0 ml/u);
  await expect(removed).toBeVisible();
  await undo(page).click();
  await expect(page.getByTestId('water-total')).toHaveText(/^500 ml/u);

  const week = shiftDay(today, 7);
  await planMeal(request, a.token, week, 'lunch', oat!, 55);
  const target = shiftDay(week, 7);
  await planMeal(request, a.token, target, 'dinner', oat!, 66);
  await page.goto(`/nutricao/plano?dia=${week}`);
  await page.getByTestId('plan-copy').click();
  await page.getByTestId(`plan-copy-to-${target}`).check();
  const before = contents(await read<Plan>(request, a.token, `plan?day=${target}`));
  await page.getByTestId('plan-copy-confirm').click();
  await expect(undo(page)).toBeVisible();
  expect(contents(await read<Plan>(request, a.token, `plan?day=${target}`))).not.toEqual(before);
  await undo(page).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  expect(contents(await read<Plan>(request, a.token, `plan?day=${target}`))).toEqual(before);

  await page.getByRole('tab', { name: /Compras/u }).click();
  const line = page.getByTestId(`shopping-${oat}`).getByRole('checkbox');
  await line.check();
  await expect(page.getByText('na cesta')).toBeVisible();
  await undo(page).click();
  await expect(line).not.toBeChecked();
});

test('029/AC-022.1 and 029/AC-024.1 Semana shows today from the diary, and buys only what is ahead', async ({ page, request }) => {
  const names = [unique('Arroz'), unique('Feijao')];
  const [rice, bean] = await seedFoods(names.map((namePt) => (
    { namePt, nutrients: { calories: 200 } }
  )));
  const a = await member(request, 'week-today');
  const { today } = await readDay(request, a.token);
  await planMeal(request, a.token, today, 'lunch', rice!, 150);
  await planMeal(request, a.token, today, 'supper', bean!, 80);
  expect(await logInto(request, a.token, today, 'breakfast', [{ foodId: bean!, grams: 55 }])).toBe(201);
  expect(await logInto(request, a.token, today, 'dinner', [{ foodId: bean!, grams: 65 }])).toBe(201);
  await write(request, a.token, 'plan/outcomes', {
    localDay: today, mealSlot: 'lunch', outcome: 'eaten', eatenAt: null, scale: 1.2,
  }, 'POST');
  // 110 of the breakfast, 360 of the lunch, and 130 of the dinner.
  expect((await readDay(request, a.token)).consumed.calories).toBe(600);
  await enter(page, a.email);
  await expect(page.getByTestId('meal-table-after')).toContainText('O dia vai a 760 kcal');
  await page.getByTestId('nutrition-nav-plano').click();
  await expect(page.getByTestId(`plan-energy-${today}`)).toContainText('600');
  await expect(page.getByTestId(`plan-cell-${today}-breakfast`)).toHaveAttribute('data-state', 'logged');
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('plan-against')).toContainText('600');
  await expect(page.getByTestId('plan-ahead')).toContainText('160 kcal');
  // The plate has what was eaten, at its size, and what the diary has without a plan.
  const table = page.getByTestId('meal-table');
  await page.getByTestId('table-slot-lunch').click();
  await expect(table.getByTestId('meal-table-state')).toHaveText('Comido');
  await expect(table).toContainText('360 kcal');
  await page.getByTestId('table-slot-breakfast').click();
  await expect(table.getByTestId('meal-table-state')).toHaveText('Comido');
  await expect(table).toContainText('110 kcal');
  await page.getByTestId('table-slot-supper').click();
  await expect(table.getByTestId('meal-table-state')).toHaveText('No plano');
  await page.getByRole('tab', { name: /Compras/u }).click();
  await expect(page.getByTestId(`shopping-${bean}`)).toContainText('80 g');
  await expect(page.getByTestId(`shopping-${rice}`)).toHaveCount(0);
});

type Portion = { id: string; grams: number };
type Held = { days: { localDay: string; meals: { mealSlot: string; items: Portion[] }[] }[] };

test('029/AC-005.4 the undo of a copy keeps what another device changed, and survives a failure', async ({ page, request }) => {
  const [oat, egg] = await seedFoods(['Aveia', 'Ovo'].map((name) => (
    { namePt: unique(name), nutrients: { calories: 200 } }
  )));
  const a = await member(request, 'copy-undo');
  const { today } = await readDay(request, a.token);
  const from = shiftDay(today, 7);
  const target = shiftDay(from, 7);
  await planMeal(request, a.token, from, 'breakfast', oat!, 50);
  await planMeal(request, a.token, from, 'lunch', oat!, 60);
  await planMeal(request, a.token, target, 'breakfast', egg!, 70);
  await planMeal(request, a.token, target, 'lunch', egg!, 80);
  const now = async () => contents(await read<Plan>(request, a.token, `plan?day=${target}`));
  const before = await now();
  await enter(page, a.email, `/nutricao/plano?dia=${from}`);
  const copy = async () => {
    await page.getByTestId('plan-copy').click();
    await page.getByTestId(`plan-copy-to-${target}`).check();
    await page.getByTestId('plan-copy-confirm').click();
    await expect(page.getByText('Plano copiado para 1 dia').last()).toBeVisible();
  };
  // The way back fails once, and then gives everything back.
  await copy();
  let failed = false;
  await page.route('**/plan/copies', async (route) => {
    if (route.request().method() === 'PUT' && !failed) {
      failed = true;
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await undo(page).click();
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  expect(failed).toBe(true);
  await expect.poll(now).toEqual(before);
  await page.unroute('**/plan/copies');

  // Another device changes the copied lunch before the answer of the copy arrives.
  await page.reload();
  await page.route('**/plan/copies', async (route) => {
    const response = await route.fetch();
    if (route.request().method() === 'POST') {
      await planMeal(request, a.token, target, 'lunch', egg!, 99);
    }
    await route.fulfill({ response });
  });
  await copy();
  const other = await now();
  await undo(page).click();
  await expect(page.getByText('O plano mudou em outro lugar')).toBeVisible();
  expect(await now()).toEqual(other);
});

test('029/FR-012 Comi este prato logs the plate on the screen, never one that took its place', async ({ page, request }) => {
  const names = [unique('Arroz'), unique('Feijao')];
  const [rice, bean] = await seedFoods(names.map((namePt) => (
    { namePt, nutrients: { calories: 100 } }
  )));
  const a = await member(request, 'eat-seen');
  const { today } = await readDay(request, a.token);
  await planMeal(request, a.token, today, 'supper', rice!, 100);
  await enter(page, a.email);
  const table = page.getByTestId('meal-table');
  await expect(table).toContainText(names[0]!);
  await planMeal(request, a.token, today, 'supper', bean!, 200);
  await table.getByTestId('meal-table-eat').click();
  await expect(page.getByTestId('nutrition-failure')).toContainText('O plano mudou');
  expect((await readDay(request, a.token)).entries).toEqual([]);
  await expect(table).toContainText(names[1]!);
  await table.getByTestId('meal-table-eat').click();
  await expect(page.getByTestId('strip-supper')).toHaveAttribute('data-state', 'logged');
  expect((await readDay(request, a.token)).entries)
    .toMatchObject([{ foodName: names[1], grams: 200 }]);
});

test('029/FR-023 grams changed while a fill is undone stay in the plan', async ({ request }) => {
  const [rice] = await seedFoods([{ namePt: unique('Arroz'), nutrients: { calories: 130 } }]);
  const a = await member(request, 'fill-race');
  const { today } = await readDay(request, a.token);
  const day = shiftDay(today, 7);
  await write(request, a.token, 'saved-meals', {
    name: 'Prato da casa', items: [{ foodId: rice, ownFoodId: null, grams: 300 }],
  }, 'POST');
  const filled = await (await request.post(`${root}/plan/fill`, {
    headers: bearer(a.token), data: { localDay: day },
  })).json() as { fillId: string };
  const meals = async () => (await read<Held>(request, a.token, `plan?day=${day}`)).days
    .flatMap(({ localDay, meals: own }) => own.map((meal) => ({ ...meal, localDay })));
  const chosen = (await meals())[0]!;
  const client = await db();
  try {
    const id = await accountId(client, a.email);
    const waiting = async () => (await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks waits JOIN pg_locks mine
         USING (locktype, database, classid, objid, objsubid)
       WHERE waits.locktype = 'advisory' AND NOT waits.granted
         AND mine.granted AND mine.pid = pg_backend_pid()`,
    )).rows[0]!.n;
    // Both writes wait for the plan of the account, and run in the order they came.
    await client.query('BEGIN');
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('nutrition-plan:' || $1, 0))",
      [id],
    );
    const change = write(request, a.token, 'plan/portions', {
      localDay: chosen.localDay, portions: [{ id: chosen.items[0]!.id, grams: 123 }],
    });
    await expect.poll(waiting).toBe(1);
    const undone = write(request, a.token, `plan/fill/${filled.fillId}`, undefined, 'DELETE');
    await expect.poll(waiting).toBe(2);
    await client.query('COMMIT');
    await Promise.all([change, undone]);
  } finally {
    await client.end();
  }
  const left = await meals();
  expect(left.map(({ localDay, mealSlot }) => [localDay, mealSlot]))
    .toEqual([[chosen.localDay, chosen.mealSlot]]);
  expect(left[0]!.items.find(({ id }) => id === chosen.items[0]!.id)?.grams).toBe(123);
});

test('029/FR-023 a week on its way changes nothing until it is on the screen', async ({ page, request }) => {
  const [rice] = await seedFoods([{ namePt: unique('Arroz'), nutrients: { calories: 130 } }]);
  const a = await member(request, 'week-slow');
  const { today } = await readDay(request, a.token);
  const day = shiftDay(today, 7);
  await planMeal(request, a.token, day, 'lunch', rice!, 100);
  await enter(page, a.email, `/nutricao/plano?dia=${day}&parte=dia`);
  await expect(page.getByTestId('plan-fill')).toBeEnabled();
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/plan\?day=/u, async (route) => {
    await held;
    await route.continue();
  });
  await page.getByTestId('plan-next').click();
  await Promise.all(['plan-fill', 'plan-copy-week'].map((id) => (
    expect(page.getByTestId(id)).toBeDisabled()
  )));
  await expect(page.getByTestId('plan-edit-dinner')).toHaveCount(0);
  release();
  await expect(page.getByTestId('plan-fill')).toBeEnabled();
  await expect(page.getByTestId('plan-edit-dinner')).toBeVisible();
});

test('029/FR-005 a deleted meal comes back once, even when the answer of the first try is lost', async ({ page, request }) => {
  // It takes half of the usual limit alone, and passed it twice on a busy runner.
  test.slow();
  const [rice] = await seedFoods([{ namePt: unique('Arroz'), nutrients: { calories: 130 } }]);
  const a = await member(request, 'meal-back');
  const created = await request.post(`${root}/saved-meals`, {
    headers: bearer(a.token),
    data: { name: 'Prato da casa', items: [{ foodId: rice, ownFoodId: null, grams: 100 }] },
  });
  const { id } = await created.json() as { id: string };
  await write(request, a.token, `saved-meals/${id}/diets`, { diets: ['vegana'] });
  const { today } = await readDay(request, a.token);
  await write(request, a.token, 'plan/meals', {
    localDay: shiftDay(today, 1),
    mealSlot: 'lunch',
    items: [{ foodId: rice, ownFoodId: null, grams: 100 }],
    dish: { recipeId: null, savedMealId: id, scale: 1 },
  });
  await enter(page, a.email);
  await page.getByTestId('nutrition-start').click();
  await page.getByRole('dialog').getByRole('tab', { name: 'Refeições' }).click();
  await page.getByRole('button', { name: 'Excluir Prato da casa' }).click();
  await page.getByRole('button', { name: 'Confirmar exclusão de Prato da casa' }).click();
  await expect(page.getByText('Refeição salva excluída')).toBeVisible();
  // Another meal and a planned dish without a recipe have the name of the one that comes back.
  const data = { name: 'Prato da casa', items: [{ foodId: rice, ownFoodId: null, grams: 55 }] };
  await request.post(`${root}/saved-meals`, { headers: bearer(a.token), data });
  await write(request, a.token, 'plan/meals', {
    localDay: shiftDay(today, 1),
    mealSlot: 'dinner',
    items: [{ foodId: rice, ownFoodId: null, grams: 100 }],
    dish: {
      recipeId: null, savedMealId: null, name: 'Prato da casa', scale: 1,
    },
  });
  // The server saves it and the browser never hears of it.
  await page.route('**/saved-meals', async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await undo(page).click();
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByText('Desfeito')).toBeVisible();
  const { savedMeals } = await read<{ savedMeals: { id: string; name: string }[] }>(request, a.token, 'shelf');
  expect(savedMeals).toHaveLength(2);
  expect(savedMeals.map((meal) => meal.id)).toContain(id);
  // What was planned from the meal is that dish again.
  const { days } = await read<Plan>(request, a.token, `plan?day=${shiftDay(today, 1)}`);
  expect(days.flatMap(({ meals }) => meals)).toMatchObject([
    { dish: { name: 'Prato da casa', savedMealId: id } },
    { dish: { name: 'Prato da casa', savedMealId: null } },
  ]);
  const { meals } = await read<{ meals: { id: string; diets: string[] }[] }>(
    request,
    a.token,
    'diet-tags',
  );
  expect(meals.filter(({ diets }) => diets.length > 0)).toMatchObject([{ id, diets: ['vegana'] }]);
});

test('029/FR-005 a meal is deleted and restored in turn with the other writes of the plan', async ({ request }) => {
  const [rice] = await seedFoods([{ namePt: unique('Arroz'), nutrients: { calories: 130 } }]);
  const a = await member(request, 'meal-race');
  const meal = { name: 'Prato da casa', items: [{ foodId: rice, ownFoodId: null, grams: 100 }] };
  const created = await request.post(`${root}/saved-meals`, { headers: bearer(a.token), data: meal });
  const { id } = await created.json() as { id: string };
  const { today } = await readDay(request, a.token);
  const day = shiftDay(today, 1);
  const plan = (mealSlot: string, savedMealId: string | null, localDay = day) => (
    write(request, a.token, 'plan/meals', {
      localDay,
      mealSlot,
      items: meal.items,
      ...(savedMealId === null ? {} : { dish: { recipeId: null, savedMealId, scale: 1 } }),
    })
  );
  await plan('lunch', id);
  const client = await db();
  try {
    const account = await accountId(client, a.email);
    const waiting = async () => (await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_locks waits JOIN pg_locks mine
         USING (locktype, database, classid, objid, objsubid)
       WHERE waits.locktype = 'advisory' AND NOT waits.granted
         AND mine.granted AND mine.pid = pg_backend_pid()`,
    )).rows[0]!.n;
    /** Both wait for the plan of the account, and run in the order they came. */
    const inTurn = async <T>(first: () => Promise<void>, second: () => Promise<T>): Promise<T> => {
      await client.query('BEGIN');
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('nutrition-plan:' || $1, 0))",
        [account],
      );
      const one = first();
      await expect.poll(waiting).toBe(1);
      const two = second();
      await expect.poll(waiting).toBe(2);
      await client.query('COMMIT');
      await one;
      return two;
    };
    // More days than one answer used to accept, so the undo is still offered.
    await client.query(
      `INSERT INTO planned_dishes (account_id, local_day, meal_slot, saved_meal_id, name, scale)
       SELECT $1, CAST($2 AS date) + n, 'supper', $3, 'Prato da casa', 1
         FROM generate_series(1, 1100) AS n`,
      [account, day, id],
    );
    const deleted = await inTurn(
      () => plan('dinner', id),
      () => request.delete(`${root}/saved-meals/${id}`, { headers: bearer(a.token) }),
    );
    expect(deleted.status()).toBe(200);
    const ties = await deleted.json() as { planned: { localDay: string; mealSlot: string }[] };
    expect(ties.planned).toHaveLength(1102);
    expect(ties.planned.filter(({ localDay }) => localDay === day).map(({ mealSlot }) => mealSlot))
      .toEqual(['dinner', 'lunch']);
    const restored = await inTurn(
      () => plan('lunch', null),
      () => request.post(`${root}/saved-meals`, {
        headers: bearer(a.token), data: { ...meal, restored: { id, ...ties } },
      }),
    );
    expect(restored.ok()).toBe(true);
    const { rows } = await client.query<{ meal_slot: string; n: number }>(
      `SELECT meal_slot, count(*)::int AS n FROM planned_dishes
        WHERE account_id = $1 AND saved_meal_id = $2 GROUP BY meal_slot ORDER BY meal_slot`,
      [account, id],
    );
    expect(rows).toEqual([{ meal_slot: 'dinner', n: 1 }, { meal_slot: 'supper', n: 1100 }]);
  } finally {
    await client.end();
  }
});

test('029/AC-032.2 a dish of the member with an avoided food is named before it goes to the week', async ({ page, request }) => {
  const name = unique('Amendoim');
  const [peanut] = await seedFoods([{ namePt: name, nutrients: { calories: 560 } }]);
  const a = await member(request, 'avoid-saved');
  const { today } = await readDay(request, a.token);
  const day = shiftDay(today, 7);
  await write(request, a.token, 'saved-meals', {
    name: 'Prato da casa', items: [{ foodId: peanut, ownFoodId: null, grams: 40 }],
  }, 'POST');
  await write(request, a.token, 'avoided', { foodId: peanut, ownFoodId: null, avoided: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await enter(page, a.email, `/nutricao/plano?dia=${day}`);
  await page.getByTestId('dish-tray').getByRole('button', { name: /Prato da casa/u }).click();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await page.getByTestId('plan-place-lunch').click();
  const asked = page.getByRole('dialog', { name: 'Este prato tem alimento que você evita' });
  await expect(asked).toContainText(name);
  await asked.getByTestId('plan-avoided-place').click();
  await expect(page.getByTestId('plan-dish-lunch')).toHaveText('Prato da casa');
});

/** Dishes of this suite: for each occasion, one more than its meals need without repeating. */
const ways = [
  ['breakfast', 3], ['snack', 5], ['meal', 4],
] as const;

test.describe('with dishes in the catalog', () => {
  let release: () => Promise<void> = () => Promise.resolve();
  let ids: string[] = [];

  // Playwright requires fixture destructuring; this hook uses no fixtures.
  // eslint-disable-next-line no-empty-pattern
  test.beforeAll(async ({}) => {
    // The suite of the diets may hold the catalog for some minutes.
    test.setTimeout(600_000);
    const lockWait = recipeCatalogLockTimeout(600_000);
    try {
      release = await holdRecipeCatalog(lockWait.signal);
      lockWait.cancel();
      const dishes = ways.flatMap(([occasion, count]) => (
        Array.from({ length: count }, (_, index) => ({ occasion, index, id: randomUUID() }))
      ));
      const foods = await seedFoods(dishes.map(({ occasion, index }) => ({
        namePt: unique(`Base ${occasion} ${index}`),
        nutrients: {
          calories: 120 + index * 10, protein: 8, carbohydrate: 15, fat: 3,
        },
      })));
      const client = await db();
      try {
        await client.query(`INSERT INTO diet_pages (slug, name, summary, body, sort)
          VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem animal.', 6) ON CONFLICT DO NOTHING`);
        await dishes.reduce(async (before, { occasion, index, id }, at) => {
          await before;
          await client.query(
            `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
             VALUES ($1, $2, $3, $4, 1, '["Sirva."]')`,
            [id, `d4-${id}`, `Prato ${occasion} ${index}`, occasion],
          );
          await client.query(
            `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
             VALUES ($1, 1, $2, 'Base', 300)`,
            [id, foods[at]],
          );
          // The first of each occasion stays out of the diet.
          if (index > 0) {
            await client.query(
              "INSERT INTO catalog_recipe_diets (recipe_id, diet_slug) VALUES ($1, 'vegana')",
              [id],
            );
          }
        }, Promise.resolve());
      } finally {
        await client.end();
      }
      ids = dishes.map(({ id }) => id);
    } finally {
      lockWait.cancel();
    }
  });

  test.afterAll(async () => {
    const client = await db();
    try {
      await client.query('DELETE FROM catalog_recipes WHERE id = ANY($1::uuid[])', [ids]);
    } finally {
      await client.end();
      await release();
    }
  });

  test('029/AC-010.2 with an active diet every dish offered belongs to it, and one goes to the diary', async ({ page, request }) => {
    const a = await member(request, 'now-diet');
    await write(request, a.token, 'diets/choice', { dietSlug: 'vegana', fastingWindow: null });
    const { mealSlot, dishes } = await read<Next>(request, a.token, 'day/next');
    expect(dishes.length).toBeGreaterThan(1);
    const client = await db();
    try {
      const { rows } = await client.query(
        `SELECT count(DISTINCT recipe_id)::int AS n FROM catalog_recipe_diets
         WHERE diet_slug = 'vegana' AND recipe_id = ANY($1::uuid[])`,
        [dishes.map(({ recipeId }) => recipeId)],
      );
      expect(rows).toEqual([{ n: dishes.length }]);
    } finally {
      await client.end();
    }
    await enter(page, a.email);
    const table = page.getByTestId('meal-table');
    await expect(table).toHaveAttribute('data-slot', mealSlot!);
    await expect(table.getByTestId('meal-table-state')).toContainText('não é orientação');
    // Choosing another dish replaces the plate (029/FR-013).
    await expect(table.getByTestId('next-dishes').getByRole('radio')).toHaveCount(dishes.length);
    const other = dishes[1]!;
    await table.getByTestId(`next-dish-${other.recipeId}`).click();
    await expect(table.getByRole('heading', { level: 2 })).toContainText(other.name.split(',')[0]!);
    await table.getByTestId('meal-table-eat').click();
    await expect(page.getByTestId(`strip-${mealSlot}`)).toHaveAttribute('data-state', 'logged');
    expect((await readDay(request, a.token)).entries.length).toBeGreaterThan(0);
    await undo(page).click();
    await expect(page.getByTestId(`strip-${mealSlot}`)).toHaveAttribute('data-state', 'free');
    expect((await readDay(request, a.token)).entries).toEqual([]);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

    test('029/AC-020.1 Semana opens on today, says what is free, and takes a dish by touch', async ({ page, request }) => {
      const a = await member(request, 'week-phone');
      const { today } = await readDay(request, a.token);
      await enter(page, a.email, '/nutricao/plano');
      await expect(page.getByTestId('plan-title')).toContainText('livre');
      const days = page.getByTestId('plan-week').locator('[data-testid^="plan-day-"]:visible');
      await expect(days.first()).toHaveAttribute('data-testid', `plan-day-${today}`);
      const dish = page.getByTestId('dish-tray').locator('[data-testid^="tray-dish-"]').first();
      await dish.tap();
      await expect(page.getByTestId('tray-held')).toBeVisible();
      await page.getByRole('tab', { name: 'Dia' }).click();
      await page.getByTestId('plan-place-supper').tap();
      await expect(page.getByTestId('plan-dish-supper')).toBeVisible();
      const { days: week } = await read<Plan>(request, a.token, 'plan');
      expect(week.flatMap(({ meals }) => meals)).toHaveLength(1);
      // Nothing on the page is wider than the phone.
      const width = () => page.evaluate(() => document.documentElement.scrollWidth);
      expect(await width()).toBeLessThanOrEqual(375);
      await page.goto('/nutricao');
      await expect(page.getByTestId('next-dishes')).toBeVisible();
      expect(await width()).toBeLessThanOrEqual(375);
    });
  });

  test('029/AC-021.1 a dish goes to a free space by keyboard, and by drag', async ({ page, request }) => {
    const a = await member(request, 'week-place');
    const { today } = await readDay(request, a.token);
    const day = shiftDay(today, 7);
    await enter(page, a.email, `/nutricao/plano?dia=${day}`);
    const energy = page.getByTestId(`plan-energy-${day}`);
    await expect(energy).toHaveText('—');
    const dish = page.getByTestId('dish-tray').locator('[data-testid^="tray-dish-"]').first();
    const top = async () => (await page.getByTestId(`plan-cell-${day}-lunch`).boundingBox())!.y;
    await dish.focus();
    const before = await top();
    await page.keyboard.press('Enter');
    await expect(dish).toHaveAttribute('aria-pressed', 'true');
    // The spaces stay where they are when a dish is picked up.
    expect(await top()).toBe(before);
    await page.getByTestId(`plan-cell-${day}-lunch`).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId(`plan-cell-${day}-lunch`)).toHaveAttribute('data-state', 'planned');
    const planned = (await read<Plan>(request, a.token, `plan?day=${day}`)).days
      .find(({ localDay }) => localDay === day)!;
    expect(planned.meals).toHaveLength(1);
    await expect(energy).toContainText(kcal(planned.planned.calories));
    await drag(page, dish, page.getByTestId(`plan-cell-${day}-dinner`));
    await expect(page.getByTestId(`plan-cell-${day}-dinner`)).toHaveAttribute('data-state', 'planned');
    await undo(page).click();
    await expect(page.getByTestId(`plan-cell-${day}-dinner`)).toHaveAttribute('data-state', 'free');
  });

  test('029/AC-032.2 a recipe with an avoided food waits for the member to decide', async ({ page, request }) => {
    const a = await member(request, 'avoid-recipe');
    const { today } = await readDay(request, a.token);
    const day = shiftDay(today, 7);
    const client = await db();
    try {
      const { rows } = await client.query<{ food_id: string }>(
        'SELECT food_id FROM catalog_recipe_items WHERE recipe_id = $1',
        [ids[0]],
      );
      await write(request, a.token, 'avoided', {
        foodId: rows[0]!.food_id, ownFoodId: null, avoided: true,
      });
    } finally {
      await client.end();
    }
    await enter(page, a.email, `/nutricao/plano?dia=${day}`);
    const cell = page.getByTestId(`plan-cell-${day}-breakfast`);
    await page.getByTestId('tray-search').fill('Prato breakfast 0');
    const hold = async () => {
      await page.getByTestId(`tray-dish-${ids[0]}`).focus();
      await page.keyboard.press('Enter');
      await cell.focus();
      await page.keyboard.press('Enter');
    };
    await hold();
    const asked = page.getByRole('dialog', { name: 'Este prato tem alimento que você evita' });
    await expect(asked).toContainText('Base');
    await asked.getByTestId('plan-avoided-other').click();
    await expect(asked).toHaveCount(0);
    await expect(cell).toHaveAttribute('data-state', 'free');
    await hold();
    await asked.getByTestId('plan-avoided-place').click();
    await expect(cell).toHaveAttribute('data-state', 'planned');
  });

  test('029/AC-023.1 and 029/AC-023.2 the free spaces are filled without an avoided food, and undone at once', async ({ page, request }) => {
    test.setTimeout(150_000);
    const [oat] = await seedFoods([{ namePt: unique('Aveia'), nutrients: { calories: 380 } }]);
    const a = await member(request, 'week-fill');
    const { today } = await readDay(request, a.token);
    await planMeal(request, a.token, today, 'supper', oat!, 40);
    const before = await read<Plan>(request, a.token, 'plan');
    await enter(page, a.email, '/nutricao/plano');
    const fill = page.getByTestId('plan-fill');
    await fill.click();
    await expect(page.getByText(/refeiç(ão|ões) preenchida/u)).toBeVisible();
    const filled = await read<Plan>(request, a.token, 'plan');
    contents(filled).forEach(({ localDay, meals }, index) => {
      if (localDay < today) {
        expect(meals).toEqual(contents(before)[index]!.meals);
      } else {
        expect(meals.length).toBe(6);
      }
    });
    const supper = (plan: Plan) => contents(plan)
      .find(({ localDay }) => localDay === today)!.meals.find(({ mealSlot }) => mealSlot === 'supper');
    expect(supper(filled)).toEqual(supper(before));
    // A dish does not repeat in one day.
    filled.days.forEach(({ meals }) => {
      const dishes = meals.flatMap(({ dish }) => dish?.name ?? []);
      expect(new Set(dishes).size).toBe(dishes.length);
    });
    await undo(page).click();
    await expect(page.getByText('Desfeito')).toBeVisible();
    expect(contents(await read<Plan>(request, a.token, 'plan'))).toEqual(contents(before));

    const foods = filled.days.flatMap(({ meals }) => meals)
      .filter(({ dish }) => dish !== null)
      .flatMap(({ items }) => items.flatMap(({ food }) => food?.foodId ?? []));
    const avoided = foods[0]!;
    await write(request, a.token, 'avoided', { foodId: avoided, ownFoodId: null, avoided: true });
    await fill.click();
    await expect(page.getByTestId('plan-week').locator('[data-state="planned"]').first()).toBeVisible();
    await expect.poll(async () => (
      (await read<Plan>(request, a.token, 'plan')).days.flatMap(({ meals }) => meals).length
    )).toBeGreaterThan(1);
    expect((await read<Plan>(request, a.token, 'plan')).days.flatMap(({ meals }) => meals)
      .flatMap(({ items }) => items.map(({ food }) => food?.foodId))).not.toContain(avoided);
  });
});
