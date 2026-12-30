import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  api, bearer, db, foodSnapshotFile, holdRecipeCatalog, importFoods, member, openNutrition,
  readDay, resetAttempts, signInMemberUi, supportToken, withFoodCatalogWrite,
} from './nutrition-support';
import { origins } from './origins';
import { createOperator, operatorPassword, operatorSession } from './support';
import { totp } from './training-support';

// Spec 037: an operator reviews the catalog recipes in the backoffice, and the member area
// follows. Real screens, the backoffice API, the real import command, and real Postgres.

type Step = { text: string; minutes: number | null };
type Recipe = {
  id: string; slug: string; name: string; occasion: string; yieldPortions: number;
  diets: string[]; items: { namePt: string; grams: number }[]; steps: Step[];
  reviewedBy: string | null; reviewedOn: string | null; review: 'one-by-one' | 'bulk' | null;
};
type Detail = {
  id: string; revision: number; state: string; published: boolean;
  content: { steps: Step[]; items: { foodName: string; grams: number }[] };
  findings: { amounts: { nutrient: string; amount: number | null }[] };
  history: { kind: string; operator: string | null; note: string | null; versionId: string }[];
};

const file = (name: string) => (
  fileURLToPath(new URL(`../tools/seed/data/${name}.json`, import.meta.url))
);
const json = <T>(name: string): T => JSON.parse(readFileSync(file(name), 'utf8')) as T;
const { recipes } = json<{ recipes: Recipe[] }>('diet-recipes');
const menus = json<{ diet: string; dayKind: string; occasion: string; recipeSlug: string }[]>('diet-menus');
type DietPage = {
  slug: string;
  limits: { maxCarbohydrate: number | null; maxSodium: number | null };
};
const dietPages = json<DietPage[]>('diets');
const named = (name: string): Recipe => recipes.find((one) => one.name === name)!;
const inMenu = new Set(menus.map(({ recipeSlug }) => recipeSlug));
/** Approved together, and in no menu. */
const free = recipes.filter(({ slug, review }) => review === 'bulk' && !inMenu.has(slug));

/** The real import of the catalog, from the committed file or from another list of recipes. */
function importCatalog(
  list: readonly object[] = recipes,
  days: readonly object[] = menus,
  pages: readonly object[] = dietPages,
): string {
  const dir = mkdtempSync(join(tmpdir(), 'xn-review-'));
  try {
    const path = join(dir, 'recipes.json');
    writeFileSync(path, JSON.stringify({ format: 2, recipes: list }));
    const menuPath = join(dir, 'menus.json');
    writeFileSync(menuPath, JSON.stringify(days));
    const dietsPath = join(dir, 'diets.json');
    writeFileSync(dietsPath, JSON.stringify(pages));
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      new EngineeringProcess().cliArguments('packages/adapters/src/diet-catalog-cli.ts', [
        dietsPath, path, menuPath,
      ]),
      { env: process.env, stdio: 'pipe', encoding: 'utf8' },
    );
    expect(status, stderr).toBe(0);
    return `${stdout}${stderr}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const changed = (slug: string, change: Partial<Recipe>) => (
  recipes.map((one) => (one.slug === slug ? { ...one, ...change } : one))
);

/** A recipe that no other suite knows, so it can wait for review or be blocked. */
const extra = (change: Partial<Recipe>): Recipe => ({
  ...free[0]!,
  id: randomUUID(),
  slug: `e2e-037-${randomUUID().slice(0, 8)}`,
  reviewedBy: null,
  reviewedOn: null,
  review: null,
  items: [{ namePt: 'Tofu', grams: 260 }, { namePt: 'Brócolis', grams: 170 }],
  steps: [{ text: 'Grelhe o tofu com o brócolis.', minutes: 12 }],
  occasion: 'meal',
  yieldPortions: 1,
  diets: ['vegana'],
  ...change,
});

/** Forgets every decision, so each test starts at what the file says (FR-018). */
async function forget(): Promise<void> {
  const client = await db();
  try {
    await client.query(`DELETE FROM diet_menu_replacements;
      TRUNCATE recipe_decisions, recipe_reviews, recipe_versions;
      DELETE FROM diet_menus WHERE recipe_id IN (
        SELECT id FROM catalog_recipes WHERE slug LIKE 'e2e-037-%');
      DELETE FROM catalog_recipes WHERE slug LIKE 'e2e-037-%'`);
    await resetAttempts(client);
  } finally {
    await client.end();
  }
}

async function signIn(page: Page, roles: string, path: string): Promise<string> {
  await page.goto(`${origins.backoffice}${path}`);
  const form = page.getByLabel('E-mail');
  const desk = page.getByTestId('operator-email');
  await expect(form.or(desk)).toBeVisible();
  // A live session keeps the previous operator. Sign out before the requested role.
  if (await desk.isVisible()) {
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(form).toBeVisible();
    await page.goto(`${origins.backoffice}${path}`);
    await expect(form).toBeVisible();
  }
  const email = createOperator(roles);
  await form.fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  return email;
}

/** Opens the area as a catalog editor. The sign-in goes on to the address that was asked. */
async function office(page: Page, search = ''): Promise<string> {
  const email = await signIn(page, 'catalog editor', `/receitas${search}`);
  await expect(page.getByTestId('state-reread')).toBeVisible();
  return email;
}

const opened = (page: Page, name: string) => (
  expect(page.getByTestId('recipe-name')).toHaveText(name)
);
const count = (page: Page, state: string) => (
  page.getByTestId(`state-${state}`).getByTestId('state-count')
);
const decide = (page: Page, name: 'Aprovar' | 'Corrigir' | 'Recusar') => (
  page.getByTestId('recipe-decision').getByRole('button', { name }).click()
);

type OperatorHeaders = { authorization: string };

async function admin<T>(
  request: APIRequestContext,
  path: string,
  headers?: OperatorHeaders,
): Promise<T> {
  const answer = await request.get(`${api}/v1/admin/recipes${path}`, {
    headers: headers ?? await operatorSession(request, 'catalog editor'),
  });
  expect(answer.status()).toBe(200);
  return await answer.json() as T;
}

const detail = (request: APIRequestContext, id: string, headers?: OperatorHeaders) => (
  admin<Detail>(request, `/${id}`, headers)
);

/** What a member reads of a recipe in the lists. Null when it is not there. */
async function listed(
  request: APIRequestContext,
  token: string,
  { name, diets }: Pick<Recipe, 'name' | 'diets'>,
): Promise<{ id: string; calories: number } | null> {
  const query = new URLSearchParams({ q: name, diet: diets[0]!, limit: '24' });
  const answer = await request.get(`${api}/v1/app/nutrition/diet-recipes?${query}`, {
    headers: bearer(token),
  });
  const found = await answer.json() as {
    recipes: { id: string; name: string; calories: number }[];
  };
  return found.recipes.find((one) => one.name === name) ?? null;
}

let release: (() => Promise<void>) | undefined;

test.beforeAll(async () => {
  // Another suite may still have its own recipes in the catalog.
  test.setTimeout(600_000);
  release = await holdRecipeCatalog();
  const names = new Set(recipes.flatMap(({ items }) => items.map(({ namePt }) => namePt)));
  const rows = [
    ...json<{ namePt: string }[]>('foods'), ...json<{ namePt: string }[]>('keto-foods'),
  ].filter(({ namePt }) => names.has(namePt));
  await withFoodCatalogWrite(() => {
    expect(importFoods(foodSnapshotFile(rows))).toContain(`"upserts":${rows.length}`);
  });
});

test.beforeEach(async () => {
  await forget();
  importCatalog();
});

test.afterAll(async () => {
  await forget();
  importCatalog();
  await release?.();
});

test('037/AC-001.1 support sees access denied, and the backend refuses other accounts', async ({ page, request }) => {
  const { id } = free[0]!;
  const noReview = async () => {
    await expect(page.getByTestId('area-denied')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para o painel' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Receitas' })).toHaveCount(0);
    await expect(page.getByTestId('recipe-open')).toHaveCount(0);
  };
  await signIn(page, 'support', '/receitas');
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  await page.getByLabel('Código').fill(totp((await page.getByTestId('totp-secret').textContent())!.trim()));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await noReview();
  await signIn(page, 'affiliate finance', '/receitas');
  await noReview();

  const a = await member(request, 'review-role');
  const steps = [{ text: 'Grelhe o tofu.', minutes: null }];
  const routes = [
    ['GET', ''], ['GET', `/${id}`], ['GET', `/${id}/impact`],
    ['POST', `/${id}/decisions`, { revision: 1, decision: 'approve' }],
    ['POST', `/${id}/undo`, { revision: 1 }],
    ['PUT', `/${id}/preparation`, { revision: 1, steps, approve: false }],
    ['POST', `/${id}/preparation/check`, { steps: ['Grelhe o tofu.'] }],
  ] as const;
  const callers = [
    [bearer(await supportToken(request)), 403],
    [await operatorSession(request, 'affiliate finance'), 403],
    [bearer(a.token), 401],
  ] as const;
  const answers = await Promise.all(callers.flatMap(([headers, status]) => (
    routes.map(async ([method, path, data]) => {
      const answer = await request.fetch(`${api}/v1/admin/recipes${path}`, { method, headers, data });
      return { call: `${method} ${path}`, status: answer.status(), asked: status };
    })
  )));
  expect(answers.filter(({ status, asked }) => status !== asked)).toEqual([]);
});

test('037/AC-018.1 a new catalog asks to read again what was approved together', async ({ page, request }) => {
  await office(page);
  const bulk = recipes.filter(({ review }) => review === 'bulk').length;
  await expect(count(page, 'reread')).toHaveText(String(bulk));
  await expect(count(page, 'approved')).toHaveText(String(recipes.length - bulk));
  await expect(count(page, 'all')).toHaveText(String(recipes.length));
  const a = await member(request, 'review-new');
  const answer = await request.get(`${api}/v1/app/nutrition/diet-recipes?limit=1`, { headers: bearer(a.token) });
  expect((await answer.json() as { total: number }).total).toBe(recipes.length);
});

test('037/AC-002.1 037/AC-002.2 037/AC-008.1 every state is there, and a rule blocks the approval', async ({ page, request }) => {
  const weak = extra({
    name: 'Prato fraco e2e', items: [{ namePt: 'Tofu', grams: 60 }, { namePt: 'Brócolis', grams: 40 }],
  });
  const waiting = extra({ name: 'Prato novo e2e' });
  const gone = extra({ name: 'Prato que saiu e2e', items: [{ namePt: 'Tofu', grams: 400 }, { namePt: 'Brócolis', grams: 60 }] });
  importCatalog([...recipes, gone]);
  importCatalog([...recipes, weak, waiting]);
  const headers = await operatorSession(request, 'catalog editor');
  const send = async (id: string, decision: string) => {
    const { revision } = await detail(request, id);
    return request.post(`${api}/v1/admin/recipes/${id}/decisions`, {
      headers, data: { revision, decision, note: 'Teste do estado.' },
    });
  };
  expect((await send(free[0]!.id, 'refuse')).status()).toBe(200);
  expect((await send(free[1]!.id, 'correct')).status()).toBe(200);
  const blocked = await send(weak.id, 'approve');
  expect(blocked.status()).toBe(422);
  expect(await blocked.json()).toMatchObject({ code: 'recipe_rule', fields: ['energy', expect.any(String)] });

  await office(page, `?estado=blocked&receita=${weak.id}`);
  await opened(page, weak.name);
  await expect(page.getByTestId('recipe-points')).toContainText('Energia abaixo do mínimo');
  await expect(page.getByTestId('recipe-visible')).toHaveText('Membros não veem');
  await expect(page.getByTestId('recipe-decision').getByRole('button', { name: 'Aprovar' })).toBeDisabled();
  const states = [
    ['waiting', waiting.name, 'não veem'], ['correct', free[1]!.name, 'Membros veem'],
    ['refused', free[0]!.name, 'não veem'], ['retired', gone.name, 'não veem'],
  ] as const;
  await states.reduce(async (before, [state, name, seen]) => {
    await before;
    await page.getByTestId(`state-${state}`).click();
    await expect(count(page, state)).toHaveText('1');
    await opened(page, name);
    await expect(page.getByTestId('recipe-visible')).toContainText(seen);
  }, Promise.resolve());
  await ['reread', 'approved'].reduce(async (before, state) => {
    await before;
    await page.getByTestId(`state-${state}`).click();
    await expect(page.getByTestId('recipe-state')).toHaveText(state === 'reread' ? 'Reler' : 'Aprovada');
    await expect(page.getByTestId('recipe-visible')).toHaveText('Membros veem');
  }, Promise.resolve());
  const a = await member(request, 'review-weak');
  expect(await listed(request, a.token, weak)).toBeNull();
});

test('037 section 10 a food that leaves the catalog hides neither the recipe nor its menu day', async ({ page, request }) => {
  const food = `Tofu e2e ${randomUUID().slice(0, 8)}`;
  const recipe = extra({
    name: 'Prato com alimento que saiu e2e',
    items: [{ namePt: food, grams: 320 }, { namePt: 'Brócolis', grams: 90 }],
    reviewedBy: 'Maria Souza',
    reviewedOn: '2026-12-24',
    review: 'bulk',
  });
  await withFoodCatalogWrite(async (client) => {
    await client.query(
      `WITH one AS (
         INSERT INTO foods (id, name_pt, category)
         SELECT gen_random_uuid(), $1, category FROM foods WHERE name_pt = 'Tofu' RETURNING id
       )
       INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       SELECT one.id, n.nutrient, n.snapshot, n.working
       FROM one, food_nutrients n JOIN foods f ON f.id = n.food_id WHERE f.name_pt = 'Tofu'`,
      [food],
    );
  });
  const days = menus.map((slot) => (
    slot.diet === 'vegana' && slot.dayKind === 'training' && slot.occasion === 'meal'
      ? { ...slot, recipeSlug: recipe.slug } : slot
  ));
  importCatalog([...recipes, recipe], days);
  const a = await member(request, 'review-food-left');
  expect(await listed(request, a.token, recipe)).not.toBeNull();

  await withFoodCatalogWrite((client) => (
    client.query('UPDATE foods SET retired = true WHERE name_pt = $1', [food])
  ));
  importCatalog([...recipes, recipe], days);
  expect(await listed(request, a.token, recipe)).not.toBeNull();
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/vegana');
  await page.getByTestId('diet-day-kind-training').click();
  await expect(page.getByTestId('diet-menus')).toContainText(recipe.name);
  await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
  await office(page, `?estado=reread&receita=${recipe.id}`);
  await opened(page, recipe.name);
  await expect(page.getByTestId('recipe-visible')).toHaveText('Membros veem');
  await expect(page.getByTestId('recipe-points')).toContainText('Alimento fora do catálogo');
  await expect(page.getByTestId('recipe-points')).toContainText(food);
  await expect(page.getByTestId('recipe-decision').getByRole('button', { name: 'Aprovar' })).toBeDisabled();
});

test('037 section 10 a tighter diet limit hides neither the published recipe nor its place in Receitas', async ({ page, request }) => {
  const published = extra({
    name: 'Prato publicado com limite novo e2e',
    reviewedBy: 'Maria Souza',
    reviewedOn: '2026-12-24',
    review: 'bulk',
  });
  const waiting = extra({ name: 'Prato novo com limite novo e2e' });
  const days = menus.map((slot) => (
    slot.diet === 'vegana' && slot.dayKind === 'training' && slot.occasion === 'meal'
      ? { ...slot, recipeSlug: published.slug } : slot
  ));
  importCatalog([...recipes, published, waiting], days);
  const a = await member(request, 'review-diet-limit');
  expect(await listed(request, a.token, published)).not.toBeNull();
  expect(await listed(request, a.token, waiting)).toBeNull();

  const strict = dietPages.map((one) => (
    one.slug === 'vegana'
      ? { ...one, limits: { ...one.limits, maxCarbohydrate: 1 } }
      : one
  ));
  importCatalog([...recipes, published, waiting], days, strict);

  expect(await listed(request, a.token, published)).not.toBeNull();
  expect(await listed(request, a.token, waiting)).toBeNull();
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/vegana');
  await page.getByTestId('diet-day-kind-training').click();
  await expect(page.getByTestId('diet-menus')).toContainText(published.name);
  await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);

  await office(page, `?estado=reread&receita=${published.id}`);
  await opened(page, published.name);
  await expect(page.getByTestId('recipe-visible')).toHaveText('Membros veem');
  await expect(page.getByTestId('recipe-points')).toContainText('Não cabe na dieta Vegana');
  await expect(page.getByTestId('recipe-points')).toContainText('Passa do limite de carboidrato, ou falta o valor.');
  await expect(page.getByTestId('recipe-decision').getByRole('button', { name: 'Aprovar' })).toBeDisabled();

  // A full navigation keeps the live operator session (003/FR-033).
  await office(page, `?estado=blocked&receita=${waiting.id}`);
  await opened(page, waiting.name);
  await expect(page.getByTestId('recipe-visible')).toHaveText('Membros não veem');
  await expect(page.getByTestId('recipe-points')).toContainText('Não cabe na dieta Vegana');
});

test('037 section 10 a new version that breaks a rule waits, and members keep the old one', async ({ page, request }) => {
  const before = extra({
    name: 'Prato com troca bloqueada e2e',
    reviewedBy: 'Maria Souza',
    reviewedOn: '2026-12-24',
    review: 'bulk',
  });
  importCatalog([...recipes, before]);
  const a = await member(request, 'review-broken-version');
  expect(await listed(request, a.token, before)).not.toBeNull();

  const after = {
    ...before,
    items: before.items.map((item) => ({ ...item, grams: item.grams + 10 })),
  };
  const strict = dietPages.map((one) => (
    one.slug === 'vegana' ? { ...one, limits: { ...one.limits, maxCarbohydrate: 1 } } : one
  ));
  importCatalog([...recipes, after], menus, strict);
  expect(await listed(request, a.token, before)).not.toBeNull();
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/vegana');
  await page.getByRole('tab', { name: 'Pratos' }).click();
  await expect(page.getByText(before.name).first()).toBeVisible();

  await office(page, `?estado=blocked&receita=${before.id}`);
  await opened(page, before.name);
  await expect(page.getByTestId('recipe-visible')).toContainText('Membros veem');
  await expect(page.getByTestId('recipe-points')).toContainText('Não cabe na dieta Vegana');
  await expect(page.getByTestId('recipe-decision').getByRole('button', { name: 'Aprovar' })).toBeDisabled();
});

test('037/AC-003.1 a search without accents finds the food, and the address keeps it', async ({ page }) => {
  await office(page);
  const found = recipes.filter(({ name, review, items }) => review === 'bulk'
    && [name, ...items.map(({ namePt }) => namePt)].some((one) => /br[oó]colis/iu.test(one)));
  await page.getByRole('searchbox').fill('brocolis');
  await expect(page.getByTestId('recipe-list').getByRole('listitem')).toHaveCount(found.length);
  await page.getByTestId('recipe-list').getByRole('button').last().click();
  await expect(page).toHaveURL(/receita=/u);
  const url = page.url();
  const name = await page.getByTestId('recipe-list').getByRole('button').last().locator('span')
    .first()
    .innerText();
  await opened(page, name);
  // A reload keeps the live operator session and the same address (003/FR-033).
  await page.reload();
  await opened(page, name);
  expect(page.url()).toBe(url);
  await expect(page.getByRole('searchbox')).toHaveValue('brocolis');
  // Coming back by the menu opens the search used last.
  await page.getByRole('link', { name: 'Alimentos' }).click();
  await expect(page).toHaveURL(/\/alimentos/u);
  await page.getByRole('link', { name: 'Receitas' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('brocolis');
  await expect(page.getByTestId('recipe-list').getByRole('listitem')).toHaveCount(found.length);
  await expect(page).toHaveURL(/busca=brocolis/u);
});

test('037/FR-009 an undo that fails on the way is offered again', async ({ page, request }) => {
  await office(page, '?estado=reread');
  const name = await page.getByTestId('recipe-name').innerText();
  await page.route('**/v1/admin/recipes/*/undo', (route) => route.abort());
  await decide(page, 'Aprovar');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('A decisão não foi desfeita.')).toBeVisible();
  expect((await detail(request, named(name).id)).state).toBe('approved');
  await page.unroute('**/v1/admin/recipes/*/undo');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await opened(page, name);
  await expect(page.getByTestId('recipe-state')).toHaveText('Reler');
});

test('037/AC-004.1 037/AC-004.2 037/AC-005.1 037/AC-006.1 one portion, its limits, and what to look at first', async ({ page }) => {
  const recipe = named('Abacate recheado com ovo');
  expect(recipe.yieldPortions).toBe(2);
  const food = recipe.items[0]!;
  await withFoodCatalogWrite(async (client) => {
    const where = "nutrient = 'fiber' AND food_id = (SELECT id FROM foods WHERE name_pt = $1 AND NOT retired LIMIT 1)";
    const { rows } = await client.query<{ working: string | null }>(
      `SELECT working::text FROM food_nutrients WHERE ${where}`,
      [food.namePt],
    );
    await client.query(`UPDATE food_nutrients SET working = NULL WHERE ${where}`, [food.namePt]);
    try {
      await office(page, `?receita=${recipe.id}`);
      await opened(page, recipe.name);
      const row = page.getByTestId('recipe-foods').getByRole('listitem').first();
      await expect(row).toContainText(`${food.grams / 2} g`);
      await expect(row).toContainText(`${food.grams} g na receita`);
      await expect(page.getByTestId('number-fiber')).toContainText(`Sem valor em ${food.namePt}`);
      await expect(page.getByTestId('number-carbohydrate')).toContainText('perto');
      const points = page.getByTestId('recipe-points');
      await expect(points).toContainText('Carboidrato perto do limite');
      await expect(points).toContainText('Foi recusada na leitura uma a uma');
      const [first, numbers] = await Promise.all([
        points.boundingBox(), page.getByTestId('recipe-numbers').boundingBox(),
      ]);
      expect(first!.y).toBeLessThan(numbers!.y);
    } finally {
      await client.query(
        `UPDATE food_nutrients SET working = $2::numeric WHERE ${where}`,
        [food.namePt, rows[0]?.working ?? null],
      );
    }
  });
});

test('037/AC-007.1 an approved recipe is found by a member', async ({ page, request }) => {
  const recipe = extra({ name: 'Tofu com brócolis e2e' });
  importCatalog([...recipes, recipe]);
  const a = await member(request, 'review-approve');
  expect(await listed(request, a.token, recipe)).toBeNull();
  await office(page, '?estado=waiting');
  await opened(page, recipe.name);
  await decide(page, 'Aprovar');
  await expect(page.getByText('Receita aprovada.')).toBeVisible();
  await expect(page.getByText('Nada por aqui')).toBeVisible();
  expect(await listed(request, a.token, recipe)).not.toBeNull();
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await expect(page.getByRole('heading', { name: recipe.name })).toBeVisible();
});

test('037/AC-007.2 037/AC-007.3 037/AC-022.1 a correction needs a note, and members see no trace of it', async ({ page, request }) => {
  const recipe = free[2]!;
  await office(page, `?estado=reread&receita=${recipe.id}`);
  await opened(page, recipe.name);
  await decide(page, 'Corrigir');
  await page.getByRole('button', { name: 'Pedir correção' }).click();
  await expect(page.getByRole('alert')).toHaveText('Escreva pelo menos 3 letras.');
  expect((await detail(request, recipe.id)).state).toBe('reread');
  const { revision } = await detail(request, recipe.id);
  const empty = await request.post(`${api}/v1/admin/recipes/${recipe.id}/decisions`, {
    headers: await operatorSession(request, 'catalog editor'),
    data: { revision, decision: 'refuse', note: '  ' },
  });
  expect([empty.status(), await empty.json()])
    .toEqual([400, { code: 'validation_failed', fields: ['note'] }]);
  const note = 'Diga que o alimento é pesado cru.';
  await page.getByLabel('O que corrigir?').fill(note);
  await page.getByRole('button', { name: 'Pedir correção' }).click();
  await expect(page.getByText('Correção pedida.')).toBeVisible();
  await page.getByTestId('state-correct').click();
  await opened(page, recipe.name);
  await expect(page.getByTestId('recipe-history')).toContainText(note);
  const a = await member(request, 'review-note');
  expect(await listed(request, a.token, recipe)).not.toBeNull();
  const paths = [`diet-recipes/${recipe.id}`, `diet-recipes?q=${encodeURIComponent(recipe.name)}&limit=24`];
  await paths.reduce(async (before, path) => {
    await before;
    const answer = await request.get(`${api}/v1/app/nutrition/${path}`, { headers: bearer(a.token) });
    expect(answer.status()).toBe(200);
    const body = await answer.text();
    expect(body).toContain(recipe.name);
    expect(body).not.toContain(note);
    expect(body).not.toMatch(/"(review\w*|state|revision|notes?|history|writtenBy)"/u);
  }, Promise.resolve());
});

test('037/AC-009.1 the number falls, the next recipe opens, and an undo brings both back', async ({ page, request }) => {
  await office(page, '?estado=reread');
  const before = Number(await count(page, 'reread').innerText());
  const rows = page.getByTestId('recipe-list').getByRole('button');
  const [first, second] = await Promise.all([0, 1].map((at) => rows.nth(at).locator('span').first().innerText()));
  await opened(page, first!);
  await decide(page, 'Aprovar');
  await opened(page, second!);
  await expect(count(page, 'reread')).toHaveText(String(before - 1));
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await opened(page, first!);
  await expect(count(page, 'reread')).toHaveText(String(before));
  await expect(page.getByTestId('recipe-state')).toHaveText('Reler');
  const { history } = await detail(request, named(first!).id);
  expect(history.map(({ kind }) => kind).slice(0, 2)).toEqual(['undo', 'approve']);
});

test('037/AC-010.1 037/AC-011.1 037/AC-015.1 037/AC-020.1 a refusal names the menu days and replaces a dish', async ({ page, request }) => {
  test.setTimeout(120_000);
  const recipe = named('Peru com purê de couve-flor');
  const a = await member(request, 'review-refuse');
  const { today } = await readDay(request, a.token);
  const read = await request.get(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}`, { headers: bearer(a.token) });
  const { items } = await read.json() as { items: { foodId: string; grams: number }[] };
  const portion = items.map(({ foodId, grams }) => ({ foodId, ownFoodId: null, grams }));
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers: bearer(a.token),
    data: {
      localDay: today,
      mealSlot: 'dinner',
      items: portion,
      dish: { recipeId: recipe.id, savedMealId: null, scale: 1 },
    },
  })).status()).toBe(200);
  const eaten = items[0]!;
  expect((await request.post(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token), data: { foodId: eaten.foodId, quantity: eaten.grams, unit: 'g' },
  })).status()).toBe(201);

  await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  await decide(page, 'Recusar');
  const dialog = page.getByRole('dialog');
  const days = dialog.getByTestId('impact-day');
  await expect(days).toHaveCount(2);
  await expect(dialog).toContainText('Low carb · dia de descanso');
  await expect(dialog).toContainText('Atkins · dia de descanso');
  await expect(dialog.getByTestId('impact-diets')).toContainText('ficam');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await detail(request, recipe.id)).history.filter(({ kind }) => kind === 'refuse')).toEqual([]);

  await decide(page, 'Recusar');
  const low = days.filter({ hasText: 'Low carb' });
  const option = low.locator('label').nth(1);
  const chosen = await option.locator('span').first().innerText();
  await option.click();
  await dialog.getByLabel('Por que recusar?').fill('Repete outro prato da semana.');
  await dialog.getByRole('button', { name: 'Recusar' }).click();
  await expect(page.getByText('Receita recusada.')).toBeVisible();

  // The diary and the plan keep the foods, and the old link still opens the recipe.
  expect((await readDay(request, a.token)).entries).toHaveLength(1);
  const plan = await request.get(`${api}/v1/app/nutrition/plan?day=${today}`, { headers: bearer(a.token) });
  expect(JSON.stringify(await plan.json())).toContain(eaten.foodId);
  expect(await listed(request, a.token, recipe)).toBeNull();
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.goto('/nutricao/dietas/low-carb');
  await expect(page.getByTestId('diet-menus')).toContainText(chosen);
  await expect(page.getByTestId('diet-menus-in-review')).toHaveCount(0);
  await page.goto('/nutricao/dietas/atkins');
  await expect(page.getByTestId('diet-menus-in-review')).toContainText('dia de descanso está em revisão');
  await page.goto(`/nutricao/receitas/${recipe.id}`);
  await expect(page.getByRole('heading', { name: recipe.name })).toBeVisible();

  await signIn(page, 'super admin', '/auditoria');
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  await page.getByLabel('Código').fill(totp((await page.getByTestId('totp-secret').textContent())!.trim()));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/auditoria$/u);
  await expect(page.getByText('Revisou uma receita').first()).toBeVisible();
  const client = await db();
  try {
    const { rows } = await client.query<{ target: string; before: object; after: object }>(
      `SELECT target, before_values::jsonb AS before, after_values::jsonb AS after
         FROM audit_events WHERE action = 'recipes:review'
         AND target IN ($1, 'menu:low-carb:rest:post-training')
         AND occurred_at > now() - interval '2 minutes'
       ORDER BY target`,
      [`recipe:${recipe.slug}:refuse`],
    );
    expect(rows).toMatchObject([
      { before: { recipe: recipe.slug }, after: { recipe: named(chosen).slug } },
      { before: { state: 'reread', published: 'yes' }, after: { state: 'refused', published: 'no' } },
    ]);
  } finally {
    await client.end();
  }
});

test('037/AC-012.1 the last recipe of a diet cannot be refused', async ({ page, request }) => {
  const recipe = recipes.find(({ diets }) => diets.includes('detox') && diets.length > 1)!;
  importCatalog(recipes.map((one) => (one.slug === recipe.slug ? one : {
    ...one, diets: one.diets.length > 1 ? one.diets.filter((diet) => diet !== 'detox') : one.diets,
  })).filter(({ slug, diets }) => slug === recipe.slug || !diets.includes('detox')));
  await office(page, `?receita=${recipe.id}`);
  await decide(page, 'Recusar');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText('última receita publicada de Detox');
  await expect(dialog.getByRole('button', { name: 'Recusar' })).toBeDisabled();
  const { revision } = await detail(request, recipe.id);
  const answer = await request.post(`${api}/v1/admin/recipes/${recipe.id}/decisions`, {
    headers: await operatorSession(request, 'catalog editor'),
    data: { revision, decision: 'refuse', note: 'Não serve.' },
  });
  expect([answer.status(), await answer.json()])
    .toEqual([422, { code: 'recipe_last_of_diet', fields: ['Detox'] }]);
});

test('037/FR-012 037/AC-012.1 XNU-429 simultaneous screen refusals leave one recipe published', async ({ browser }) => {
  test.setTimeout(120_000);
  const pair = ['aveia-dormida-com-morango-e-chia', 'batata-doce-com-ovos-e-couve']
    .map((slug) => recipes.find((one) => one.slug === slug)!);
  const slugs = new Set(pair.map(({ slug }) => slug));
  importCatalog(recipes.map((one) => (slugs.has(one.slug) ? one : {
    ...one, diets: one.diets.filter((diet) => diet !== 'detox'),
  })).filter(({ diets }) => diets.length > 0), menus.filter(({ diet }) => diet !== 'detox'));
  const notes = pair.map((_, index) => `Recusa simultânea ${index + 1} da outra receita.`);
  const contexts = await Promise.all(pair.map(() => browser.newContext()));
  try {
    const operators = await Promise.all(contexts.map(async (context, index) => {
      const recipe = pair[index]!;
      const page = await context.newPage();
      const signedInResponse = page.waitForResponse((response) => (
        response.url().endsWith('/v1/admin/auth/sign-in') && response.request().method() === 'POST'
      ));
      const email = await office(page, `?receita=${recipe.id}`);
      const signedIn = await signedInResponse;
      expect(signedIn.status()).toBe(200);
      const session = await signedIn.json() as { status: string; token: string; email: string };
      expect(session).toMatchObject({ status: 'signed_in', email });
      await opened(page, recipe.name);
      return {
        context, page, email, headers: { authorization: `Bearer ${session.token}` },
      };
    }));
    expect(new Set(operators.map(({ email }) => email)).size).toBe(2);

    // Each operator reads the revision with the bearer token returned by their own UI sign-in.
    const before = await Promise.all(operators.map(({ context, headers }, index) => (
      detail(context.request, pair[index]!.id, headers)
    )));
    expect(before.map(({ published }) => published)).toEqual([true, true]);

    const client = await db();
    try {
      type Stored = {
        id: string; state: string; revision: number; retired: boolean;
        version_id: string; shown_version_id: string | null;
      };
      const readStored = async (): Promise<Stored[]> => (await client.query<Stored>(
        `SELECT r.recipe_id AS id, r.state, r.revision, r.version_id, r.shown_version_id,
                c.retired
         FROM recipe_reviews r JOIN catalog_recipes c ON c.id = r.recipe_id
         WHERE r.recipe_id = ANY($1::uuid[])`,
        [pair.map(({ id }) => id)],
      )).rows;
      const beforeRows = new Map((await readStored()).map((row) => [row.id, row]));
      expect(beforeRows.size).toBe(2);
      pair.forEach(({ id }, index) => {
        expect(beforeRows.get(id)).toMatchObject({
          state: before[index]!.state,
          revision: before[index]!.revision,
          retired: false,
          shown_version_id: expect.any(String),
        });
      });

      await Promise.all(operators.map(async ({ page }, index) => {
        await decide(page, 'Recusar');
        const dialog = page.getByRole('dialog');
        await expect(dialog).toBeVisible();
        await dialog.getByLabel('Por que recusar?').fill(notes[index]!);
        await expect(dialog.getByRole('button', { name: 'Recusar' })).toBeEnabled();
      }));
      const answers = await Promise.all(operators.map(async ({ page }, index) => {
        const response = page.waitForResponse((answer) => (
          answer.url().endsWith(`/v1/admin/recipes/${pair[index]!.id}/decisions`)
          && answer.request().method() === 'POST'
        ));
        await page.getByRole('dialog').getByRole('button', { name: 'Recusar' }).click();
        return response;
      }));
      expect(answers.map((answer) => answer.status()).sort((a, b) => a - b)).toEqual([200, 422]);
      const accepted = answers.findIndex((answer) => answer.status() === 200);
      const refused = accepted === 0 ? 1 : 0;
      expect(await answers[refused]!.json()).toEqual({
        code: 'recipe_last_of_diet', fields: ['Detox'],
      });
      await expect(operators[accepted]!.page.getByText('Receita recusada.')).toBeVisible();
      await expect(
        operators[refused]!.page.getByRole('dialog').getByRole('alert'),
      ).toContainText('É a última receita publicada de Detox');

      const after = await Promise.all(operators.map(({ context, headers }, index) => (
        detail(context.request, pair[index]!.id, headers)
      )));
      expect(after[accepted]).toMatchObject({
        state: 'refused',
        revision: before[accepted]!.revision + 1,
        published: false,
      });
      expect(after[refused]).toMatchObject({
        state: before[refused]!.state,
        revision: before[refused]!.revision,
        published: true,
      });

      const stored = new Map((await readStored()).map((row) => [row.id, row]));
      expect(stored.get(pair[accepted]!.id)).toMatchObject({
        state: 'refused',
        revision: before[accepted]!.revision + 1,
        retired: true,
        shown_version_id: null,
      });
      expect(stored.get(pair[refused]!.id)).toMatchObject({
        state: before[refused]!.state,
        revision: before[refused]!.revision,
        retired: false,
        shown_version_id: beforeRows.get(pair[refused]!.id)!.shown_version_id,
      });
      const decisions = await client.query<{
        recipe_id: string; version_id: string; decision: string; note: string;
        revision: number; email: string;
      }>(
        `SELECT d.recipe_id, d.version_id, d.decision, d.note, d.revision, o.email
         FROM recipe_decisions d JOIN operators o ON o.id = d.operator_id
         WHERE d.recipe_id = ANY($1::uuid[])`,
        [pair.map(({ id }) => id)],
      );
      expect(decisions.rows).toEqual([{
        recipe_id: pair[accepted]!.id,
        version_id: beforeRows.get(pair[accepted]!.id)!.version_id,
        decision: 'refuse',
        note: notes[accepted]!,
        revision: before[accepted]!.revision + 1,
        email: operators[accepted]!.email,
      }]);
    } finally {
      await client.end();
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('037/AC-013.1 037/AC-014.1 the history keeps both decisions with who, when, why, and which version', async ({ page }) => {
  const recipe = free[3]!;
  const email = await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  await decide(page, 'Recusar');
  await page.getByLabel('Por que recusar?').fill('O preparo não funciona.');
  await page.getByRole('dialog').getByRole('button', { name: 'Recusar' }).click();
  await expect(page.getByText('Receita recusada.')).toBeVisible();
  await page.getByTestId('state-refused').click();
  await opened(page, recipe.name);
  await decide(page, 'Aprovar');
  await expect(page.getByText('Receita aprovada.')).toBeVisible();
  await page.getByTestId('state-all').click();
  await page.getByRole('searchbox').fill(recipe.name);
  await opened(page, recipe.name);
  const history = page.getByTestId('recipe-history').getByRole('listitem');
  await expect(history.nth(0)).toContainText('Aprovou');
  await expect(history.nth(1)).toContainText('Recusou');
  await expect(history.nth(1)).toContainText('O preparo não funciona.');
  await expect(history.nth(1)).toContainText(email);
  await expect(history.nth(1)).toContainText(/\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} · versão 1/u);
});

test('037/AC-016.1 a decision on an old version is not saved, and the new state is shown', async ({ page, request }) => {
  const recipe = free[4]!;
  await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  const { revision } = await detail(request, recipe.id);
  expect((await request.post(`${api}/v1/admin/recipes/${recipe.id}/decisions`, {
    headers: await operatorSession(request, 'catalog editor'),
    data: { revision, decision: 'refuse', note: 'Outra pessoa recusou.' },
  })).status()).toBe(200);
  await decide(page, 'Aprovar');
  await expect(page.getByRole('alert')).toContainText('Outra pessoa mudou esta receita');
  await expect(page.getByTestId('recipe-state')).toHaveText('Recusada');
  await expect(page.getByTestId('recipe-history')).toContainText('Outra pessoa recusou.');
  expect((await detail(request, recipe.id)).state).toBe('refused');
});

test('037/AC-017.1 037/AC-017.2 037/AC-019.1 the import never undoes what an operator decided', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [refused, kept] = [free[5]!, free[6]!];
  const headers = await operatorSession(request, 'catalog editor');
  const send = async (id: string, decision: string) => {
    const { revision } = await detail(request, id);
    expect((await request.post(`${api}/v1/admin/recipes/${id}/decisions`, {
      headers, data: { revision, decision, note: 'Teste da importação.' },
    })).status()).toBe(200);
  };
  await send(refused.id, 'refuse');
  await send(kept.id, 'approve');
  importCatalog();
  expect((await detail(request, refused.id)).state).toBe('refused');

  const a = await member(request, 'review-import');
  const before = await listed(request, a.token, kept);
  const food = kept.items[0]!;
  const more = Math.round(food.grams * 1.2);
  importCatalog(changed(kept.slug, {
    items: [{ ...food, grams: more }, ...kept.items.slice(1)],
  }));
  expect(await listed(request, a.token, kept)).toEqual(before);
  await office(page, `?estado=waiting&receita=${kept.id}`);
  await opened(page, kept.name);
  const changes = page.getByTestId('recipe-changes');
  await expect(changes).toContainText(food.namePt);
  await expect(changes.locator('del')).toHaveText(`${food.grams} g`);
  await expect(changes.locator('ins')).toHaveText(`${more} g`);
  await decide(page, 'Aprovar');
  await expect(page.getByText('Receita aprovada.')).toBeVisible();
  expect((await listed(request, a.token, kept))!.calories).toBeGreaterThan(before!.calories);

  const report = importCatalog(recipes.filter(({ slug }) => slug !== kept.slug));
  expect(report).toContain(kept.slug);
  expect(await listed(request, a.token, kept)).not.toBeNull();
});

test('037/AC-021.1 a refused dish leaves the suggestions of Agora', async ({ page, request }) => {
  const a = await member(request, 'review-now');
  const next = async () => (await (await request.get(`${api}/v1/app/nutrition/day/next`, {
    headers: bearer(a.token),
  })).json() as { dishes: { recipeId: string | null; name: string }[] }).dishes;
  const dish = (await next()).find(({ recipeId }) => recipeId !== null)!;
  await office(page, `?receita=${dish.recipeId}`);
  await opened(page, dish.name);
  await decide(page, 'Recusar');
  await page.getByLabel('Por que recusar?').fill('Fora do catálogo por enquanto.');
  await page.getByRole('dialog').getByRole('button', { name: 'Recusar' }).click();
  await expect(page.getByText('Receita recusada.')).toBeVisible();
  expect((await next()).map(({ recipeId }) => recipeId)).not.toContain(dish.recipeId);
});

test('037/AC-023.1 the fixed texts change to English, and the recipe does not', async ({ page }) => {
  const recipe = free[7]!;
  await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  await page.getByTestId('language-switch').click();
  await expect(page.getByTestId('recipe-state')).toHaveText('Read again');
  await expect(page.getByTestId('recipe-decision').getByRole('button', { name: 'Approve' })).toBeVisible();
  await expect(page.getByTestId('recipe-steps')).toContainText(recipe.steps[0]!.text);
  await opened(page, recipe.name);
});

test('037/AC-024.1 the whole review with the keyboard, and typing decides nothing', async ({ page, request }) => {
  await office(page, '?estado=reread');
  const rows = page.getByTestId('recipe-list').getByRole('button');
  const [first, second, third] = await Promise.all([0, 1, 2].map((at) => rows.nth(at).locator('span').first().innerText()));
  await opened(page, first!);
  await page.keyboard.press('a');
  await opened(page, second!);
  await page.keyboard.press('c');
  await expect(page.getByLabel('O que corrigir?')).toBeFocused();
  await page.keyboard.type('Rever a carne, zero sal, a gosto.');
  await opened(page, second!);
  expect((await detail(request, named(second!).id)).state).toBe('reread');
  await page.keyboard.press('Control+Enter');
  await opened(page, third!);
  expect((await detail(request, named(second!).id)).state).toBe('correct');
  await page.keyboard.press('z');
  await opened(page, second!);
  await expect(page.getByTestId('recipe-state')).toHaveText('Reler');
  await page.keyboard.press('j');
  await opened(page, third!);
  await page.getByRole('button', { name: 'Teclas ligadas' }).click();
  await page.keyboard.press('k');
  await opened(page, third!);
});

test('037/AC-025.1 037/AC-026.1 037/AC-028.1 037/AC-027.2 the preparation is edited and approved where it is read', async ({ page, request }) => {
  const recipe = named('Salmão com quinoa e espinafre');
  await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  await page.keyboard.press('e');
  const editor = page.getByTestId('preparation-editor');
  const texts = editor.getByRole('textbox');
  const written = [
    { text: 'Pese o salmão cru.', minutes: null },
    { text: 'Grelhe o salmão com o azeite.', minutes: 7 },
    { text: 'Sirva com a quinoa e o limão.', minutes: null },
  ];
  // Only the first steps stay, and none of them names the spinach.
  await recipe.steps.slice(2).reduce(async (before) => {
    await before;
    await editor.getByTestId('step-row').last().getByRole('button', { name: /^Tirar/u }).click();
  }, Promise.resolve());
  await texts.nth(0).fill(written[1]!.text);
  await editor.getByLabel('Minutos do passo 1').fill('7');
  await texts.nth(1).fill(written[0]!.text);
  await editor.getByLabel('Minutos do passo 2').fill('');
  await editor.getByRole('button', { name: 'Subir o passo 2' }).click();
  await expect(editor.getByTestId('unnamed-foods')).toContainText('Espinafre');
  await expect(editor.getByRole('button', { name: 'Salvar e aprovar' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Novo passo' }).click();
  await editor.getByRole('button', { name: 'Salvar para revisar' }).click();
  await expect(editor.getByRole('alert')).toContainText('Escreva de 3 a 400 letras');
  expect((await detail(request, recipe.id)).content.steps).toEqual(recipe.steps);
  const last = { text: `${recipe.items.map(({ namePt }) => namePt).join(', ')}: junte tudo e sirva.`, minutes: null };
  await texts.nth(2).fill(last.text);
  await expect(editor.getByTestId('unnamed-foods')).toBeEmpty();
  await editor.getByRole('button', { name: 'Salvar e aprovar' }).click();
  await expect(page.getByText('Preparo salvo e aprovado.')).toBeVisible();
  const saved = [written[0], written[1], last];
  const a = await member(request, 'review-steps');
  const steps = async () => (await (await request.get(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}`, {
    headers: bearer(a.token),
  })).json() as { steps: Step[] }).steps;
  expect(await steps()).toEqual(saved);
  importCatalog();
  expect(await steps()).toEqual(saved);
  const { revision } = await detail(request, recipe.id);
  const empty = await request.put(`${api}/v1/admin/recipes/${recipe.id}/preparation`, {
    headers: await operatorSession(request, 'catalog editor'),
    data: { revision, steps: [], approve: false },
  });
  expect([empty.status(), await empty.json()])
    .toEqual([400, { code: 'validation_failed', fields: ['steps'] }]);
  expect(await steps()).toEqual(saved);
});

test('037/AC-027.1 a preparation saved for review waits, and members keep the earlier one', async ({ page, request }) => {
  const recipe = free[8]!;
  const email = await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  await page.getByTestId('recipe-steps').getByRole('button', { name: 'Editar preparo' }).click();
  await page.getByLabel('Passo 1', { exact: true }).fill(`${recipe.steps[0]!.text} Com calma.`);
  await page.getByRole('button', { name: 'Salvar para revisar' }).click();
  await expect(page.getByText('Preparo salvo para revisar.')).toBeVisible();
  await page.getByTestId('state-waiting').click();
  await opened(page, recipe.name);
  await expect(page.getByTestId('recipe-steps')).toContainText(`Escrito por ${email}`);
  await expect(page.getByTestId('recipe-visible')).toHaveText('Membros veem');
  const a = await member(request, 'review-wait');
  const answer = await request.get(`${api}/v1/app/nutrition/diet-recipes/${recipe.id}`, { headers: bearer(a.token) });
  expect((await answer.json() as { steps: Step[] }).steps).toEqual(recipe.steps);
});

test('037/FR-003 a note survives the end of the session, and a failed save keeps it', async ({ page, request }) => {
  const recipe = free[9]!;
  await office(page, `?receita=${recipe.id}`);
  await opened(page, recipe.name);
  await decide(page, 'Corrigir');
  const note = page.getByLabel('O que corrigir?');
  await note.fill('Falta a temperatura do forno.');
  await page.route('**/decisions', (route) => route.abort());
  await page.getByRole('button', { name: 'Pedir correção' }).click();
  await expect(page.getByRole('alert')).toContainText('Seu texto está aqui');
  await expect(note).toHaveValue('Falta a temperatura do forno.');
  await expect(page.getByTestId('recipe-state')).toHaveText('Reler');
  await page.unroute('**/decisions');
  await page.reload();
  await expect(page.getByTestId('operator-email')).toBeVisible();
  await expect(note).toHaveValue('Falta a temperatura do forno.');
  expect((await detail(request, recipe.id)).state).toBe('reread');
  await page.getByRole('button', { name: 'Pedir correção' }).click();
  await expect(page.getByText('Correção pedida.')).toBeVisible();
});

test('037/NFR-001 037/NFR-002 037/NFR-003 five hundred recipes, two widths, and named controls', async ({ page }) => {
  test.setTimeout(180_000);
  const many = Array.from({ length: 500 - recipes.length }, (_, index) => extra({
    name: `Prato e2e ${index}`,
    items: [{ namePt: 'Tofu', grams: 200 + index }, { namePt: 'Brócolis', grams: 500 - index }],
  }));
  importCatalog([...recipes, ...many]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await office(page);
  await page.getByTestId('state-all').click();
  await expect(count(page, 'all')).toHaveText('500');
  await page.getByTestId('state-reread').click();
  await expect(page.getByTestId('recipe-open')).toBeVisible();
  await expect(page.getByTestId('recipe-points')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('recipe-decision')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('recipe-open').locator('figure svg').first()).toBeInViewport({ ratio: 1 });
  const times = await [0, 1, 2].reduce<Promise<number[]>>(async (before) => {
    const all = await before;
    const name = await page.getByTestId('recipe-name').innerText();
    const from = Date.now();
    await page.keyboard.press('a');
    await expect(page.getByTestId('recipe-name')).not.toHaveText(name, { timeout: 10_000 });
    return [...all, Date.now() - from];
  }, Promise.resolve([]));
  // The middle one of three, so a pause of the machine does not decide.
  expect([...times].sort((one, other) => one - other)[1], `ms: ${times.join(', ')}`).toBeLessThan(1000);

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId('recipe-open')).toBeVisible();
  const wide = () => page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ));
  expect(await wide()).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Editar preparo' }).click();
  await expect(page.getByTestId('preparation-editor')).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  const unnamed = await page.locator('main').evaluate((main) => (
    [...main.querySelectorAll('button, input, select, textarea')].filter((node) => (
      (node.textContent ?? '').trim() === '' && !node.getAttribute('aria-label')
      && (node as HTMLInputElement).labels?.length !== 1
    )).length
  ));
  expect(unnamed).toBe(0);
});
