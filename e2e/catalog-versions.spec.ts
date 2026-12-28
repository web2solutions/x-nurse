import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import { api, db, jobSecret } from './training-support';

// 003/FR-009, AC-009.1 (XNU-171): every publish of a product keeps an immutable version; the
// history lists them newest first; restoring copies a version into the working copy as a draft
// — the product leaves the public catalog until the next publish — and the publications are
// never touched. Real screens, real API, real Postgres.

const { backoffice, site } = origins;

/** Signs in a catalog editor and lands on the catalog screen. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
}

/** Creates the category the product needs and fills the new-product form up to the summaries. */
async function startProduct(page: Page, suffix: string) {
  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(`Recuperação ${suffix}`);
  await page.getByLabel('Nome em inglês').fill(`Recovery ${suffix}`);
  await page.getByLabel('Identificador').fill(`recuperacao-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  await page.getByRole('link', { name: 'Novo produto' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(`E2E Peptide ${suffix}`);
  await page.getByLabel('Slug', { exact: true }).fill(`e2e-peptide-${suffix}`);
  await page.getByLabel('Categoria').selectOption({ label: `Recuperação ${suffix}` });
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('4 horas');
}

/** Confirms the dialog and waits for the version notice (or the settled pending refresh). */
async function publish(page: Page, request: APIRequestContext, version: number) {
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');
  const confirmed = page.getByRole('status').filter({ hasText: new RegExp(`Publicado como versão ${version}`, 'u') });
  const pendingBanner = page.getByTestId('site-refresh-pending');
  await expect(confirmed.or(pendingBanner)).toBeVisible();
  if (await pendingBanner.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
  await expect(
    page.getByRole('status').filter({ hasText: /Publicado como versão|Site atualizado/u }).first(),
  ).toBeVisible();
}

test('AC-009.1 publish versions, history lists, and restore copies a version back as a draft', async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  const slug = `e2e-peptide-${suffix}`;
  const name = `E2E Peptide ${suffix}`;
  const editor = createOperator('catalog editor');
  await signIn(page, editor);
  await startProduct(page, suffix);
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Resumo publicado pelo teste.');
  await page.getByLabel('Resumo (EN)').fill('Summary published by the test.');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');

  await openSheetTab(page, 'Proveniência');
  await expect(page.getByTestId('product-history-list')).toHaveCount(0);
  await expect(page.getByText('Ainda não publicado.')).toBeVisible();
  await publish(page, request, 1);
  await expect(page.getByRole('status').filter({ hasText: /Publicado como versão 1|Site atualizado/u }).first())
    .toBeVisible();

  // AC-006.2 (half-life): the public page must reflect the published edit and the restore.
  const visitor = await browser.newPage();
  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByText('4 horas', { exact: true }).first()).toBeVisible();

  // A second publish of an edit keeps version 2; the history lists both, newest first.
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await page.getByLabel('Meia-vida').fill('8 horas');
  await openSheetTab(page, 'Identidade');
  await page.getByLabel('Nome', { exact: true }).fill(`${name} revisto`);
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  await publish(page, request, 2);
  await visitor.reload();
  await expect(visitor.getByText('8 horas', { exact: true }).first()).toBeVisible();
  await expect(visitor.getByText('4 horas', { exact: true })).toHaveCount(0);
  await openSheetTab(page, 'Proveniência');
  const history = page.getByTestId('product-history-list');
  await expect(history.getByText('Versão 2')).toBeVisible();
  await expect(history.getByText('Versão 1')).toBeVisible();
  await expect(history.getByRole('listitem')).toHaveCount(2);

  // Restoring version 1 copies its values into the draft and unpublishes the live copy.
  await page.getByRole('button', { name: 'Restaurar versão 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Restaurar esta versão?' })).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  // Restoring unpublishes and confirms the site refresh like a publish (002/FR-024): the
  // version notice, or the pending banner until the sweep clears the queue.
  const restoredNotice = page.getByRole('status').filter({ hasText: 'Versão 1 copiada para o rascunho' });
  const restorePending = page.getByTestId('site-refresh-pending');
  await expect(restoredNotice.or(restorePending)).toBeVisible();
  if (await restorePending.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
    await expect(page.getByTestId('site-refresh-ok')).toBeVisible();
  }
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
  await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(name);
  await expect(history.getByRole('listitem')).toHaveCount(2);

  await openSheetTab(page, 'Frasco, reconstituição e dose');
  await expect(page.getByLabel('Meia-vida')).toHaveValue('4 horas');
  const offline = await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  expect(offline?.status()).toBe(404);

  // Publishing the restored draft keeps version 3; the publications hold all three versions.
  await publish(page, request, 3);
  await openSheetTab(page, 'Proveniência');
  await expect(history.getByRole('listitem')).toHaveCount(3);
  await visitor.goto(`${ptSite(site, '/peptideos')}/${slug}`);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(visitor.getByText('4 horas', { exact: true }).first()).toBeVisible();
  await visitor.close();

  const client = await db();
  try {
    const { rows } = await client.query<{ version: number }>(
      `SELECT p.version FROM publications p
       JOIN products pr ON pr.id = p.entry_id
       WHERE p.kind = 'product' AND pr.slug = $1
       ORDER BY p.version`,
      [slug],
    );
    expect(rows).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }]);
    const changes = await client.query(
      `SELECT p.version, a.before_values::jsonb AS previous, a.after_values::jsonb AS updated
       FROM publications p
       JOIN products pr ON pr.id = p.entry_id
       JOIN audit_events a ON a.target = 'product:' || pr.id || ':publication:' || p.version
       JOIN operators o ON a.operator_id = o.id::text
       WHERE p.kind = 'product' AND pr.slug = $1 AND o.email = $2
         AND a.action = 'catalog:write' AND a.result = 'allowed'
       ORDER BY p.version`,
      [slug, editor],
    );
    expect(changes.rows).toEqual([
      { version: 2, previous: { halfLife: '4 horas' }, updated: { halfLife: '8 horas' } },
      { version: 3, previous: { halfLife: '8 horas' }, updated: { halfLife: '4 horas' } },
    ]);
  } finally {
    await client.end();
  }
});

test('003/AC-006.1 the editor requires a product type and saves all six catalog forms', async ({ page }) => {
  test.setTimeout(120_000);
  const suffix = randomUUID().slice(0, 8);
  await signIn(page, createOperator('catalog editor'));
  const category = `Teste ${suffix}`;
  const types = ['peptide', 'steroid', 'SARM', 'supplement', 'supply', 'blend'];
  await types.reduce(async (previous, type) => {
    await previous;
    await page.getByRole('link', { name: 'Categorias', exact: true }).click();
    await page.getByRole('button', { name: 'Nova categoria' }).click();
    await page.getByLabel('Nome em português').fill(`${category} ${type}`);
    await page.getByLabel('Nome em inglês').fill(`Test ${suffix} ${type}`);
    await page.getByLabel('Identificador').fill(`test-${suffix}-${type.toLowerCase()}`);
    await page.getByRole('button', { name: 'Salvar categoria' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('button', { name: 'Nova categoria' })).toBeVisible();
  }, Promise.resolve());
  await types.reduce(async (previous, type) => {
    await previous;
    await page.goto(`${backoffice}/catalogo/novo`);
    const name = `Product ${type} ${suffix}`;
    await page.getByLabel('Nome', { exact: true }).fill(name);
    await page.getByLabel('Slug', { exact: true }).fill(`product-${type.toLowerCase()}-${suffix}`);
    const field = page.getByLabel('Tipo', { exact: true });
    const save = page.getByRole('button', { name: 'Salvar rascunho' });
    if (type === 'peptide') {
      await save.click();
      await expect(field).toBeFocused();
      await expect(page.getByText('Escolha o tipo do produto.')).toBeVisible();
      await expect(page.getByRole('button', { name: /Publicar/u })).toHaveCount(0);
    }
    await field.selectOption(type);
    // 009/AC-019.13: a valid unused category can be assigned, while a category
    // used only by the earlier peptide remains outside the other domain forms.
    const categoryField = page.getByLabel('Categoria', { exact: true });
    await categoryField.selectOption({ label: `${category} ${type}` });
    if (type === 'peptide') {
      // 003/FR-006, FR-023: translated labels cannot clear an unsaved category.
      const chosenCategory = await categoryField.inputValue();
      const selection = page.locator('select[name="categoryId"]');
      await page.getByTestId('language-switch').click();
      await expect(selection).toHaveValue(chosenCategory);
      await expect(selection.locator('option:checked')).toHaveText(`Test ${suffix} ${type}`);
      await page.getByTestId('language-switch').click();
      await expect(selection).toHaveValue(chosenCategory);
    }
    if (type !== 'peptide') {
      await expect(categoryField.getByRole('option', { name: `${category} peptide`, exact: true })).toHaveCount(0);
    }
    const creation = page.waitForRequest((request) => (
      new URL(request.url()).pathname === '/v1/admin/catalog/products' && request.method() === 'POST'
    ));
    await save.click();
    await confirmOfficeWrite(page);
    const submitted = await creation;
    if (type === 'peptide') {
      const authorization = await submitted.headerValue('authorization');
      if (!authorization) throw new Error('Missing editor session');
      const refused = await page.request.post(submitted.url(), {
        headers: { authorization },
        data: { ...submitted.postDataJSON(), slug: `missing-type-${suffix}`, type: null },
      });
      expect(refused.status()).toBe(400);
      expect((await refused.json() as { fields: string[] }).fields).toContain('type');
    }
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    const typeLabel = {
      peptide: 'Peptídeo',
      steroid: 'Esteroide',
      SARM: 'SARM',
      supplement: 'Suplemento',
      supply: 'Fármaco',
      blend: 'Blend',
    }[type];
    await expect(page.locator('p').filter({ hasText: 'Tipo' }).filter({ hasText: typeLabel })).toBeVisible();
    await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
    await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  }, Promise.resolve());

  // 009/FR-019: each product type has its own catalog, including blends.
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Blends' }).click();
  await expect(page).toHaveURL(/\/farmacologia\/blends$/u);
  await page.getByLabel('Buscar neste catálogo').fill(`Product blend ${suffix}`);
  await expect(page.getByTestId('catalog-table').getByRole('link')).toHaveText([`Product blend ${suffix}`]);
});
