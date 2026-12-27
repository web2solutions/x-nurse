import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  api, bearer, db, foodSnapshotFile, holdRecipeCatalog, importFoods, member, openNutrition,
  resetAttempts, seedFoods, signInMemberUi, withFoodCatalogWrite,
} from './nutrition-support';

// Spec 029, D5: the foods at home and the dishes they open. Real screen, real API, real Postgres.

type Row = { namePt: string };
type Recipe = { name: string; items: Row[] };

const file = (name: string): string => (
  fileURLToPath(new URL(`../tools/seed/data/${name}.json`, import.meta.url))
);
const json = <T>(name: string): T => JSON.parse(readFileSync(file(name), 'utf8')) as T;
const { recipes } = json<{ recipes: Recipe[] }>('diet-recipes');

const omelet = 'Omelete de queijo minas e tomate';

let release: (() => Promise<void>) | undefined;

test.beforeAll(async () => {
  // Another suite may still have its own recipes in the catalog.
  test.setTimeout(600_000);
  release = await holdRecipeCatalog();
  const names = new Set(recipes.flatMap(({ items }) => items.map(({ namePt }) => namePt)));
  const rows = [...json<Row[]>('foods'), ...json<Row[]>('keto-foods')]
    .filter(({ namePt }) => names.has(namePt));
  await withFoodCatalogWrite(() => {
    expect(importFoods(foodSnapshotFile(rows))).toContain(`"upserts":${rows.length}`);
    const { stdout, stderr } = spawnSync(
      process.execPath,
      new EngineeringProcess().cliArguments('packages/adapters/src/diet-catalog-cli.ts', [
        file('diets'), file('diet-recipes'), file('diet-menus'),
      ]),
      { env: process.env, stdio: 'pipe', encoding: 'utf8' },
    );
    expect(`${stdout}${stderr}`).toContain(`"recipes":${recipes.length}`);
  });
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

const pantry = (page: Page, name: string) => (
  page.locator('[data-testid^="pantry-"][aria-pressed]').filter({
    has: page.getByText(name, { exact: true }),
  })
);
const dish = (page: Page, name: string) => (
  page.getByTestId(/^kitchen-dish-/u).filter({ has: page.getByRole('heading', { name, exact: true }) })
);

async function openKitchen(page: Page, email: string): Promise<void> {
  await signInMemberUi(page, email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByRole('tab', { name: 'Em casa' }).click();
  await expect(page.getByTestId('kitchen-answer')).toBeVisible();
}

async function atHome(request: APIRequestContext, token: string): Promise<string[]> {
  const answer = await request.get(`${api}/v1/app/nutrition/home-foods`, { headers: bearer(token) });
  expect(answer.status()).toBe(200);
  const { foods } = await answer.json() as { foods: { name: string }[] };
  return foods.map(({ name }) => name).sort();
}

/** Finds a food of the pantry by its name and marks it. */
async function have(page: Page, name: string): Promise<void> {
  await page.getByTestId('pantry-search').fill(name);
  await pantry(page, name).click();
  await expect(pantry(page, name)).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('pantry-search').fill('');
}

test('029/AC-030.1 the last missing food puts the dish first, and it stays after a reload', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'kitchen');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-alimentos').click();
  await page.getByTestId('kitchen-line').click();
  await expect(page.getByRole('tab', { name: 'Em casa' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('kitchen-answer')).toHaveText('O que você tem em casa?');
  await have(page, 'Ovo de Galinha');
  await have(page, 'Queijo minas frescal');
  await have(page, 'Azeite de Oliva');

  const eggs = dish(page, omelet);
  await expect(eggs.getByTestId('kitchen-lacks')).toContainText('Falta Tomate');
  await expect(eggs.getByTestId('kitchen-lacks')).toContainText('3 de 4');
  await eggs.getByRole('button', { name: 'Tenho Tomate' }).click();
  await expect(eggs.getByTestId('kitchen-lacks')).toContainText('Não falta nada');
  await expect(page.getByTestId(/^kitchen-dish-/u).first()).toContainText(omelet);
  await expect(page.getByTestId('kitchen-answer')).toHaveText('Dá para fazer 1 prato agora');
  await expect(pantry(page, 'Tomate')).toHaveAttribute('aria-pressed', 'true');
  expect(await atHome(request, a.token))
    .toEqual(['Azeite de Oliva', 'Ovo de Galinha', 'Queijo minas frescal', 'Tomate']);

  await page.reload();
  await expect(page.getByTestId('kitchen-line')).toContainText('Dá para fazer 1 prato agora');
  await page.getByTestId('kitchen-line').click();
  await expect(page.getByTestId('pantry-count')).toHaveText('4 alimentos');
  await dish(page, omelet).getByRole('link', { name: omelet }).click();
  await expect(page).toHaveURL(/\/nutricao\/receitas\//u);
});

test('029/FR-005 029/FR-030 an undo takes back one food, and a refused mark goes back', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'kitchen-undo');
  await openKitchen(page, a.email);
  await pantry(page, 'Tomate').click();
  await expect(page.getByText('Tomate entrou na despensa')).toBeVisible();
  await pantry(page, 'Cebola').click();
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(pantry(page, 'Cebola')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => atHome(request, a.token)).toEqual(['Tomate']);

  await page.route('**/v1/app/nutrition/home-foods', (route) => (
    route.request().method() === 'PUT' ? route.abort() : route.continue()
  ));
  await pantry(page, 'Banana').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(pantry(page, 'Banana')).toHaveAttribute('aria-pressed', 'false');
  await expect(pantry(page, 'Tomate')).toHaveAttribute('aria-pressed', 'true');
  await page.unroute('**/v1/app/nutrition/home-foods');
  // A mark made while the read after another one is still on its way keeps both.
  await page.route('**/v1/app/nutrition/home-foods', async (route) => {
    if (route.request().method() === 'GET') {
      await new Promise((resolve) => { setTimeout(resolve, 1500); });
    }
    await route.continue();
  });
  const saved = () => page.waitForResponse((one) => (
    one.url().endsWith('/home-foods') && one.request().method() === 'PUT'
  ));
  const [first] = await Promise.all([saved(), pantry(page, 'Morango').click()]);
  await first.finished();
  await page.waitForTimeout(200);
  await Promise.all([saved(), pantry(page, 'Cenoura').click()]);
  await expect.poll(() => atHome(request, a.token)).toEqual(['Cenoura', 'Morango', 'Tomate']);
  await page.unrouteAll({ behavior: 'wait' });
  await pantry(page, 'Morango').click();
  await pantry(page, 'Cenoura').click();
  await expect.poll(() => atHome(request, a.token)).toEqual(['Tomate']);
  // Three quick marks are three foods, whatever the order of the answers.
  await pantry(page, 'Banana').click();
  await pantry(page, 'Abacate').click();
  await pantry(page, 'Tomate').click();
  await expect.poll(() => atHome(request, a.token)).toEqual(['Abacate', 'Banana']);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('029/FR-030 a saved meal and any food of the catalog count, and an avoided food takes its dishes out', async ({ page, request }) => {
  test.setTimeout(150_000);
  const tag = Date.now();
  const a = await member(request, 'kitchen-own');
  const names = [`Cuscuz da casa ${tag}`, `Pimenta da casa ${tag}`];
  const [couscous] = await seedFoods(names.map((namePt) => (
    { namePt, nutrients: { calories: 100 } }
  )));
  const headers = bearer(a.token);
  const ref = (foodId: string | undefined) => ({ foodId, ownFoodId: null });
  expect((await request.post(`${api}/v1/app/nutrition/saved-meals`, {
    headers,
    data: { name: `Marmita ${tag}`, yieldPortions: 2, items: [{ ...ref(couscous), grams: 200 }] },
  })).status()).toBe(201);
  await openKitchen(page, a.email);
  await have(page, names[1]!);
  await expect(page.getByTestId('kitchen-answer')).toHaveText(`Falta só ${names[0]} para Marmita ${tag}`);
  const meal = dish(page, `Marmita ${tag}`);
  await expect(meal).toContainText('Sua receita');
  await meal.getByRole('button', { name: `Tenho ${names[0]}` }).click();
  await expect(meal.getByTestId('kitchen-lacks')).toContainText('Não falta nada');
  await meal.getByRole('button', { name: `Marmita ${tag}` }).click();
  await expect(page.getByRole('dialog', { name: `Editar Marmita ${tag}` })).toBeVisible();
  await page.keyboard.press('Escape');
  expect((await request.put(`${api}/v1/app/nutrition/avoided`, {
    headers, data: { ...ref(couscous), avoided: true },
  })).status()).toBe(204);
  await page.reload();
  await page.getByRole('tab', { name: 'Em casa' }).click();
  await expect(page.getByTestId('kitchen-dishes').getByRole('heading', { level: 4 }).first()).toBeVisible();
  await expect(meal).toHaveCount(0);
});

test('029/FR-030 the dishes follow the active diet, and one button shows every diet', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'kitchen-diet');
  expect((await request.put(`${api}/v1/app/nutrition/diets/choice`, {
    headers: bearer(a.token), data: { dietSlug: 'vegana', fastingWindow: null },
  })).status()).toBe(200);
  await openKitchen(page, a.email);
  const dishes = page.getByTestId('kitchen-dishes');
  await expect(dishes).toContainText('Pratos da sua dieta: Vegana.');
  const shown = page.getByText(/^Mostrando \d+ de \d+ pratos$/u);
  const of = async () => Number(/de (\d+)/u.exec(await shown.innerText())?.[1]);
  const vegan = await of();
  expect(vegan).toBeLessThan(recipes.length);
  await page.getByTestId('kitchen-diet').click();
  await expect.poll(of).toBe(recipes.length);
  await expect(page.getByTestId(/^kitchen-dish-/u)).toHaveCount(24);
  await page.getByTestId('kitchen-more').click();
  await expect(page.getByTestId(/^kitchen-dish-/u)).toHaveCount(48);
});

test('029/NFR-001 the kitchen works by keyboard and fits a phone', async ({ page, request }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 375, height: 800 });
  const a = await member(request, 'kitchen-phone');
  await openKitchen(page, a.email);
  await pantry(page, 'Tomate').focus();
  await page.keyboard.press('Space');
  await expect(pantry(page, 'Tomate')).toHaveAttribute('aria-pressed', 'true');
  // The food keeps its place, so the focus does too.
  await expect(pantry(page, 'Tomate')).toBeFocused();
  const lacking = page.getByRole('button', { name: /^Tenho /u }).first();
  const food = (await lacking.getAttribute('aria-label'))!.replace('Tenho ', '');
  await lacking.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => atHome(request, a.token)).toEqual([food, 'Tomate'].sort());
  expect(await page.evaluate(() => (
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
  ))).toBe(true);
  await page.getByTestId('pantry-search').fill('zzzz nada');
  await expect(page.getByText('Nenhum alimento encontrado')).toBeVisible();
});
