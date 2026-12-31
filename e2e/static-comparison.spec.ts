import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { publishProduct } from './support';

// 039/AC-001.2 (XNU-571): one file answers every pair of a section, and the browser reads the pair
// from the address and the data from the public API, which reads the real database.

const { site, api } = origins;
const noDates = { sealedShelfDays: null, reconstitutedShelfDays: null };

test('039/AC-001.2 any pair of published products is compared in the browser', async ({ page, request }) => {
  const first = await publishProduct(request, noDates);
  const second = await publishProduct(request, noDates);
  try {
    const read = page.waitForResponse((response) => (
      response.url() === `${api}/v1/public/catalog/products/${first.slug}`));
    await page.goto(`${site}/pt/peptides/compare/${first.slug}-vs-${second.slug}`);
    expect((await read).status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${first.name} × ${second.name}`);
    await expect(page.getByRole('table', { name: 'Comparação dos dados publicados' })).toBeVisible();
    await expect(page).toHaveTitle(/Comparar produtos/u);
  } finally {
    await first.archive();
    await second.archive();
  }
});

test('039/AC-001.2 a pair with an unknown product says not found', async ({ page }) => {
  await page.goto(`${site}/en/peptides/compare/no-such-one-vs-no-such-two`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Comparison not found');
  await expect(page.getByRole('link', { name: 'Back to catalog' })).toHaveAttribute('href', '/en/peptides');
});

test('023/AC-002.11 without scripts a list says filtering needs them', async ({ browser, request }) => {
  const published = await publishProduct(request, noDates);
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(`${site}/pt/peptides`);
    // The text search of Playwright skips the content of noscript.
    const notice = page.locator('noscript p');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText('Filtrar e buscar precisa de JavaScript.');
  } finally {
    await context.close();
    await published.archive();
  }
});

test('039/FR-001 each language has a not-found page that the generator keeps', async ({ page }) => {
  const answer = await page.goto(`${site}/pt/404`);
  expect(answer?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página não encontrada');
});
