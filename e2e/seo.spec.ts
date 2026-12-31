import { expect, test as base } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';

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
  SARM: 'sarms',
  sarm: 'sarms',
  supplement: 'suplementos',
  supply: 'controle-de-danos',
}[type] ?? null);

// 024/T-008. Each independent machine starts with an empty database. Another test
// may archive its own product while this one reads the canonical URL.
const test = base.extend<{ product: PublicProduct }>({
  product: async ({ request }, use) => {
    const published = await publishProduct(request, {
      sealedShelfDays: null, reconstitutedShelfDays: null,
    });
    try {
      const listing = await request.get(`${api}/v1/public/catalog/products`);
      expect(listing.ok()).toBeTruthy();
      const { products } = await listing.json() as { products: PublicProduct[] };
      const product = products.find((p) => p.slug === published.slug && sectionOf(p.type));
      expect(product, 'the shared catalog publishes at least one product').toBeTruthy();
      if (!product) throw new Error('The published SEO product is missing.');
      await use(product);
    } finally {
      await published.archive();
    }
  },
});

test('AC-017.1 a product page declares canonical, title, description, sharing preview, and structured data', async ({ page, product }) => {
  const section = sectionOf(product.type) as string;
  const productPath = ptPublicPath(`/${section}/${product.slug}`);
  await page.goto(`${ptSite(site, `/${section}/${product.slug}`)}`);

  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveAttribute('href', new RegExp(`${productPath}$`, 'u'));

  await expect(page).toHaveTitle(/.+/u);
  const description = page.locator('meta[name="description"]');
  await expect(description).toHaveAttribute('content', /.+/u);

  const ogTitle = page.locator('meta[property="og:title"]');
  await expect(ogTitle).toHaveAttribute('content', /.+/u);
  const ogDescription = page.locator('meta[property="og:description"]');
  await expect(ogDescription).toHaveAttribute('content', /.+/u);
  const ogUrl = page.locator('meta[property="og:url"]');
  await expect(ogUrl).toHaveAttribute('content', new RegExp(`${productPath}$`, 'u'));

  const jsonLd = page.locator('script[type="application/ld+json"]');
  await expect(jsonLd.first()).toBeAttached();
  const data = JSON.parse(await jsonLd.first().innerText()) as { '@context': string };
  expect(data['@context']).toBe('https://schema.org');

  await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
  await expect(page.locator('link[rel="alternate"][hreflang="pt"]')).toHaveCount(1);
});

// One test for each page, so that a slow machine has the whole time limit for each of them.
[
  '/', '/busca', '/calculadoras', '/glossario', '/termos', '/privacidade',
  '/exercicios', '/programas', '/stacks', '/guia/alimentos',
].forEach((path) => {
  test(`AC-017.1 the fixed page ${path} declares a canonical and a sharing preview`, async ({ page }) => {
    // Dev webpack compiles the route on its first visit (024/T-008).
    test.slow(!process.env.CI && process.env.E2E_SITE_PRODUCTION !== '1', 'Cold local builds');
    await page.goto(ptSite(site, path));
    const canonical = page.locator('link[rel="canonical"]');
    const publicPath = ptPublicPath(path);
    await expect(canonical).toHaveAttribute('href', new RegExp(`${publicPath === '/pt' ? '/pt/?$' : `${publicPath}$`}`, 'u'));
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/u);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /.+/u);
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="pt"]')).toHaveCount(1);
  });
});

test('AC-018.1 the page list covers the indexable pages once and the robots policy keeps internal routes out', async ({ request, product }) => {
  const section = sectionOf(product.type) as string;

  const sitemap = await request.get(`${site}/sitemap.xml`);
  expect(sitemap.ok()).toBeTruthy();
  const body = await sitemap.text();

  const listed = [`/${section}/${product.slug}`, `/${section}`, '/termos', '/privacidade', '/busca', '/calculadoras', '/glossario'];
  listed.forEach((path) => {
    expect(body, `sitemap lists pt ${path}`).toContain(`${ptPublicPath(path)}</loc>`);
    expect(body, `sitemap lists en ${path}`).toContain(`${ptPublicPath(path).replace('/pt/', '/en/')}</loc>`);
  });
  const occurrences = body.split(`${ptPublicPath(`/${section}/${product.slug}`)}</loc>`).length - 1;
  expect(occurrences, 'Portuguese product page appears once').toBe(1);
  // Internal routes never join the page list (005/FR-018).
  expect(body).not.toContain('/internal');

  const robots = await request.get(`${site}/robots.txt`);
  expect(robots.ok()).toBeTruthy();
  const policy = await robots.text();
  expect(policy).toContain('Disallow: /internal');
  expect(policy).toContain('sitemap.xml');
});
