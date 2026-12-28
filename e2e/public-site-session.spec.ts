import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { confirmationLink, expectNoSensitiveClientStorage, publishProduct } from './support';
import { origins, ptSite } from './origins';
import {
  db, memberPassword, newEmail, signUpMember,
} from './training-support';
import { seedFood } from './nutrition-support';

// XNU-218 / spec 005: public-site handoff, signed-in header, comparison routes, tray memory,
// CORS, and live home counts. Real site, real app, real API, real Postgres.

const { api, site, web } = origins;
const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };

async function signInFromReturn(page: Page, email: string): Promise<void> {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(memberPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function expectProductSelected(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('dialog', { name: 'Adicionar item' })).toBeVisible();
  await expect(page.getByLabel('Produto')).toHaveValue(name);
}

test('005/AC-006.3 a signed-in customer opens inventory with the product selected', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, noShelf);
  const email = newEmail('handoff-in');
  try {
    await signUpMember(request, email);
    await page.goto(`${web}/entrar`);
    await signInFromReturn(page, email);
    await expect(page).toHaveURL(/\/hoje$/u);
    await page.goto(`${ptSite(site, '/peptideos')}/${product.slug}`);
    await page.getByRole('link', { name: 'Adicionar ao meu estoque' }).click();
    await expect(page).toHaveURL(new RegExp(`/estoque\\?adicionar=${product.slug}$`, 'u'));
    await expectProductSelected(page, product.name);
    await expect(page.getByTestId('inventory-row')).toHaveCount(0);
  } finally {
    await product.archive();
  }
});

test('005/AC-006.2 a signed-out customer signs in and keeps the product selected', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, noShelf);
  const email = newEmail('handoff-login');
  try {
    await signUpMember(request, email);
    await page.goto(`${ptSite(site, '/peptideos')}/${product.slug}`);
    await page.getByRole('link', { name: 'Adicionar ao meu estoque' }).click();
    await expect(page).toHaveURL(/\/entrar\?retorno=/u);
    await signInFromReturn(page, email);
    await expect(page).toHaveURL(new RegExp(`/estoque\\?adicionar=${product.slug}$`, 'u'));
    await expectProductSelected(page, product.name);
  } finally {
    await product.archive();
  }
});

test('005/AC-006.1 a visitor signs up and the product stays selected', async ({ page, request }) => {
  test.setTimeout(240_000);
  const product = await publishProduct(request, noShelf);
  const email = `e2e-${randomUUID()}@example.test`;
  try {
    await page.goto(`${ptSite(site, '/peptideos')}/${product.slug}`);
    await page.getByRole('link', { name: 'Adicionar ao meu estoque' }).click();
    await expect(page).toHaveURL(/\/entrar\?retorno=/u);
    await page.getByRole('link', { name: 'Criar conta grátis' }).click();
    await expect(page).toHaveURL(/\/criar-conta\?retorno=/u);
    await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible();
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(memberPassword);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
    const confirmed = await page.context().newPage();
    await confirmed.goto(await confirmationLink(request, email));
    await expect(confirmed.getByText('E-mail confirmado')).toBeVisible();
    await confirmed.getByRole('link', { name: 'Ir para entrar' }).click();
    await signInFromReturn(confirmed, email);
    await expect(confirmed).toHaveURL(new RegExp(`/estoque\\?adicionar=${product.slug}$`, 'u'));
    await expectProductSelected(confirmed, product.name);
    await confirmed.close();
  } finally {
    await product.archive();
  }
});

test('005/AC-006.4 an unknown product name is refused and nothing is selected', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = newEmail('handoff-miss');
  await signUpMember(request, email);
  await page.goto(`${web}/entrar`);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/hoje$/u);
  await page.goto(`${web}/estoque?adicionar=produto-que-nao-existe`);
  await expect(page.getByRole('alert')).toContainText('Produto não encontrado no catálogo.');
  await expect(page.getByRole('dialog', { name: 'Adicionar item' })).toHaveCount(0);
});

test('005/AC-006.5 an absolute return path opens today', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = newEmail('handoff-abs');
  await signUpMember(request, email);
  await page.goto(`${web}/entrar?retorno=${encodeURIComponent('https://evil.example/')}`);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/hoje$/u);
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await page.goto(`${web}/entrar?retorno=${encodeURIComponent('//evil.example')}`);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('005/FR-006 a home tile keeps its destination through sign-in', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = newEmail('handoff-tile');
  await signUpMember(request, email);
  await page.goto(ptSite(site, '/'));
  await page.locator('#apps').getByRole('link', { name: /Estoque/u }).first().click();
  await expect(page).toHaveURL(/\/entrar\?retorno=/u);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/estoque$/u);
});

test('005/AC-007.1 two steroids compare on their own address', async ({ page, request }) => {
  test.setTimeout(180_000);
  const first = await publishProduct(request, noShelf, 'steroid');
  const second = await publishProduct(request, noShelf, 'steroid');
  try {
    await page.goto(`${ptSite(site, '/esteroides')}?q=E2E+Vial`);
    await page.getByRole('button', { name: `Comparar ${first.name}` }).click();
    await page.getByRole('button', { name: `Comparar ${second.name}` }).click();
    const tray = page.getByRole('complementary', { name: 'Comparação' });
    await tray.getByRole('link', { name: 'Comparar agora' }).click();
    await expect(page).toHaveURL(new RegExp(`/pt/steroids/compare/(${first.slug}-vs-${second.slug}|${second.slug}-vs-${first.slug})$`, 'u'));
    await expect(page.locator('[data-design="public-compare"]')).toBeVisible();
    await expectNoSensitiveClientStorage(page);
  } finally {
    await first.archive();
    await second.archive();
  }
});

test('005/AC-024.1 the comparison tray writes no browser storage', async ({ page, request }) => {
  test.setTimeout(180_000);
  const first = await publishProduct(request, noShelf);
  const second = await publishProduct(request, noShelf);
  try {
    const client = await db();
    try {
      await client.query(
        `UPDATE products SET category_id = (
           SELECT category_id FROM products WHERE slug = $1
         ) WHERE slug = $2`,
        [first.slug, second.slug],
      );
    } finally {
      await client.end();
    }
    await page.goto(`${ptSite(site, '/peptideos')}?categoria=cat-${first.slug.replace(/^e2e-/u, '')}`);
    const opening = page.locator('[data-board="desktop"]');
    const front = (name: string) => opening.getByRole('list', { name: 'Peptídeos', exact: true })
      .getByRole('button', { name: new RegExp(name, 'u') }).click();
    await front(first.name);
    await opening.getByRole('button', { name: `Comparar ${first.name}` }).click();
    await front(second.name);
    await opening.getByRole('button', { name: `Comparar ${second.name}` }).click();
    await expect(page.getByRole('complementary', { name: 'Comparação' })).toBeVisible();
    await expectNoSensitiveClientStorage(page);
    const cookies = await page.context().cookies(site);
    expect(cookies.filter((cookie) => cookie.name.startsWith('x-coach') || cookie.name.startsWith('xn_'))).toEqual([]);
  } finally {
    await first.archive();
    await second.archive();
  }
});

test('005/AC-033.1 an anonymous visitor sees sign-in and account creation', async ({ page }) => {
  await page.goto(ptSite(site, '/'));
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Criar conta grátis' }).first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  // 005/AC-035.4: a phone keeps account creation on the row and sign-in in the menu.
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Criar conta grátis' }).first()).toBeVisible();
});

test('005/AC-033.2 AC-033.3 AC-033.4 a signed-in customer sees the avatar menu and can sign out', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = newEmail('header');
  await signUpMember(request, email);
  await page.goto(`${web}/entrar`);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/hoje$/u);
  const renewal = (await page.context().cookies()).find((cookie) => cookie.name === '__Host-xn_renew');
  expect(renewal).toMatchObject({ httpOnly: true, secure: true, sameSite: 'None' });

  await page.goto(ptSite(site, '/'));
  await expect(page.getByRole('link', { name: 'Entrar' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Criar conta grátis' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ir para Hoje' }).first()).toBeVisible();
  await page.getByRole('button', { name: `Conta de ${email}` }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Hoje' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Estoque' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Agenda' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Treinos' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Nutrição' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Meu perfil' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Configurações' })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Criar conta grátis' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Começar grátis' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir para Hoje' })).toHaveCount(0);
});

test('005/AC-033.3 XNU-239 catalog sign-out still ends the session after another tab renews', async ({ page, request, context }) => {
  test.setTimeout(180_000);
  const email = newEmail('header-csrf');
  await signUpMember(request, email);
  await page.goto(`${web}/entrar`);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  await page.goto(`${ptSite(site, '/peptideos')}`);
  await expect(page.getByRole('button', { name: `Conta de ${email}` })).toBeVisible();

  const other = await context.newPage();
  await other.goto(`${web}/hoje`);
  await expect(other).toHaveURL(/\/hoje$/u);
  // Wait until renewal finishes. Closing the tab on the URL alone can abort
  // Set-Cookie after the server has already replaced the credential (XNU-239).
  await expect(other.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await other.close();

  await page.bringToFront();
  await expect(page.getByRole('button', { name: `Conta de ${email}` })).toBeVisible();
  await page.getByRole('button', { name: `Conta de ${email}` }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByText('Não foi possível sair. Tente de novo.')).toHaveCount(0);

  await page.goto(`${web}/hoje`);
  await expect(page).toHaveURL(/\/entrar/u);
});

test('005/AC-033.3 XNU-261 a refused catalog sign-out keeps the session and shows the English alert', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = newEmail('header-signout-fail');
  await publishProduct(request, noShelf);
  await signUpMember(request, email);
  await page.goto(`${web}/entrar`);
  await signInFromReturn(page, email);
  await expect(page).toHaveURL(/\/hoje$/u);

  await page.goto(`${ptSite(site, '/peptideos')}`);
  await expect(page.getByRole('button', { name: `Conta de ${email}` })).toBeVisible();
  await expect(page.getByRole('heading', { name: /peptídeos?/iu })).toBeVisible();
  await page.route(`${api}/v1/app/auth/sign-out`, (route) => route.fulfill({
    status: 500,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'internal', fields: [] }),
  }));
  await page.getByRole('button', { name: `Conta de ${email}` }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Não foi possível sair. Tente de novo.' }))
    .toHaveText('Não foi possível sair. Tente de novo.');
  await expect(page.getByRole('button', { name: `Conta de ${email}` })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /peptídeos?/iu })).toBeVisible();

  await page.goto(`${web}/hoje`);
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();

  await page.goto(`${ptSite(site, '/peptideos')}`);
  await expect(page.getByRole('button', { name: `Conta de ${email}` })).toBeVisible();
  await expect(page.getByRole('heading', { name: /peptídeos?/iu })).toBeVisible();
  await page.unroute(`${api}/v1/app/auth/sign-out`);
  await page.getByRole('button', { name: `Conta de ${email}` }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Criar conta grátis' })).toBeVisible();

  await page.goto(`${web}/hoje`);
  await expect(page).toHaveURL(/\/entrar/u);
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
});

test('005/AC-033.2 XNU-239 the catalog header follows a sign-in in another tab', async ({ page, request, context }) => {
  test.setTimeout(180_000);
  const email = newEmail('header-sync');
  await signUpMember(request, email);
  await page.goto(`${ptSite(site, '/peptideos')}`);
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();

  const other = await context.newPage();
  await other.goto(`${web}/entrar`);
  await signInFromReturn(other, email);
  await expect(other).toHaveURL(/\/hoje$/u);

  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button', { name: `Conta de ${email}` })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Entrar' })).toHaveCount(0);
  await other.close();
});

/** Public food ids from GET /v1/public/alimentos. The home count is this list's length. */
async function publicFoodIds(request: APIRequestContext): Promise<string[]> {
  const response = await request.get(`${api}/v1/public/alimentos`);
  expect(response.ok()).toBe(true);
  const payload: unknown = await response.json();
  expect(payload && typeof payload === 'object' && 'foods' in payload).toBe(true);
  if (!payload || typeof payload !== 'object' || !('foods' in payload) || !Array.isArray(payload.foods)) {
    return [];
  }
  return payload.foods.map((food) => {
    expect(food && typeof food === 'object' && 'id' in food && typeof food.id === 'string').toBe(true);
    if (!food || typeof food !== 'object' || !('id' in food) || typeof food.id !== 'string') {
      throw new Error('Public food row is incomplete.');
    }
    return food.id;
  });
}

test('005/AC-034.1 the home food count updates after a food is published', async ({ page, request }) => {
  test.setTimeout(180_000);
  const client = await db();
  try {
    await seedFood(client, {
      namePt: `Live ${randomUUID().slice(0, 8)}`,
      category: 'Outros',
      nutrients: { calories: 100 },
      confirmedFields: ['calories'],
    });
    await page.goto(ptSite(site, '/'));
    const food = page.locator('[data-live-count="food"]').first();
    await expect(food).toBeVisible();
    // Other cases on the same database publish and retire foods, so the home
    // count must follow the current public list, not a fixed increase of one.
    const publishedId = await seedFood(client, {
      namePt: `Live ${randomUUID().slice(0, 8)}`,
      category: 'Outros',
      nutrients: { calories: 90 },
      confirmedFields: ['calories'],
    });
    await expect.poll(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      const ids = await publicFoodIds(request);
      if (!ids.includes(publishedId)) return false;
      const shown = Number((await food.innerText()).replace(/\D/gu, ''));
      return shown === ids.length;
    }).toBe(true);
  } finally {
    await client.end();
  }
});

test('005/AC-034.2 a failed live read keeps the first-paint counts', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(ptSite(site, '/'));
  const food = page.locator('[data-live-count="food"]').first();
  await expect(food).toBeVisible();
  const before = await food.innerText();
  expect(Number(before.replace(/\D/gu, ''))).toBeGreaterThan(0);
  await page.route(`${api}/**`, (route) => route.abort());
  const failed = page.waitForEvent('requestfailed', {
    predicate: (request) => request.url().startsWith(api),
  });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await failed;
  await expect(food).toHaveText(before);
  await expect(page.locator('[data-live-count]').filter({ hasText: /^0 /u })).toHaveCount(0);
});

test('decision 0030 CORS allows the site and refuses a foreign origin', async ({ request }) => {
  const allowed = await request.get(`${api}/v1/health`, { headers: { origin: site } });
  expect(allowed.headers()['access-control-allow-origin']).toBe(site);
  expect(allowed.headers()['access-control-allow-credentials']).toBe('true');
  const foreign = await request.get(`${api}/v1/health`, { headers: { origin: 'https://evil.example' } });
  expect(foreign.headers()['access-control-allow-origin']).toBeUndefined();
});
