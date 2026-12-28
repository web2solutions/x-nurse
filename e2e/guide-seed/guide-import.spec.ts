import { expect, test } from '@playwright/test';
import pg from 'pg';
import { api } from '../support';
import { origins, ptSite } from '../origins';

// XNU-135 (006/FR-004, FR-005, NFR-005; AGENTS.md section 9): the peptide-guide seed end to
// end. `bun run seed:guides`, the command of a release, imported seed/peptide-guide.json
// into this suite's isolated database before the API started (035/T-035). The proof reads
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

  // 101 published peptides in the change set, every one categorized and served.
  expect(products).toHaveLength(101);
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
  await page.goto(`${ptSite(origins.site, '/peptideos')}/dsip`);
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

test('the corrected adamax and igf-des records publish the sequence mass (013/AC-004.1, AC-004.2)', async ({ request, page }) => {
  const adamax = await request.get(`${api}/v1/public/catalog/products/adamax`);
  expect(adamax.status()).toBe(200);
  const adamaxBody = await adamax.json() as {
    guide: { scalars: Record<string, string | number | null> } | null;
  };
  expect(adamaxBody.guide?.scalars.aminoAcidSequence).toBe('Ac-Met-Glu-His-Phe-Pro-Gly-Pro-AdGly-NH2');
  expect(adamaxBody.guide?.scalars.molarMass).toBe(1046.25);
  expect(adamaxBody.guide?.scalars.moleculeStructure).toBeNull();
  expect(adamaxBody.guide?.scalars.moleculeSource).toBeNull();

  const igf = await request.get(`${api}/v1/public/catalog/products/igf-des`);
  expect(igf.status()).toBe(200);
  const igfBody = await igf.json() as {
    guide: {
      scalars: Record<string, string | number | null>;
      texts: { description: { en: string | null; pt: string | null } };
    } | null;
  };
  expect(igfBody.guide?.scalars.molarMass).toBe(7371.46);
  expect(igfBody.guide?.scalars.moleculeStructure).toBeNull();
  expect(igfBody.guide?.scalars.moleculeSource).toBeNull();
  expect(igfBody.guide?.texts.description.pt).toContain('A dose deste item não está no cadastro.');

  await page.goto(`${ptSite(origins.site, '/peptideos')}/adamax`);
  await expect(page.getByRole('heading', { name: 'Adamax', exact: true })).toBeVisible();
  await expect(page.getByText('1046.25 g/mol').first()).toBeVisible();
  await expect(page.getByText('PubChem 3D')).toHaveCount(0);
  await expect(page.getByText('Benzyl Alcohol')).toHaveCount(0);
});

test('the modified ss-31 chain stays published at its stored mass (013/AC-001.2, XNU-262)', async ({ request, page }) => {
  const response = await request.get(`${api}/v1/public/catalog/products/ss-31`);
  expect(response.status()).toBe(200);
  const body = await response.json() as {
    guide: { scalars: Record<string, string | number | null> } | null;
  };
  expect(body.guide?.scalars.aminoAcidSequence).toBe('H-D-Arg-Dmt-Lys-Phe-NH2');
  expect(body.guide?.scalars.molarMass).toBe(639.8);

  await page.goto(`${ptSite(origins.site, '/peptideos')}/ss-31`);
  await expect(page.getByRole('heading', { name: 'SS-31', exact: true })).toBeVisible();
  await expect(page.getByText('639.8 g/mol').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sequência de aminoácidos em 3D' })).toBeVisible();
  await expect(page.getByText('4 aminoácidos').first()).toBeVisible();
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
    expect(counts.rows[0]).toEqual({ total: 105, published: 101, uncategorized: 0 });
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
