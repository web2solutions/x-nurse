import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { createOperator, operatorPassword, publishProduct } from './support';
import { origins } from './origins';

// 003/FR-030, FR-031, AC-006.2, AC-030.1, AC-031.1, AC-031.2: origin, provenance, import runs,
// and the shelf-life publish refusal. Real screens, real API, real Postgres.

const { api, backoffice } = origins;

async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
}

async function openProduct(page: Page, slug: string, name: string) {
  await page.getByLabel('Buscar por nome ou slug').fill(slug);
  await page.getByRole('link', { name }).click();
  await expect(page).toHaveURL(/\/catalogo\/[\w-]+$/u);
}

test('AC-006.2 publishing a product with shelf-life text and no days is refused', async ({ page, request }) => {
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const headers = {
    'content-type': 'application/json',
    authorization: (await request.post(`${api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('catalog editor'), password: operatorPassword },
    }).then(async (answer) => `Bearer ${(await answer.json() as { token: string }).token}`)),
  };
  const listed = await request.get(`${api}/v1/admin/catalog/products?type=peptide`, { headers });
  const body = await listed.json() as { products: { id: string; slug: string }[] };
  const row = body.products.find((item) => item.slug === product.slug);
  expect(row).toBeDefined();
  if (row === undefined) {
    throw new Error('published product missing from catalog list');
  }
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `UPDATE products SET guide = $1::jsonb, lifecycle = 'draft', published_at = NULL
        WHERE id = $2`,
      [JSON.stringify({
        scalars: { shelfLife: '2 anos' },
        texts: {},
        reconstitution: [],
        syringe: null,
        protocolTiers: [],
        blendComponents: null,
        gaps: [],
      }), row.id],
    );
  } finally {
    await owner.end();
  }
  const refused = await request.post(`${api}/v1/admin/catalog/products/${row.id}/publish`, {
    headers, data: {},
  });
  expect(refused.status()).toBe(422);
  expect(await refused.json()).toMatchObject({ fields: ['sealedShelfDays'] });

  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, product.slug, product.name);
  await expect(page.getByTestId('product-origin')).toBeVisible();
});

test('AC-031.3 a catalog editor cannot open a member account search from the provenance screen', async ({ page, request }) => {
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 30,
  });
  const headers = {
    authorization: (await request.post(`${api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('catalog editor'), password: operatorPassword },
    }).then(async (answer) => `Bearer ${(await answer.json() as { token: string }).token}`)),
  };
  const listed = await request.get(`${api}/v1/admin/catalog/products?type=peptide`, { headers });
  const body = await listed.json() as { products: { id: string; slug: string }[] };
  const row = body.products.find((item) => item.slug === product.slug);
  expect(row).toBeDefined();
  if (row === undefined) {
    throw new Error('published product missing from catalog list');
  }
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, product.slug, product.name);
  await expect(page.getByTestId('product-provenance')).toBeVisible();
  const denied = await request.get(`${api}/v1/admin/accounts`, { headers });
  expect(denied.status()).toBe(403);
});

test('AC-031.1 AC-031.2 the editor sees both contributing values and a later confirm keeps the choice', async ({ page, request }) => {
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 30,
  });
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  let productId = '';
  try {
    const found = await owner.query<{ id: string }>(
      'SELECT id FROM products WHERE slug = $1',
      [product.slug],
    );
    const foundId = found.rows[0]?.id;
    if (foundId === undefined) {
      throw new Error('published product missing from Postgres');
    }
    productId = foundId;
    await owner.query(
      `INSERT INTO product_field_values
         (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed)
       VALUES ($1, $2, 'name', $3, 'import', 'src-a', now(), true, false),
              ($4, $2, 'name', 'Nome B', 'import', 'src-b', now(), false, false)`,
      [randomUUID(), productId, product.name, randomUUID()],
    );
    await owner.query(
      'UPDATE products SET content_origin = \'import\', imported_at = now() WHERE id = $1',
      [productId],
    );
  } finally {
    await owner.end();
  }

  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, product.slug, product.name);
  await expect(page.getByTestId('product-origin')).toContainText('import');
  const values = page.getByTestId('provenance-value');
  await expect(values).toHaveCount(2);
  await expect(page.getByTestId('product-provenance')).toContainText('src-a');
  await expect(page.getByTestId('product-provenance')).toContainText('src-b');
  await expect(page.getByTestId('product-provenance')).not.toContainText('http');
  await values.filter({ hasText: 'src-b' }).getByRole('button', { name: 'Confirmar este valor' }).click();
  await expect(values.filter({ hasText: 'src-b' })).toContainText('confirmado');
  await expect(values.filter({ hasText: 'src-a' })).toContainText('não escolhido');
});

test('AC-030.1 FR-030 the catalog lists import runs for a catalog editor', async ({ page }) => {
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await expect(page.getByTestId('import-runs')).toBeVisible();
});
