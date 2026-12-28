import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  api, bearer, db, logInto, member, openLogger, openNutrition, pickFood, readDay, resetAttempts,
  seedFood, seedFoods, shiftDay, signInMemberUi,
} from './nutrition-support';
import choose from './choice';

// Spec 014, delivery 2, foods, recipes, and household measures. Real screens, API, and Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function openFoods(page: Page): Promise<void> {
  await page.getByTestId('nutrition-nav-alimentos').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cozinha' })).toBeVisible();
  await page.getByRole('tab', { name: 'Catálogo' }).click();
}

async function findFood(page: Page, id: string, name: string): Promise<void> {
  await page.getByTestId('foods-search').fill(name);
  await expect(page.getByTestId(`nutrition-food-${id}`)).toBeVisible();
}

/** A food with a published measure, as the import and the migration leave it. */
async function measuredFood(name: string, label: string, grams: number): Promise<string> {
  const client = await db();
  try {
    const sourceId = randomUUID();
    const id = await seedFood(client, {
      namePt: name, sourceId, nutrients: { calories: 128, protein: 2.5, sodium: 1 },
    });
    await client.query(
      `INSERT INTO published_measures (source_id, label, grams, source, page)
       VALUES ($1, $2, $3, 'IBGE, tabela de medidas', 35)`,
      [sourceId, label, grams],
    );
    return id;
  } finally {
    await client.end();
  }
}

test('AC-045.1 and AC-045.2 a recipe is logged by portion and edited without touching the past', async ({ page, request }) => {
  test.setTimeout(180_000);
  const tag = Date.now();
  const names = [`Banana ${tag}`, `Aveia ${tag}`];
  const ids = await seedFoods([
    { namePt: names[0]!, nutrients: { calories: 100 } },
    { namePt: names[1]!, nutrients: { calories: 400 } },
  ]);
  const a = await member(request, 'recipe');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openFoods(page);
  await page.getByTestId('recipe-new').click();
  await page.getByLabel('Nome da receita').fill('Panqueca');
  await page.getByLabel('Rende quantas porções').fill('4');
  await pickFood(page, ids[0]!, names[0]!);
  await page.getByLabel(`Quantidade de ${names[0]}`).fill('400');
  await pickFood(page, ids[1]!, names[1]!);
  await page.getByLabel(`Quantidade de ${names[1]}`).fill('200');
  await expect(page.getByTestId('recipe-portion')).toHaveText('300 kcal por porção');
  await page.getByTestId('recipe-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await expect(page.getByTestId(/^recipe-[0-9a-f]{8}-/u)).toContainText('Rende 4 porções');

  const logOne = async (slot: string) => {
    await page.getByTestId('nutrition-nav-hoje').click();
    await openLogger(page, slot);
    await page.getByRole('dialog').getByRole('tab', { name: 'Refeições' }).click();
    await page.getByRole('listitem').filter({ hasText: 'Panqueca' }).getByRole('button', { name: 'Usar' }).click();
    await page.getByTestId('nutrition-log').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await logOne('breakfast');
  const first = (await readDay(request, a.token)).entries;
  expect(first.map(({ grams }) => grams).sort()).toEqual([100, 50]);

  await openFoods(page);
  await page.getByRole('tab', { name: 'Receitas' }).click();
  await page.getByRole('button', { name: 'Editar Panqueca' }).click();
  await page.getByLabel('Rende quantas porções').fill('2');
  await page.getByTestId('recipe-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await logOne('dinner');
  const { entries } = await readDay(request, a.token);
  expect(entries.filter(({ mealSlot }) => mealSlot === 'breakfast').map(({ grams }) => grams).sort())
    .toEqual([100, 50]);
  expect(entries.filter(({ mealSlot }) => mealSlot === 'dinner').map(({ grams }) => grams).sort())
    .toEqual([100, 200]);
});

test('AC-046.1 and AC-046.3 foods are compared by their own portion, and no data is not zero', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const names = [`Arroz ${tag}`, `Ovo ${tag}`];
  const rice = await measuredFood(names[0]!, 'colher de sopa', 25);
  const [egg] = await seedFoods([{
    namePt: names[1]!, servingUnit: 'unit', servingSizeGrams: 50, nutrients: { calories: 140, protein: 13, sodium: 70 },
  }]);
  const a = await member(request, 'compare');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openFoods(page);
  await findFood(page, rice, names[0]!);
  await page.getByTestId(`food-compare-${rice}`).click();
  await findFood(page, egg!, names[1]!);
  await page.getByTestId(`food-compare-${egg}`).click();
  await page.getByTestId('compare-open').click();
  const energy = page.getByTestId('compare-calories').getByRole('cell');
  await expect(energy).toHaveText(['128 kcal', '140 kcal']);
  await page.getByTestId('compare-by-portion').click();
  await expect(energy).toHaveText(['32 kcal', '70 kcal']);
  await page.keyboard.press('Escape');

  await page.getByTestId(`nutrition-food-${egg}`).click();
  await expect(page.getByTestId('food-sheet-sodium')).toContainText('70,0 mg');
  await expect(page.getByTestId('food-sheet-fiber')).toContainText('sem dado');
  await expect(page.getByTestId('food-sheet-vitaminC')).toContainText('sem dado');
});

test('AC-046.2 a food to avoid is flagged in the logger and can still be logged', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Camarão ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 100 } }]);
  const a = await member(request, 'avoid');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openFoods(page);
  await findFood(page, foodId!, name);
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  await page.getByTestId('food-avoid').click();
  await expect(page.getByTestId('food-avoid')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Evitar' }).click();
  await expect(page.getByTestId('allergen-notice')).toContainText('não informa alergênicos');
  await expect(page.getByTestId(`nutrition-food-${foodId}`)).toBeVisible();

  await page.getByTestId('nutrition-nav-hoje').click();
  await openLogger(page, 'lunch');
  await page.getByTestId('nutrition-food-search').fill(name);
  await expect(page.getByTestId(`nutrition-food-${foodId}`)).toContainText('Evitar');
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-lunch')).toContainText(name);
});

test('AC-047.1 four published tablespoons are 100 g, and the sheet names the source', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Arroz cozido ${Date.now()}`;
  const foodId = await measuredFood(name, 'colher de sopa', 25);
  const a = await member(request, 'spoon');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await pickFood(page, foodId, name);
  await choose(page.getByLabel(`Unidade de ${name}`), { label: 'colher de sopa (25 g)' });
  await page.getByLabel(`Quantidade de ${name}`).fill('4');
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-lunch')).toContainText('128 kcal');
  expect((await readDay(request, a.token)).entries[0]!.grams).toBe(100);

  await openFoods(page);
  await findFood(page, foodId, name);
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  await expect(page.getByTestId('measure-source')).toContainText('IBGE');
});

test('AC-047.2 a member counts with their own measure, which nobody else sees', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Granola ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 400 } }]);
  const a = await member(request, 'measure');
  const b = await member(request, 'measure-other');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openFoods(page);
  await findFood(page, foodId!, name);
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  await page.getByLabel('Minha medida').fill('pote azul');
  await page.getByLabel('Gramas').fill('35');
  await page.getByTestId('measure-add').click();
  await expect(page.getByRole('button', { name: 'Excluir pote azul' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('nutrition-nav-hoje').click();
  await openLogger(page, 'breakfast');
  await pickFood(page, foodId!, name);
  await choose(page.getByLabel(`Unidade de ${name}`), { label: 'pote azul (35 g)' });
  await page.getByLabel(`Quantidade de ${name}`).fill('2');
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-breakfast')).toContainText('280 kcal');
  expect((await readDay(request, a.token)).entries[0]!.grams).toBe(70);
  const other = await request.get(`${api}/v1/app/nutrition/shelf`, { headers: bearer(b.token) });
  expect(JSON.stringify(await other.json())).not.toContain('pote azul');
});

test('029/FR-005 a measure and a food to avoid go back from the sheet of the food', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Farofa ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 400 } }]);
  const a = await member(request, 'sheet-undo');
  const shelf = async () => {
    const answer = await request.get(`${api}/v1/app/nutrition/shelf`, { headers: bearer(a.token) });
    const { measures, avoided } = await answer.json() as {
      measures: { id: string | null; label: string; grams: number }[]; avoided: { name: string }[];
    };
    return {
      measures: measures.filter(({ id }) => id !== null).map(({ label, grams }) => [label, grams]),
      avoided: avoided.map((food) => food.name),
    };
  };
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openFoods(page);
  await findFood(page, foodId!, name);
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  const undo = page.getByRole('button', { name: 'Desfazer' });
  const drop = page.getByRole('button', { name: 'Excluir pote azul' });
  const add = async () => {
    await page.getByLabel('Minha medida').fill('pote azul');
    await page.getByLabel('Gramas').fill('35');
    await page.getByTestId('measure-add').click();
    await expect(drop).toBeVisible();
  };
  await add();
  await undo.click();
  await expect(drop).toHaveCount(0);
  await expect.poll(shelf).toEqual({ measures: [], avoided: [] });
  await add();
  await drop.click();
  await expect(page.getByText('pote azul excluída')).toBeVisible();
  await undo.last().click();
  await expect(drop).toBeVisible();
  await page.getByTestId('food-avoid').click();
  await expect(page.getByText(`${name} entrou nos alimentos a evitar`)).toBeVisible();
  await undo.last().click();
  await expect(page.getByTestId('food-avoid')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(shelf).toEqual({ measures: [['pote azul', 35]], avoided: [] });
});

test('AC-048.1 recipes, foods to avoid, and own measures are exported and deleted', async ({ request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{ namePt: `Exporta ${Date.now()}`, nutrients: { calories: 100 } }]);
  const a = await member(request, 'foods-export');
  const root = `${api}/v1/app/nutrition`;
  const headers = bearer(a.token);
  const ref = { foodId, ownFoodId: null };
  const { today } = await readDay(request, a.token);
  expect(await logInto(request, a.token, shiftDay(today, -1), 'lunch', [{ foodId: foodId!, grams: 10 }])).toBe(201);
  expect((await request.put(`${root}/avoided`, { headers, data: { ...ref, avoided: true } })).status()).toBe(204);
  expect((await request.post(`${root}/measures`, { headers, data: { ...ref, label: 'pote', grams: 35 } })).status()).toBe(201);
  expect((await request.post(`${root}/saved-meals`, {
    headers, data: { name: 'Bolo', yieldPortions: 8, items: [{ ...ref, grams: 400 }] },
  })).status()).toBe(201);
  const full = await (await request.get(`${root}/export`, { headers })).json();
  expect(full).toMatchObject({
    avoided: [ref], measures: [{ label: 'pote', grams: 35 }], savedMeals: [{ name: 'Bolo', yieldPortions: 8 }],
  });
  expect((await request.delete(`${root}/data`, { headers })).status()).toBe(204);
  expect(await (await request.get(`${root}/export`, { headers })).json())
    .toMatchObject({ avoided: [], measures: [], savedMeals: [] });
});

test('NFR-002 at 375 px the foods screen and the comparison have no side scroll', async ({ page, request }) => {
  test.setTimeout(120_000);
  const tag = Date.now();
  const names = [`Alimento com nome bem comprido ${tag}`, `Outro ${tag}`];
  const ids = await seedFoods(names.map((namePt) => ({ namePt, nutrients: { calories: 100 } })));
  const a = await member(request, 'foods-phone');
  await page.setViewportSize({ width: 375, height: 812 });
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/alimentos?parte=catalogo');
  await findFood(page, ids[0]!, names[0]!);
  await page.getByTestId(`food-compare-${ids[0]}`).click();
  await findFood(page, ids[1]!, names[1]!);
  await page.getByTestId(`food-compare-${ids[1]}`).click();
  const overflow = () => page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ));
  expect(await overflow()).toBe(0);
  await page.getByTestId('compare-open').click();
  await expect(page.getByTestId('food-compare')).toBeVisible();
  expect(await overflow()).toBe(0);
});

test('a group without a match says which group was searched', async ({ page, request }) => {
  const a = await member(request, 'emptygroup');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openFoods(page);
  await page.getByRole('button', { name: 'Suplementos' }).click();
  const nonsense = `zz${randomUUID()}`;
  await page.getByTestId('foods-search').fill(nonsense);
  await expect(page.getByText(`Nenhum alimento encontrado para “${nonsense}” em Suplementos.`)).toBeVisible();
});
