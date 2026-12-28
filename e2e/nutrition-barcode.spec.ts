import { expect, test, type Page } from '@playwright/test';
import {
  api, bearer, db, member, openLogger, openNutrition, readDay, resetAttempts, signInMemberUi,
  type Member,
} from './nutrition-support';

// Spec 021, delivery 1, typing the code. Real screens, real API, real Postgres. The browser of
// this suite has no camera, so every test here also takes the path of AC-001.3.

const code = '7891000315507';

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function fillLabel(page: Page, name: string): Promise<void> {
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Porção do rótulo (g)').fill('40');
  await page.getByLabel('Calorias (kcal)').fill('160');
  await page.getByLabel('Proteína (g)').fill('12');
  await page.getByLabel('Carboidrato (g)').fill('16');
  await page.getByLabel('Gordura (g)').fill('6');
}

async function findCode(page: Page, text: string): Promise<void> {
  await page.getByTestId('barcode-open').click();
  await expect(page.getByTestId('barcode-no-camera')).toBeVisible();
  await page.getByTestId('barcode-text').fill(text);
  await page.getByTestId('barcode-find').click();
}

async function ownFoods(request: Parameters<typeof readDay>[0], who: Member) {
  const answer = await request.get(`${api}/v1/app/nutrition/shelf`, { headers: bearer(who.token) });
  expect(answer.status()).toBe(200);
  const shelf = await answer.json() as {
    ownFoods: { name: string; serving: { grams: number }; label: { barcode: string | null } }[];
  };
  return shelf.ownFoods;
}

const foodsPage = async (page: Page) => {
  await openNutrition(page);
  await page.getByRole('link', { name: 'Cozinha' }).click();
  await expect(page.getByTestId('own-food-new')).toBeVisible();
};

test('AC-001.1, AC-001.3, AC-002.1, AC-002.2 and AC-003.1 a typed code is kept, found, and private', async ({ page, request }) => {
  test.setTimeout(150_000);
  const name = `Barra código ${Date.now()}`;
  const a = await member(request, 'barcode');
  const b = await member(request, 'barcode-other');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await openLogger(page, 'lunch');
  await findCode(page, code);
  // A new code brings only itself.
  await expect(page.getByTestId('own-food-barcode')).toHaveValue(code);
  await expect(page.getByLabel('Nome')).toHaveValue('');
  await expect(page.getByLabel('Calorias (kcal)')).toHaveValue('');
  await fillLabel(page, name);
  await page.getByTestId('nutrition-own-food-save').click();
  await expect(page.getByLabel(`Quantidade de ${name}`)).toHaveValue('1');

  await page.reload();
  await openLogger(page, 'lunch');
  await findCode(page, code);
  const found = page.getByTestId('barcode-found');
  await expect(found).toContainText(name);
  await expect(found).toContainText('Porção de 40 g · 160 kcal');
  const today = await page.evaluate(() => new Date().toLocaleDateString('pt-BR'));
  await expect(found).toContainText(`Rótulo salvo em ${today}`);
  await page.getByTestId('barcode-use').click();
  await page.getByTestId('nutrition-log').click();
  await expect(page.getByTestId('meal-lunch')).toContainText('160 kcal');
  expect((await readDay(request, a.token)).entries).toHaveLength(1);

  // Editing opens the label as it was written, with its portion and its code.
  await page.getByRole('link', { name: 'Cozinha' }).click();
  await findCode(page, code);
  await page.getByRole('button', { name: 'O rótulo mudou' }).click();
  await expect(page.getByTestId('own-food-barcode')).toHaveValue(code);
  await expect(page.getByLabel('Porção do rótulo (g)')).toHaveValue('40');
  await expect(page.getByLabel('Calorias (kcal)')).toHaveValue('160');
  await page.getByTestId('own-food-barcode').fill('');
  await page.getByTestId('nutrition-own-food-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await ownFoods(request, a))[0]).toMatchObject({
    serving: { grams: 40 }, label: { barcode: null },
  });

  // Another account gets the empty form for a code that A holds.
  await page.getByTestId('barcode-open').click();
  await page.getByTestId('barcode-text').fill(code);
  await page.getByTestId('barcode-find').click();
  await fillLabel(page, `${name} 2`);
  await page.getByTestId('nutrition-own-food-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await page.goto('about:blank');
  await signInMemberUi(page, b.email);
  await foodsPage(page);
  await findCode(page, code);
  await expect(page.getByTestId('own-food-barcode')).toHaveValue(code);
  await expect(page.getByLabel('Nome')).toHaveValue('');
});

test('AC-001.2 a code with a wrong check digit is refused and nothing is saved', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'barcode-wrong');
  await signInMemberUi(page, a.email);
  await foodsPage(page);
  await findCode(page, '7891000315508');
  await expect(page.getByRole('alert')).toHaveText('Este código não confere. Veja os números embaixo das barras.');
  await page.keyboard.press('Escape');
  await page.getByTestId('own-food-new').click();
  await fillLabel(page, 'Código errado');
  await page.getByTestId('own-food-barcode').fill('7891000315508');
  const answer = page.waitForResponse((one) => one.url().endsWith('/own-foods') && one.request().method() === 'POST');
  await page.getByTestId('nutrition-own-food-save').click();
  expect((await answer).status()).toBe(400);
  await expect(page.getByRole('alert')).toHaveText('Este código não confere. Veja os números embaixo das barras.');
  expect(await ownFoods(request, a)).toHaveLength(0);
});

test('AC-003.2 and NFR-003 a code moves only after the member says so, on a phone', async ({ page, request }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 812 });
  const a = await member(request, 'barcode-move');
  const values = {
    calories: 160, protein: 12, carbohydrate: 16, fat: 6, fiber: null, sodium: null, calcium: null,
  };
  const first = await request.post(`${api}/v1/app/nutrition/own-foods`, {
    headers: bearer(a.token),
    data: {
      name: 'Primeira', brand: null, portionGrams: 40, values, barcode: '036000291452',
    },
  });
  expect(first.status()).toBe(201);
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/alimentos');
  await page.getByTestId('own-food-new').click();
  await fillLabel(page, 'Segunda');
  // The EAN-13 form of the same UPC-A code.
  await page.getByTestId('own-food-barcode').fill('0036000291452');
  await page.getByTestId('nutrition-own-food-save').click();
  await expect(page.getByTestId('barcode-taken')).toContainText('Este código já está em Primeira. Passar para Segunda?');
  expect(await ownFoods(request, a)).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByTestId('barcode-move').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const codes = (await ownFoods(request, a)).map(({ name, label }) => [name, label.barcode]);
  expect(codes.sort()).toEqual([['Primeira', null], ['Segunda', '0036000291452']]);
});

test('029/FR-005 an own food that was created, changed, or deleted goes back with its code', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'own-undo');
  const code13 = '4006381333931';
  const values = {
    calories: 160, protein: 12, carbohydrate: 16, fat: 6, fiber: null, sodium: null, calcium: null,
  };
  expect((await request.post(`${api}/v1/app/nutrition/own-foods`, {
    headers: bearer(a.token),
    data: {
      name: 'Primeira', brand: null, portionGrams: 40, values, barcode: code13,
    },
  })).status()).toBe(201);
  const before = await ownFoods(request, a);
  await signInMemberUi(page, a.email);
  await foodsPage(page);
  const undo = async () => {
    await page.getByRole('button', { name: 'Desfazer' }).click();
    // The notice of the undo before this one can still be on the screen.
    await expect(page.getByText('Desfeito').last()).toBeVisible();
  };

  // A new food that took the code: the food leaves, and the code returns to its first food.
  await page.getByTestId('own-food-new').click();
  await fillLabel(page, 'Segunda');
  await page.getByTestId('own-food-barcode').fill(code13);
  await page.getByTestId('nutrition-own-food-save').click();
  await page.getByTestId('barcode-move').click();
  await expect(page.getByText('Segunda salvo em Meus alimentos')).toBeVisible();
  expect(await ownFoods(request, a)).toHaveLength(2);
  await undo();
  // The word of the first undo can still be on the screen, so the server has the last one.
  await expect.poll(() => ownFoods(request, a)).toEqual(before);

  // A changed label returns with its values and its day.
  await page.getByRole('tab', { name: 'Meus' }).click();
  const row = page.getByTestId(/^nutrition-food-/u).filter({ hasText: 'Primeira' });
  const edit = async () => {
    await row.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Editar' }).click();
  };
  await edit();
  await page.getByLabel('Calorias (kcal)').fill('200');
  await page.getByTestId('nutrition-own-food-save').click();
  await expect(page.getByText('Primeira salvo em Meus alimentos')).toBeVisible();
  expect(await ownFoods(request, a)).not.toEqual(before);
  await undo();
  // The word of the first undo can still be on the screen, so the server has the last one.
  await expect.poll(() => ownFoods(request, a)).toEqual(before);

  // A deleted food leaves the screen at once and the server only when the time is over.
  const remove = async () => {
    await edit();
    await page.getByRole('button', { name: 'Excluir', exact: true }).click();
    await page.getByRole('button', { name: 'Confirmar exclusão' }).click();
    await expect(page.getByText('Primeira excluído')).toBeVisible();
    await expect(row).toHaveCount(0);
  };
  await remove();
  expect(await ownFoods(request, a)).toEqual(before);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(row).toBeVisible();

  // A refused deletion says so and shows the food again.
  await page.route('**/v1/app/nutrition/own-foods/*', (route) => route.abort());
  await remove();
  await expect(page.getByText('Primeira não foi excluído. Tente de novo.')).toBeVisible({ timeout: 15_000 });
  await expect(row).toBeVisible();
  await page.unroute('**/v1/app/nutrition/own-foods/*');
  await remove();
  await expect.poll(async () => (await ownFoods(request, a)).length, { timeout: 15_000 }).toBe(0);
});
