import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Locator, type Page,
} from '@playwright/test';
import {
  api, bearer, db, holdRecipeCatalog, logInto, logWeight, member, openNutrition, readDay,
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
  await page.getByTestId('water-add-200').click();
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
  const [oat] = await seedFoods([{ namePt: unique('Aveia'), nutrients: { calories: 380 } }]);
  const a = await member(request, 'now-past');
  const { today } = await readDay(request, a.token);
  const past = shiftDay(today, -1);
  expect(await logInto(request, a.token, today, 'breakfast', [{ foodId: oat!, grams: 10 }])).toBe(201);
  await enter(page, a.email);
  await page.getByTestId('day-previous').click();
  await expect(page.getByTestId(`week-${past}`)).toHaveAttribute('aria-current', 'date');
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
  // Vitamins and minerals say what part of the day they are (029/T-035).
  await expect(page.getByTestId('micro-share-iron')).toContainText('da referência do dia');
  await page.getByTestId('water-add-300').click();
  await expect(page.getByTestId('strip-water')).toContainText('300 ml');
  await undo(page).click();
  await expect(page.getByTestId('strip-water')).toContainText('0 ml');
  expect(await water()).toBe(0);
  await page.getByTestId('water-add-500').click();
  await expect(page.getByTestId('strip-water')).toContainText('500 ml');
  await page.getByTestId('water-undo').click();
  await expect(page.getByTestId('water-total')).toHaveText(/^0 ml/u);
  // The notice of the first write may still be there, and its Desfazer is not this one.
  await expect(page.getByText('Último registro de água removido')).toBeVisible();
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
  await expect(page.getByTestId('plan-against')).toContainText('600');
  await expect(page.getByTestId('plan-ahead')).toContainText('160 kcal');
  await expect(page.getByTestId(`plan-cell-${today}-breakfast`)).toHaveAttribute('data-state', 'logged');
  await expect(page.getByTestId(`shopping-${bean}`)).toContainText('80 g');
  await expect(page.getByTestId(`shopping-${rice}`)).toHaveCount(0);
});

/** Dishes of this suite: for each occasion, one more than its meals need without repeating. */
const ways = [
  ['breakfast', 3], ['snack', 5], ['meal', 4],
] as const;

test.describe('with dishes in the catalog', () => {
  let release: () => Promise<void> = () => Promise.resolve();
  let ids: string[] = [];

  test.beforeAll(async () => {
    // The suite of the diets may hold the catalog for some minutes.
    test.setTimeout(600_000);
    release = await holdRecipeCatalog();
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
    await dish.focus();
    await page.keyboard.press('Enter');
    await expect(dish).toHaveAttribute('aria-pressed', 'true');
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
