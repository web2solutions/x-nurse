import { expect, test } from '@playwright/test';
import {
  db, logInto, member, openLogger, openNutrition, pickFood, readDay, resetAttempts, seedFoods,
  shiftDay, signInMemberUi,
} from './nutrition-support';
import choose from './choice';

// Spec 014, delivery 1, the logger. Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-001.1 and AC-002.1 three foods go into Almoço at 12:40 in one step', async ({ page, request }) => {
  test.setTimeout(120_000);
  const tag = Date.now();
  const names = [`Arroz ${tag}`, `Feijão ${tag}`, `Frango ${tag}`];
  const ids = await seedFoods(names.map((namePt, index) => (
    { namePt, nutrients: { calories: 100 * (index + 1), protein: 10 } }
  )));
  const a = await member(request, 'three');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await page.getByTestId('nutrition-time').fill('12:40');
  await names.reduce<Promise<void>>(async (chain, name, index) => {
    await chain;
    await pickFood(page, ids[index]!, name);
  }, Promise.resolve());
  await expect(page.getByTestId('nutrition-preview')).toContainText('Depois de salvar: 600 kcal');
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const meal = page.getByTestId('meal-lunch');
  await expect(meal.getByTestId(/^diary-entry-/u)).toHaveCount(3);
  await expect(meal.getByTestId(/^diary-entry-/u).first()).toContainText('12:40');
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('600');
  expect((await readDay(request, a.token)).entries.map((entry) => entry.mealSlot)).toEqual(['lunch', 'lunch', 'lunch']);
});

test('AC-002.2 one refused food keeps every food out and is named on the screen', async ({ page, request }) => {
  test.setTimeout(120_000);
  const tag = Date.now();
  const names = [`Bom ${tag}`, `Outro ${tag}`, `Saiu ${tag}`];
  const ids = await seedFoods(names.map((namePt) => ({ namePt, nutrients: { calories: 100 } })));
  const a = await member(request, 'atomic');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'dinner');
  await names.reduce<Promise<void>>(async (chain, name, index) => {
    await chain;
    await pickFood(page, ids[index]!, name);
  }, Promise.resolve());
  const client = await db();
  try {
    await client.query('UPDATE foods SET retired = true WHERE id = $1', [ids[2]]);
  } finally {
    await client.end();
  }
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('nutrition-log-error')).toContainText(names[2]!);
  expect((await readDay(request, a.token)).entries).toHaveLength(0);
  // The other two are still there to be saved.
  await page.getByRole('button', { name: `Tirar ${names[2]}` }).click();
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-dinner').getByTestId(/^diary-entry-/u)).toHaveCount(2);
});

test('AC-003.1 a lunch logged with yesterday open belongs to yesterday', async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Ontem ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 300 } }]);
  const a = await member(request, 'yesterday');
  const { today } = await readDay(request, a.token);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('day-previous').click();
  await expect(page).toHaveURL(new RegExp(`dia=${shiftDay(today, -1)}$`, 'u'));
  await expect(page.getByTestId('nutrition-day-title')).not.toHaveText('Hoje');
  await openLogger(page, 'lunch');
  await pickFood(page, foodId!, name);
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-lunch')).toContainText(name);
  await page.getByTestId('day-today').click();
  await expect(page.getByTestId('nutrition-day-title')).toHaveText('Hoje');
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('0');
  expect((await readDay(request, a.token, shiftDay(today, -1))).entries).toHaveLength(1);
});

test('AC-010.1 a saved meal loads on another day with its grams', async ({ page, request }) => {
  test.setTimeout(120_000);
  const ids = await seedFoods([
    { namePt: 'Iogurte e2e salvo', nutrients: { calories: 60 } },
    { namePt: 'Granola e2e salva', nutrients: { calories: 400 } },
  ]);
  const a = await member(request, 'saved');
  const { today } = await readDay(request, a.token);
  await logInto(request, a.token, today, 'breakfast', [
    { foodId: ids[0]!, grams: 170 }, { foodId: ids[1]!, grams: 35 },
  ]);
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Refeições' }).click();
  await page.getByTestId('meal-save-breakfast').click();
  await page.getByLabel('Nome da refeição').fill('Manhã corrida');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByTestId('day-previous').click();
  await expect(page.getByTestId('nutrition-day-title')).not.toHaveText('Hoje');
  await openLogger(page, 'breakfast');
  await page.getByRole('dialog').getByRole('tab', { name: 'Refeições' }).click();
  await page.getByRole('listitem').filter({ hasText: 'Manhã corrida' }).getByRole('button', { name: 'Usar' }).click();
  await expect(page.getByTestId(`nutrition-item-${ids[0]}`).getByTestId('nutrition-quantity')).toHaveValue('170');
  await expect(page.getByTestId(`nutrition-item-${ids[1]}`).getByTestId('nutrition-quantity')).toHaveValue('35');
});

test('AC-011.1 and AC-011.2 the search ignores accents and a favorite stays under Favoritos', async ({ page, request }) => {
  test.setTimeout(120_000);
  const tag = Date.now();
  const [foodId] = await seedFoods([{ namePt: `Açaí ${tag}`, nutrients: { calories: 60 } }]);
  const a = await member(request, 'favorite');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await page.getByTestId('nutrition-food-search').fill(`acai ${tag}`);
  const star = page.getByTestId(`nutrition-favorite-${foodId}`);
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openLogger(page, 'lunch');
  await page.getByRole('tab', { name: 'Favoritos' }).click();
  await expect(page.getByTestId(`nutrition-food-${foodId}`)).toContainText(`Açaí ${tag}`);
});

test('AC-012.1 and AC-012.2 a food from a label is logged by its owner and unknown to others', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Whey rótulo ${Date.now()}`;
  const a = await member(request, 'own');
  const b = await member(request, 'own-other');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'morning-snack');
  await page.getByRole('tab', { name: 'Meus' }).click();
  await page.getByTestId('nutrition-own-food-new').click();
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Porção do rótulo (g)').fill('30');
  await page.getByLabel('Calorias (kcal)').fill('120');
  await page.getByLabel('Proteína (g)').fill('24');
  await page.getByLabel('Carboidrato (g)').fill('3');
  await page.getByLabel('Gordura (g)').fill('1');
  await page.getByTestId('nutrition-own-food-save').click();
  // A label portion is the default unit; the member switches to grams.
  await expect(page.getByLabel(`Quantidade de ${name}`)).toHaveValue('1');
  await choose(page.getByLabel(`Unidade de ${name}`), 'g');
  await expect(page.getByLabel(`Quantidade de ${name}`)).toHaveValue('30');
  await page.getByLabel(`Quantidade de ${name}`).fill('60');
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-morning-snack')).toContainText('240 kcal');
  const [entry] = (await readDay(request, a.token)).entries;
  expect(entry!.nutrients.calories).toBeCloseTo(240, 1);
  expect(entry!.nutrients.protein).toBeCloseTo(48, 1);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  // Signing in again returns to the last screen; a fresh entry starts at Hoje.
  await page.goto('about:blank');
  await signInMemberUi(page, b.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await page.getByTestId('nutrition-food-search').fill(name);
  await expect(page.getByTestId('nutrition-food-search-empty')).toBeVisible();
});

test('NFR-002 a meal is logged with the keyboard alone, and unsaved foods are not lost', async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Teclado ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 200 } }]);
  const a = await member(request, 'keyboard');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-totals')).toBeVisible();
  await page.keyboard.press('r');
  await expect(page.getByTestId('nutrition-food-search')).toBeFocused();
  await page.keyboard.type(name);
  await expect(page.getByTestId(`nutrition-food-${foodId}`)).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('nutrition-quantity')).toBeFocused();
  await page.keyboard.type('150');
  await page.keyboard.press('Escape');
  await expect(page.getByText('1 alimento sem salvar.')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('300');
});

test('NFR-002 at 375 px the member reviews the foods and saves without side scroll', async ({ page, request }) => {
  test.setTimeout(120_000);
  const name = `Celular ${Date.now()}`;
  const [foodId] = await seedFoods([{ namePt: name, nutrients: { calories: 200 } }]);
  const a = await member(request, 'phone');
  await page.setViewportSize({ width: 375, height: 812 });
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao');
  await page.getByTestId('nutrition-start-mobile').click();
  await page.getByTestId('nutrition-food-search').fill(name);
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  await page.getByTestId('nutrition-review').click();
  await expect(page.getByTestId('nutrition-quantity')).toBeVisible();
  await page.getByTestId('nutrition-log').click();
  await page.getByRole('tab', { name: 'Dia' }).click();
  await expect(page.getByTestId('nutrition-calories')).toHaveText('200');
  const overflow = await page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ));
  expect(overflow).toBe(0);
});
