import { expect, test } from '@playwright/test';
import { origins } from './origins';

// XNU-55 (005/FR-017, FR-018; amendment 2026-12-17 — single-language product, so no language
// alternates are asserted): every indexable page declares a canonical address, a title, a
// description, and a social sharing preview; product pages also carry structured data; the page
// list and the robots policy cover every indexable page and keep the internal routes out.
// Real screens, real API, real Postgres.

const { api, site } = origins;

type PublicProduct = { slug: string; type: string; updatedAt: string };

const sectionOf = (type: string): string | null => ({
  peptide: 'peptideos',
  steroid: 'esteroides',
  sarm: 'sarms',
  supplement: 'suplementos',
  supply: 'controle-de-danos',
}[type] ?? null);

async function firstProduct(request: import('@playwright/test').APIRequestContext) {
  const listing = await request.get(`${api}/v1/public/catalog/products`);
  expect(listing.ok()).toBeTruthy();
  const { products } = await listing.json() as { products: PublicProduct[] };
  const product = products.find((p) => sectionOf(p.type));
  expect(product, 'the shared catalog publishes at least one product').toBeTruthy();
  return product as PublicProduct;
}

test('AC-017.1 a product page declares canonical, title, description, sharing preview, and structured data', async ({ page, request }) => {
  const product = await firstProduct(request);
  const section = sectionOf(product.type) as string;
  await page.goto(`${site}/${section}/${product.slug}`);

  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute('href', new RegExp(`/${section}/${product.slug}$`, 'u'));

  await expect(page).toHaveTitle(/.+/u);
  const description = page.locator('meta[name="description"]');
  await expect(description).toHaveAttribute('content', /.+/u);

  const ogTitle = page.locator('meta[property="og:title"]');
  await expect(ogTitle).toHaveAttribute('content', /.+/u);
  const ogDescription = page.locator('meta[property="og:description"]');
  await expect(ogDescription).toHaveAttribute('content', /.+/u);
  const ogUrl = page.locator('meta[property="og:url"]');
  await expect(ogUrl).toHaveAttribute('content', new RegExp(`/${section}/${product.slug}$`, 'u'));

  const jsonLd = page.locator('script[type="application/ld+json"]');
  await expect(jsonLd.first()).toBeAttached();
  const data = JSON.parse(await jsonLd.first().innerText()) as { '@context': string };
  expect(data['@context']).toBe('https://schema.org');

  // Single-language product (amendment 2026-12-17): no language alternates.
  await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0);
});

test('AC-017.1 the fixed pages declare a canonical and a sharing preview', async ({ page }) => {
  const paths = ['/', '/busca', '/calculadoras', '/glossario', '/termos', '/privacidade'];
  await paths.reduce(async (previous, path) => {
    await previous;
    await page.goto(`${site}${path}`);
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveAttribute('href', new RegExp(`${path === '/' ? '/?$' : `${path}$`}`, 'u'));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/u);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /.+/u);
  }, Promise.resolve());
});

test('AC-018.1 the page list covers the indexable pages once and the robots policy keeps internal routes out', async ({ request }) => {
  const product = await firstProduct(request);
  const section = sectionOf(product.type) as string;

  const sitemap = await request.get(`${site}/sitemap.xml`);
  expect(sitemap.ok()).toBeTruthy();
  const body = await sitemap.text();

  const listed = [`/${section}/${product.slug}`, `/${section}`, '/termos', '/privacidade', '/busca', '/calculadoras', '/glossario'];
  listed.forEach((path) => expect(body, `sitemap lists ${path}`).toContain(`${path}</loc>`));
  // Each page listed once (single-language amendment 2026-12-17: no duplicate per language).
  const occurrences = body.split(`/${section}/${product.slug}</loc>`).length - 1;
  expect(occurrences, 'product page appears exactly once').toBe(1);
  // Internal routes never join the page list (005/FR-018).
  expect(body).not.toContain('/internal');

  const robots = await request.get(`${site}/robots.txt`);
  expect(robots.ok()).toBeTruthy();
  const policy = await robots.text();
  expect(policy).toContain('Disallow: /internal');
  expect(policy).toContain('sitemap.xml');
});
