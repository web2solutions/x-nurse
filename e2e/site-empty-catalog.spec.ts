import { expect, test, type Page } from '@playwright/test';
import { origins } from './origins';
import { publishProduct } from './support';

// XNU-99, 005/FR-002, AC-002.4: a catalog with no published item is left out of the navigation,
// the footer, and the sitemap, and its address shows not-found. Publishing one item brings it
// back on the next load; archiving it hides the catalog again. Real site, real API, real Postgres.
//
// No other test publishes a supplement, so the supplement catalog starts empty. This test
// archives the one it publishes, which keeps that true for the next run.

const { api, site } = origins;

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

async function expectSupplementsHidden(page: Page) {
  await page.goto(`${site}/`);
  expect(await catalogLinks(page)).not.toContain('/suplementos');
  expect(await sitemapPaths(page)).not.toContain('/suplementos');
  const response = await page.goto(`${site}/suplementos`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  // The 404 page offers only catalogs that exist.
  await expect(page.locator('main a[href="/suplementos"]')).toHaveCount(0);
}

test('AC-002.4 an empty catalog is hidden and not-found until an item is published', async ({ page, request }) => {
  test.setTimeout(120_000);
  const start = await request.get(`${api}/v1/public/catalog/products?type=supplement`);
  const { products } = await start.json() as { products: unknown[] };
  expect(products, 'no other test may leave a published supplement behind').toEqual([]);

  await expectSupplementsHidden(page);

  const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const supplement = await publishProduct(request, noShelf, 'supplement');
  try {
    await page.goto(`${site}/`);
    await expect(page.locator('header nav').getByRole('link', { name: 'Suplementos' })).toBeVisible();
    expect(await catalogLinks(page)).toContain('/suplementos');
    expect(await sitemapPaths(page)).toContain('/suplementos');
    const listed = await page.goto(`${site}/suplementos`);
    expect(listed?.status()).toBe(200);
    await expect(page.getByRole('link', { name: new RegExp(supplement.name, 'u') })).toBeVisible();
  } finally {
    await supplement.archive();
  }

  await expectSupplementsHidden(page);
});

test('the home shows no invented doses, stock, or ranking', async ({ page, request }) => {
  const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const peptide = await publishProduct(request, noShelf);
  await page.goto(`${site}/`);
  const main = page.locator('main');
  // The old hero preview named a household, doses, and stock figures that no one recorded.
  await expect(main.getByText('Casa Ribeiro')).toHaveCount(0);
  await expect(main.locator('section').first().getByText(/\d+ mcg/u)).toHaveCount(0);
  await expect(main.getByText('Mais consultados')).toHaveCount(0);
  await expect(main.getByRole('heading', { name: 'Publicados no catálogo' })).toBeVisible();
  await expect(main.getByLabel('Como funciona')).toBeVisible();
  // A real published product is what the catalog section lists.
  await page.goto(`${site}/peptideos?q=${encodeURIComponent(peptide.name)}`);
  await expect(page.getByRole('link', { name: new RegExp(peptide.name, 'u') })).toBeVisible();
});
