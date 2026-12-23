import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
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

function applySnapshot(draft: Record<string, unknown>, sourceKey?: string) {
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('e2e/apply-snapshot.mjs'), {
    env: {
      ...process.env,
      SNAPSHOT_DRAFT: JSON.stringify(draft),
      ...(sourceKey ? { SNAPSHOT_SOURCE: sourceKey } : {}),
    },
    stdio: 'pipe',
  });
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
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, product.slug, product.name);
  await page.getByRole('button', { name: `Publicar ${product.name}` }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert')).toContainText('Validade lacrado (dias)');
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
  const denied = await request.get(`${api}/v1/app/nutrition/diary`, { headers });
  expect(denied.status()).toBeGreaterThanOrEqual(400);
  expect(denied.status()).not.toBe(200);
});

test('AC-031.1 AC-031.2 the editor sees both contributing values and a later confirm keeps the choice', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const slug = `prov-${suffix}`;
  const name = `Provenance ${suffix}`;
  const draft = (productName: string) => ({
    slug,
    name: productName,
    type: 'peptide',
    categorySlug: `prov-cat-${suffix}`,
    categoryNameEn: `Provenance ${suffix}`,
    categoryNamePt: `Proveniência ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  applySnapshot(draft(name));
  applySnapshot(draft('Nome B'), 'src-b');

  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, 'Nome B');
  await expect(page.getByTestId('product-origin')).toContainText('import');
  await expect(page.getByTestId('product-origin')).toContainText('importado em');
  const values = page.getByTestId('provenance-value');
  await expect(values.filter({ hasText: 'name:' })).toHaveCount(2);
  await expect(page.getByTestId('provenance-open-issues')).toContainText('Conflito em name');
  await expect(page.getByTestId('product-provenance')).toContainText('imported-snapshot');
  await expect(page.getByTestId('product-provenance')).toContainText('src-b');
  await expect(page.getByTestId('product-provenance')).not.toContainText('http');
  const srcBName = values.filter({ hasText: 'name: Nome B' }).filter({ hasText: 'src-b' });
  await srcBName.getByRole('button', { name: 'Confirmar este valor' }).click();
  await expect(srcBName).toContainText('confirmado');
  await expect(values.filter({ hasText: 'imported-snapshot' }).filter({ hasText: 'name:' }))
    .toContainText('não escolhido');
  await expect(page.getByRole('heading', { name: 'Nome B' })).toBeVisible();

  applySnapshot(draft('Nome importado depois'));
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await openProduct(page, slug, 'Nome B');
  await expect(page.getByTestId('provenance-value').filter({ hasText: 'name: Nome B' })
    .filter({ hasText: 'src-b' })).toContainText('confirmado');
  await expect(page.getByTestId('provenance-value').filter({ hasText: 'imported-snapshot' })
    .filter({ hasText: 'name:' })).toContainText('não escolhido');
});

test('AC-031.1 a missing imported field is listed as a gap', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const slug = `gap-${suffix}`;
  const name = `Gap ${suffix}`;
  applySnapshot({
    slug,
    name,
    type: 'peptide',
    categorySlug: `gap-cat-${suffix}`,
    categoryNameEn: `Gap ${suffix}`,
    categoryNamePt: `Lacuna ${suffix}`,
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await openProduct(page, slug, name);
  await expect(page.getByTestId('provenance-open-issues')).toContainText('Lacuna em halfLife');
  await expect(page.getByTestId('provenance-field').filter({ hasText: 'halfLife' }))
    .toContainText('Lacuna');
});

test('AC-030.1 FR-030 the catalog lists import runs for a catalog editor', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  applySnapshot({
    slug: `run-${suffix}`,
    name: `Run ${suffix}`,
    type: 'peptide',
    categorySlug: `run-cat-${suffix}`,
    categoryNameEn: `Run ${suffix}`,
    categoryNamePt: `Corrida ${suffix}`,
    halfLife: '4.5D',
    primaryRoute: 'IM',
    texts: { summary: { pt: 'Resumo.', en: 'Summary.' } },
  });
  const email = createOperator('catalog editor');
  await signIn(page, email);
  await expect(page.getByTestId('import-runs')).toContainText('succeeded');
  await expect(page.getByTestId('import-runs')).toContainText('1 criados');
});
