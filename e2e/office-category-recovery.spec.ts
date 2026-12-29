import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { adminSessionSchema } from '../packages/contracts/src/admin-auth';
import { origins } from './origins';
import { createOperator, openSheetTab, operatorPassword } from './support';
import confirmOfficeWrite from './office-write';
import { db } from './training-support';

// 009/FR-029, FR-030, T-045: failed category metadata stays closed and can recover in place.
test('009/FR-029 category choices recover without losing the edited row', async ({ page, request }) => {
  const suffix = randomUUID().slice(0, 8);
  const current = randomUUID();
  const unused = randomUUID();
  const foreign = randomUUID();
  const product = randomUUID();
  const other = randomUUID();
  const name = `Category recovery ${suffix}`;
  const renamed = `${name} revised`;
  const client = await db();
  let releaseUsage = () => {};
  try {
    await client.query(
      `INSERT INTO product_categories (id, slug, name_pt, name_en) VALUES
       ($1, $2, $3, $3), ($4, $5, $6, $6), ($7, $8, $9, $9)`,
      [current, `current-${suffix}`, `Current ${suffix}`, unused, `unused-${suffix}`, `Unused ${suffix}`,
        foreign, `foreign-${suffix}`, `Foreign ${suffix}`],
    );
    await client.query(
      `INSERT INTO products (id, slug, name, type, category_id) VALUES
       ($1, $2, $3, 'peptide', $4), ($5, $6, $7, 'steroid', $8)`,
      [product, `category-recovery-${suffix}`, name, current,
        other, `foreign-product-${suffix}`, `Foreign product ${suffix}`, foreign],
    );
    const signed = await request.post(`${origins.api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('affiliate finance'), password: operatorPassword },
    });
    expect(signed.status()).toBe(200);
    const finance = adminSessionSchema.parse(await signed.json());
    let failUsage = true;
    let holdUsage = false;
    const usageGate = new Promise<void>((resolve) => { releaseUsage = resolve; });
    await page.route(/\/v1\/admin\/catalog\/products(?:\?|$)/u, async (route) => {
      const url = new URL(route.request().url());
      if (holdUsage && !failUsage && route.request().method() === 'GET' && !url.searchParams.has('type')) {
        await usageGate;
      }
      await route.continue(failUsage && route.request().method() === 'GET' && !url.searchParams.has('type')
        ? { headers: { ...route.request().headers(), authorization: `Bearer ${finance.token}` } }
        : {});
    });
    await page.goto(`${origins.backoffice}/entrar`);
    await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/\/painel$/u);
    const refused = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/v1/admin/catalog/products' && !url.searchParams.has('type') && response.status() === 403;
    });
    await page.goto(`${origins.backoffice}/farmacologia/peptideos`);
    await refused;
    const warning = page.getByTestId('catalog-category-error');
    await expect(warning).toContainText('Não foi possível carregar outras categorias.');
    await page.getByLabel('Buscar neste catálogo').fill(name);
    await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Abrir linha' }).click();
    await page.getByRole('tab', { name: 'Edição', exact: true }).click();
    const category = page.getByLabel('Categoria', { exact: true });
    await expect(category).toHaveValue(current);
    await expect(category.getByRole('option', { name: `Unused ${suffix}`, exact: true })).toHaveCount(0);
    await expect(category.getByRole('option', { name: `Foreign ${suffix}`, exact: true })).toHaveCount(0);
    const editedName = page.getByLabel('Nome', { exact: true });
    await editedName.fill(renamed);
    failUsage = false;
    await warning.getByRole('button', { name: 'Recarregar categorias', exact: true }).click();
    await expect(warning).toHaveCount(0);
    await expect(editedName).toHaveValue(renamed);
    await expect(category).toHaveValue(current);
    await expect(category.getByRole('option', { name: `Unused ${suffix}`, exact: true })).toHaveCount(1);
    await expect(category.getByRole('option', { name: `Foreign ${suffix}`, exact: true })).toHaveCount(0);
    await category.selectOption(unused);
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await confirmOfficeWrite(page);
    await expect.poll(async () => (await client.query<{ name: string; category_id: string }>('SELECT name, category_id FROM products WHERE id = $1', [product])).rows[0]).toEqual({ name: renamed, category_id: unused });
    await expect(page.getByTestId('catalog-table').getByRole('link', { name: renamed, exact: true })).toBeVisible();
    // T-045: the full sheet retries only category metadata, keeping its unsaved fields.
    failUsage = true;
    await page.goto(`${origins.backoffice}/catalogo/${product}`);
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(renamed);
    await expect(page.getByRole('alert')).toBeVisible();
    const sheetCategory = page.getByLabel('Categoria', { exact: true });
    await expect(sheetCategory).toHaveValue(unused);
    await expect(sheetCategory.getByRole('option', { name: `Current ${suffix}`, exact: true })).toHaveCount(0);
    const sheetDraft = `${renamed} sheet draft`;
    await page.getByLabel('Nome', { exact: true }).fill(sheetDraft);
    await openSheetTab(page, 'Frasco, reconstituição e dose');
    await page.locator('input[name="reconstitution-0-vial"]').fill('5 mg');
    await page.locator('input[name="reconstitution-0-ml"]').fill('2');
    await page.locator('input[name="reconstitution-0-concentration"]').fill('2500 mcg/ml');
    const retryMetadata = page.getByRole('button', { name: 'Recarregar categorias', exact: true });
    await expect(retryMetadata).toBeVisible();
    holdUsage = true;
    failUsage = false;
    const recoveredUsage = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return url.pathname === '/v1/admin/catalog/products' && !url.searchParams.has('type') && response.status() === 200;
    });
    await retryMetadata.click();
    await expect(page.getByRole('progressbar', { name: 'Carregando categorias' })).toBeVisible();
    await expect(retryMetadata).toBeDisabled();
    await expect(page.locator('input[name="reconstitution-0-ml"]')).toHaveValue('2');
    releaseUsage();
    expect((await recoveredUsage).status()).toBe(200);
    await expect(page.getByTestId('sheet-category-error')).toHaveCount(0);
    await expect(page.locator('input[name="reconstitution-0-vial"]')).toHaveValue('5 mg');
    await expect(page.locator('input[name="reconstitution-0-ml"]')).toHaveValue('2');
    await openSheetTab(page, 'Identidade');
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue(sheetDraft);
    await expect(sheetCategory).toHaveValue(unused);
    await expect(sheetCategory.getByRole('option', { name: `Current ${suffix}`, exact: true })).toHaveCount(1);
    await expect(sheetCategory.getByRole('option', { name: `Foreign ${suffix}`, exact: true })).toHaveCount(0);
    expect((await client.query<{ name: string }>('SELECT name FROM products WHERE id = $1', [product])).rows[0]?.name).toBe(renamed);
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await confirmOfficeWrite(page);
    await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
    const sheetSaved = await client.query<{ name: string; category_id: string; preparation: { ml: string }[] }>('SELECT name, category_id, guide->\'reconstitution\' AS preparation FROM products WHERE id = $1', [product]);
    expect(sheetSaved.rows[0]).toMatchObject({ name: sheetDraft, category_id: unused, preparation: [{ ml: '2' }] });
  } finally {
    releaseUsage();
    await client.query('DELETE FROM products WHERE id = ANY($1::uuid[])', [[product, other]]);
    await client.query('DELETE FROM product_categories WHERE id = ANY($1::uuid[])', [[current, unused, foreign]]);
    await client.end();
  }
});
