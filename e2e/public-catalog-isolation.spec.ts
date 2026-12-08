import { expect, test } from '@playwright/test';
import pg from 'pg';
import { api, publishProduct } from './support';

// XNU-135: the e2e suites run on their own database (tools/e2e/local-database.mjs) and their
// seeds never reach the shared development database the local servers serve. The proof
// publishes a product through the real e2e stack — real screens are covered by
// site-publish.spec.ts — and then reads the shared database over its own connection: the
// seeded row must not be there, and no e2e naming pattern may exist in it at all. The
// assertion sits at the database boundary; the public catalog stays fail-closed without any
// runtime filter.
//
// Local proof only: SHARED_MIGRATION_DATABASE_URL is set by the local wrapper. In CI the
// database is dedicated to the job, so there is no shared database to check.

const shared = process.env.SHARED_MIGRATION_DATABASE_URL;

test.skip(!shared, 'local proof: CI already runs on a dedicated database');

test('a product published by the e2e stack never reaches the shared development database', async ({ request }) => {
  const { slug } = await publishProduct(request, {
    sealedShelfDays: null,
    reconstitutedShelfDays: null,
  });

  // The seed is real: the e2e stack serves it from its own database.
  const listing = await request.get(`${api}/v1/public/catalog/products?type=peptide`);
  expect(listing.status()).toBe(200);
  const { products } = await listing.json() as { products: { slug: string }[] };
  expect(products.map((product) => product.slug)).toContain(slug);

  const client = new pg.Client({ connectionString: shared });
  await client.connect();
  try {
    const seeded = await client.query(
      'SELECT count(*)::integer AS n FROM products WHERE slug = $1',
      [slug],
    );
    expect(seeded.rows[0]?.n).toBe(0);
    const leaked = await client.query(
      "SELECT count(*)::integer AS n FROM products WHERE name LIKE 'E2E %' OR slug LIKE 'e2e-%'",
    );
    expect(leaked.rows[0]?.n).toBe(0);
  } finally {
    await client.end();
  }
});
