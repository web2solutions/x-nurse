import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ptPublicPath, ptSite } from '../origins';
import { operatorSession, publishProduct, signUpCustomer } from '../support';
import { db, seedExercise } from '../training-support';

// XNU-112: the empty-catalog states, proven on the isolated database of
// `bun run e2e:empty-catalog`, where no suite publishes a product. Real screens, real API,
// real Postgres. The site test publishes one supplement and archives it again, so the
// database is back to no published product when it ends.

const { api, site } = origins;
const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };

async function catalogLinks(page: Page): Promise<string[]> {
  return page.locator('header nav a, footer a').evaluateAll(
    (anchors) => anchors.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''),
  );
}

async function sitemapPaths(page: Page): Promise<string[]> {
  const response = await page.request.get(`${site}/sitemap.xml`);
  expect(response.status()).toBe(200);
  const xml = await response.text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => new URL(match[1]!).pathname);
}

async function expectHidden(page: Page, legacy: '/peptideos' | '/suplementos' | '/controle-de-danos') {
  const publicPath = ptPublicPath(legacy);
  await page.goto(ptSite(site, '/'));
  expect(await catalogLinks(page)).not.toContain(publicPath);
  expect(await sitemapPaths(page)).not.toContain(publicPath);
  const response = await page.goto(ptSite(site, legacy));
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  // The 404 page offers only catalogs that exist.
  await expect(page.locator(`main a[href="${publicPath}"]`)).toHaveCount(0);
}

/** 005/AC-028.2: no published item, no guide address, no link, and no sitemap entry. */
async function expectNoGuide(page: Page, legacy: '/guia' | '/guia/peptideos') {
  const publicPath = ptPublicPath(legacy);
  await page.goto(ptSite(site, '/'));
  expect(await catalogLinks(page)).not.toContain(publicPath);
  expect(await sitemapPaths(page)).not.toContain(publicPath);
  expect((await page.goto(ptSite(site, legacy)))?.status()).toBe(404);
}

async function expectNoCatalog(page: Page) {
  await expectNoGuide(page, '/guia');
  await expectNoGuide(page, '/guia/peptideos');
  await expectHidden(page, '/peptideos');
  await expectHidden(page, '/suplementos');
  await expectHidden(page, '/controle-de-danos');
}

test.beforeEach(async ({ request }) => {
  const response = await request.get(`${api}/v1/public/catalog/products`);
  expect(response.status()).toBe(200);
  const { products } = await response.json() as { products: unknown[] };
  expect(products, 'the isolated catalog database must have no published product').toEqual([]);
});

test('007/AC-015.2 empty training catalogs explain the absence and stay out of the sitemap', async ({ page }) => {
  await page.goto(`${ptSite(site, '/exercicios')}`);
  await expect(page.getByTestId('empty-exercises')).toContainText('Nenhum exercício público disponível');
  expect(await page.content()).toContain('noindex');
  await page.goto(`${ptSite(site, '/programas')}`);
  await expect(page.getByTestId('empty-programs')).toContainText('Nenhum programa público disponível');
  expect(await page.content()).toContain('noindex');
  expect(await sitemapPaths(page)).not.toContain(ptPublicPath('/exercicios'));
  expect(await sitemapPaths(page)).not.toContain(ptPublicPath('/programas'));
});

test('XNU-102 add item explains that no product is published yet', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  const empty = page.getByTestId('no-published-products');
  await expect(empty.getByRole('heading', { name: 'Nenhum produto publicado no catálogo' })).toBeVisible();
  await expect(empty).toContainText('Assim que a equipe publicar um produto, ele aparece aqui.');
  // No impossible submission: neither the product field nor the save button is offered.
  await expect(page.getByLabel('Produto')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Salvar item' })).toHaveCount(0);
  await empty.getByRole('button', { name: 'Fechar' }).click();
  await expect(empty).toHaveCount(0);
});

test('AC-002.4 with nothing published the site lists no catalog until an item is', async ({ page, request }) => {
  test.setTimeout(180_000);
  await expectNoCatalog(page);
  // The home offers no catalog search and no published section while nothing is published.
  await page.goto(ptSite(site, '/'));
  const main = page.locator('main');
  await expect(main.getByRole('search')).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Abra a ficha antes de abrir o frasco.' })).toHaveCount(0);
  await expect(main.locator('#apps')).toBeVisible();

  const supplement = await publishProduct(request, noShelf, 'supplement');
  try {
    await page.goto(ptSite(site, '/'));
    await page.locator('header').getByRole('button', { name: 'Catálogos' }).click();
    await expect(page.locator('header nav').getByRole('link', { name: 'Suplementos' })).toBeVisible();
    expect(await catalogLinks(page)).toContain(ptPublicPath('/suplementos'));
    expect(await sitemapPaths(page)).toContain(ptPublicPath('/suplementos'));
    await expect(page.locator('main').getByRole('search')).toBeVisible();
    const mapLink = page.getByRole('navigation', { name: 'Mapa dos catálogos' })
      .locator('a[data-live-section="supplement"]');
    await expect(mapLink).toBeVisible();
    await expect(mapLink).toHaveAttribute('aria-label', /Suplementos: 1 ficha/u);
    await expect(page.locator('[data-live-section="supplement"]').nth(1)).toBeVisible();
    const listed = await page.goto(`${ptSite(site, '/suplementos')}`);
    expect(listed?.status()).toBe(200);
    await expect(page.getByRole('link', { name: new RegExp(supplement.name, 'u') })).toBeVisible();
    // A catalog stays hidden until an item of its own type is published.
    await expectHidden(page, '/peptideos');
    // The guide opens with the one published domain and names no other.
    await expectNoGuide(page, '/guia/peptideos');
    expect((await page.goto(`${ptSite(site, '/guia')}`))?.status()).toBe(200);
    await expect(page.getByTestId('domain-wheel').getByRole('button', { name: 'Peptídeos' })).toHaveCount(0);
    await page.goto(ptSite(site, '/'));
    await expect(page.getByRole('navigation', { name: 'Mapa dos catálogos' })
      .locator('a[data-live-section="supplement"]')).toBeVisible();
    await supplement.archive();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByRole('navigation', { name: 'Mapa dos catálogos' })
      .locator('a[data-live-section="supplement"]')).toBeHidden();
    await expect(page.locator('li[data-live-section="supplement"]')).toBeHidden();
  } finally {
    await supplement.archive();
  }

  await expectNoCatalog(page);
});

test('005/AC-052.2 the map omits an empty catalog, and the other groups keep their place', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  const supplement = await publishProduct(request, noShelf, 'supplement');
  const exercise = await seedExercise(client, { name: 'Remada do mapa', muscle: 'costas' });
  try {
    await page.goto(ptSite(site, '/'));
    const map = page.getByRole('navigation', { name: 'Mapa dos catálogos' });
    await expect(map.locator('a[data-live-section]')).toHaveCount(2);
    // No food is published, so the first group is absent, and the other two follow in their order.
    expect(await map.locator('[data-shelf]').evaluateAll((groups) => groups.map((group) => [
      group.getAttribute('data-shelf'),
      group.querySelector('a[data-live-section]')?.getAttribute('data-live-section'),
    ]))).toEqual([['take', 'supplement'], ['train', 'exercise']]);
  } finally {
    await client.query('DELETE FROM library_exercises WHERE id = $1', [exercise]);
    await client.end();
    await supplement.archive();
  }
});

/** Creates a food through the admin API; `retire` takes it off the public list the same way. */
async function publishFood(request: APIRequestContext, namePt: string) {
  const headers = await operatorSession(request, 'catalog editor');
  const foods = `${api}/v1/admin/nutrition/foods`;
  const created = await request.post(foods, {
    headers,
    data: {
      namePt,
      nameEn: null,
      category: 'Frutos do Mar',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: {
        calories: 208, protein: 20, carbohydrate: 0, fat: 13,
      },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json() as { id: string };
  return async () => {
    const retired = await request.post(`${foods}/${id}/retire`, { headers, data: {} });
    expect(retired.status(), await retired.text()).toBe(200);
  };
}

test('005/FR-034 the plate link to the foods follows the last food out and the next one in', async ({ page, request }) => {
  test.setTimeout(120_000);
  const publicFoods = '**/v1/public/alimentos';
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const retireFirst = await publishFood(request, 'Truta do prato');
  let retireSecond: (() => Promise<void>) | undefined;
  try {
    await page.goto(ptSite(site, '/'));
    const link = page.locator('[data-home-block="eat"] a[data-domain="food"]');
    await expect(link).toHaveText(/Ver os\s+1 alimento$/u);

    await retireFirst();
    // A read that fails proves nothing about the catalog, so the link stays (005/AC-034.2).
    await page.route(publicFoods, (route) => route.abort());
    const failed = page.waitForEvent('requestfailed', (asked) => asked.url().endsWith('/v1/public/alimentos'));
    await refresh();
    await failed;
    await expect(link).toHaveText(/Ver os\s+1 alimento$/u);
    await page.unroute(publicFoods);

    await expect(async () => {
      await refresh();
      await expect(link).toBeHidden({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });

    retireSecond = await publishFood(request, 'Sardinha do prato');
    await expect(async () => {
      await refresh();
      await expect(link).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 20_000 });
    await expect(link).toHaveText(/Ver os\s+1 alimento$/u);
  } finally {
    await retireFirst();
    await retireSecond?.();
  }
});
