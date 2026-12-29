import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { nutritionBiSchema } from '../packages/contracts/src/backoffice';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { adminFoodListSchema, foodViewSchema } from '../packages/contracts/src/nutrition';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import confirmOfficeWrite from './office-write';
import { db } from './training-support';

// 009/T-056, FR-029, AC-029.6: real older BI completion cannot finish a newer food read.
test('009/AC-029.6 an older nutrition read keeps the current food refresh visible', async ({ page }) => {
  const name = `Alimento de leitura ${randomUUID()}`;
  const owner = await db();
  let foodId: string | null = null;
  let holdBi = false;
  let holdFoods = false;
  let releaseBi = () => {};
  let releaseFoods = () => {};
  let releaseCreate = () => {};
  let createArrived = () => {};
  let biArrived = () => {};
  let foodsArrived = () => {};
  const biGate = new Promise<void>((resolve) => { releaseBi = resolve; });
  const foodsGate = new Promise<void>((resolve) => { releaseFoods = resolve; });
  const createGate = new Promise<void>((resolve) => { releaseCreate = resolve; });
  const createArrival = new Promise<void>((resolve) => { createArrived = resolve; });
  const biArrival = new Promise<void>((resolve) => { biArrived = resolve; });
  const foodsArrival = new Promise<void>((resolve) => { foodsArrived = resolve; });
  try {
    await page.route('**/v1/admin/bi/nutrition', async (route) => {
      if (holdBi && route.request().method() === 'GET') {
        biArrived();
        await biGate;
      }
      await route.continue();
    });
    await page.route('**/v1/admin/nutrition/foods', async (route) => {
      if (route.request().method() === 'POST') {
        createArrived();
        await createGate;
      }
      if (holdFoods && route.request().method() === 'GET') {
        foodsArrived();
        await foodsGate;
      }
      await route.continue();
    });
    await page.goto(`${origins.backoffice}/entrar`);
    await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page).toHaveURL(/\/painel$/u);
    await page.goto(`${origins.backoffice}/nutricao/alimentos?uso=fora`);
    await expect(page.getByTestId('food-count')).toContainText(/de \d+ alimentos/u);
    await expect(page.getByTestId('load-bar')).toHaveCount(0);

    await page.getByRole('button', { name: 'Novo alimento', exact: true }).click();
    await page.getByTestId('create-name-pt').fill(name);
    await page.getByTestId('create-name-en').fill(name);
    await page.getByTestId('create-category').selectOption('Frutas');
    await page.getByTestId('create-serving-unit').selectOption('g');
    await page.getByTestId('create-serving-size').fill('100');
    await page.getByTestId('create-nutrient-calories').fill('17');
    await page.getByTestId('create-nutrient-protein').fill('1');
    await page.getByTestId('create-nutrient-carbohydrate').fill('1');
    await page.getByTestId('create-nutrient-fat').fill('1');
    const createdResponse = page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/v1/admin/nutrition/foods'
      && response.request().method() === 'POST' && response.status() === 201
    ));
    await page.getByTestId('create-submit').click();
    await confirmOfficeWrite(page);
    await createArrival;
    // The accepted write must refresh the current language, even with an older callback.
    const englishRead = page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/v1/admin/bi/nutrition' && response.status() === 200
    ));
    await page.getByTestId('language-switch').click();
    await (await englishRead).finished();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('load-bar')).toHaveCount(0);
    const portugueseRead = page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/v1/admin/bi/nutrition' && response.status() === 200
    ));
    await page.getByTestId('language-switch').click();
    await (await portugueseRead).finished();
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await expect(page.getByTestId('load-bar')).toHaveCount(0);
    holdBi = true;
    releaseCreate();
    const created = foodViewSchema.parse(await (await createdResponse).json());
    foodId = created.id;
    expect(created.namePt).toBe(name);
    const stored = await owner.query<{ name_pt: string }>('SELECT name_pt FROM foods WHERE id = $1', [foodId]);
    expect(stored.rows).toEqual([{ name_pt: name }]);
    await biArrival;
    const row = page.getByTestId(`food-row-${foodId}`);
    await expect(row).toContainText(name);

    holdFoods = true;
    await page.getByRole('link', { name: 'Limpar filtro', exact: true }).click();
    await foodsArrival;
    const bar = page.getByTestId('load-bar');
    await expect(bar).toHaveText('Carregando alimentos');
    await expect(row).toContainText(name);
    const olderResponse = page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/v1/admin/bi/nutrition'
      && response.status() === 200
    ));
    releaseBi();
    const older = await olderResponse;
    const bi = nutritionBiSchema.parse(await older.json());
    expect(bi.foods.some((food) => food.id === foodId)).toBe(false);
    await older.finished();
    // A real input/row update after the old response lets its queued React work commit.
    await page.getByLabel('Buscar', { exact: true }).fill(name);
    await expect(row).toContainText(name);
    await expect(bar).toHaveText('Carregando alimentos');
    await expect(page.getByTestId('desk-skeleton')).toHaveCount(0);
    const currentResponse = page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/v1/admin/nutrition/foods'
      && response.request().method() === 'GET' && response.status() === 200
    ));
    releaseFoods();
    const current = adminFoodListSchema.parse(await (await currentResponse).json());
    expect(current.foods.find((food) => food.id === foodId)?.namePt).toBe(name);
    await expect(bar).toHaveCount(0);
    await expect(row).toContainText(name);
    await expect(page.getByTestId('nutrition-admin-error')).toHaveCount(0);
  } finally {
    releaseBi();
    releaseFoods();
    releaseCreate();
    await page.unrouteAll({ behavior: 'wait' });
    if (foodId) {
      const removed = await owner.query('DELETE FROM foods WHERE id = $1 AND name_pt = $2 RETURNING id', [foodId, name]);
      expect(removed.rows).toEqual([{ id: foodId }]);
    }
    await owner.end();
  }
});
