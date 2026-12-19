import { expect, test } from '@playwright/test';
import pg from 'pg';
import { api } from '../support';
import { origins } from '../origins';

// XNU-135 (006/FR-004, FR-005, NFR-005; AGENTS.md section 9): the peptide-guide seed end to
// end. The API of this suite booted with GUIDE_SEED on, so seed/peptide-guide.json was
// imported into this suite's isolated database by the real serve.ts path. The proof reads
// the guide through the public API, through the real site screen, and at the Postgres
// boundary: every published guide peptide is served — including the eleven whose category
// the source states only in the guideCategory scalar — and no e2e row exists in the catalog.

const databaseUrl = process.env.MIGRATION_DATABASE_URL;

test('the seeded guide serves every published peptide, DSIP included, with zero e2e rows', async ({ request }) => {
  const listing = await request.get(`${api}/v1/public/catalog/products?type=peptide`);
  expect(listing.status()).toBe(200);
  const { products } = await listing.json() as {
    products: { slug: string; name: string; categoryId: string | null }[];
  };

  // 98 published guides in the change set, every one categorized and served.
  expect(products).toHaveLength(98);
  expect(products.map((product) => product.slug)).toContain('dsip');
  expect(products.every((product) => product.categoryId !== null)).toBe(true);

  // The catalog stays fail-closed against test data (XNU-135 finding): no e2e naming at all.
  expect(products.some((product) => /^e2e[ -]/iu.test(product.name))).toBe(false);
});

test('the DSIP guide answers the public API with the source facts', async ({ request }) => {
  const response = await request.get(`${api}/v1/public/catalog/products/dsip`);
  expect(response.status()).toBe(200);
  const product = await response.json() as {
    slug: string;
    name: string;
    categoryId: string | null;
    guide: { scalars: Record<string, string | number | null> } | null;
  };
  expect(product.slug).toBe('dsip');
  expect(product.categoryId).not.toBeNull();
  expect(product.guide).not.toBeNull();
  expect(product.guide?.scalars.halfLife).toBe('15 minutes');
});

test('the DSIP page renders the imported guide on the real site', async ({ page }) => {
  await page.goto(`${origins.site}/peptideos/dsip`);
  await expect(page.getByRole('heading', { name: 'DSIP', exact: true })).toBeVisible();
  await expect(page.getByText('Indutor do sono delta').first()).toBeVisible();
  const summary = page.getByTestId('product-summary');
  await expect(summary).toBeVisible();
  await expect(summary).not.toBeEmpty();
});

test('the seeded BPC-157 row keeps dose, vial, and protocol levels for the estimate', async ({ request }) => {
  const response = await request.get(`${api}/v1/public/catalog/products/bpc-157`);
  expect(response.status()).toBe(200);
  const product = await response.json() as {
    facts: { commonDose: string | null; vialSize: string | null };
    guide: {
      scalars: { offeredVialMg?: string | null };
      protocolTiers: unknown[] | null;
    } | null;
  };
  expect(product.facts.commonDose).toBe('500 mcg');
  expect(product.facts.vialSize).toBe('10 mg');
  expect(product.guide?.protocolTiers?.length ?? 0).toBeGreaterThan(0);
  expect(product.guide?.scalars.offeredVialMg).toBe('2, 5, 10, 20');
});

test('the import landed in Postgres, not in a runtime fake', async () => {
  test.skip(!databaseUrl, 'MIGRATION_DATABASE_URL is required for the boundary proof');
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const counts = await client.query(
      `SELECT count(*)::integer AS total,
              count(*) FILTER (WHERE published_at IS NOT NULL)::integer AS published,
              count(*) FILTER (WHERE category_id IS NULL)::integer AS uncategorized
         FROM products WHERE type = 'peptide'`,
    );
    expect(counts.rows[0]).toEqual({ total: 102, published: 98, uncategorized: 0 });
    const dsip = await client.query(
      `SELECT p.slug, c.slug AS category
         FROM products p JOIN product_categories c ON c.id = p.category_id
        WHERE p.slug = 'dsip'`,
    );
    expect(dsip.rows[0]?.category).toBe('delta-sleep-inducing-compound');
  } finally {
    await client.end();
  }
});
