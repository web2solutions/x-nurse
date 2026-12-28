import { randomUUID } from 'node:crypto';
import { expect, test, type Locator } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { productSchema } from '../packages/contracts/src/catalog';
import { origins } from './origins';
import confirmOfficeWrite from './office-write';
import { createOperator, openSheetTab, operatorPassword } from './support';
import { db } from './training-support';

// 009/FR-022, FR-030, T-038: native constraints reveal the field before any real write.
test('009/FR-022, FR-030 hidden required fields reveal their tab and keep the draft', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const name = `Native validation ${suffix}`;
  const slug = `e2e-native-validation-${suffix}`;
  const categoryName = `Validation ${suffix}`;
  await page.goto(`${origins.backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).first().click();
  await page.getByRole('link', { name: 'Categorias', exact: true }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(categoryName);
  await page.getByLabel('Nome em inglês').fill(categoryName);
  await page.getByLabel('Identificador').fill(`validation-${suffix}`);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await page.goto(`${origins.backoffice}/catalogo/novo`);
  await expect(page.getByLabel('Tipo', { exact: true })).toHaveValue('');
  await openSheetTab(page, 'Textos');
  await page.getByLabel('Resumo (PT)').fill('Texto preservado durante a validação.');
  await page.getByLabel('Resumo (EN)').fill('Text retained during validation.');
  let writes = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/v1/admin/catalog/products') writes += 1;
  });
  const refused = async (field: Locator) => {
    await page.getByRole('button', { name: 'Salvar rascunho' }).click();
    await expect(page).toHaveURL(/#identidade$/u);
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes).toBe(0);
  };
  const productName = page.getByLabel('Nome', { exact: true });
  const productSlug = page.getByLabel('Slug', { exact: true });
  const productType = page.getByLabel('Tipo', { exact: true });
  const category = page.getByLabel('Categoria', { exact: true });
  await refused(productName);
  await productName.fill(name);
  await openSheetTab(page, 'Textos');
  await refused(productSlug);
  await productSlug.fill(slug);
  await openSheetTab(page, 'Textos');
  await refused(productType);
  await productType.selectOption('peptide');
  await openSheetTab(page, 'Textos');
  await refused(category);
  await category.selectOption({ label: categoryName });
  const categoryId = await category.inputValue();
  await openSheetTab(page, 'Frasco, reconstituição e dose');
  const shelf = page.getByLabel('Validade lacrado (dias)');
  await shelf.fill('3651');
  await openSheetTab(page, 'Textos');
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(page).toHaveURL(/#dados-de-uso$/u);
  await expect(shelf).toBeVisible();
  await expect(shelf).toBeFocused();
  await expect(shelf).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert').filter({ hasText: 'Revise este campo.' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes).toBe(0);
  await shelf.fill('30');
  await openSheetTab(page, 'Textos');
  await expect(page.getByLabel('Resumo (PT)')).toHaveValue('Texto preservado durante a validação.');
  const loaded = page.waitForResponse((response) => response.request().method() === 'GET'
    && /\/v1\/admin\/catalog\/products\/[^/?]+$/u.test(new URL(response.url()).pathname));
  await page.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  const product = productSchema.parse(await (await loaded).json());
  expect(product).toMatchObject({
    name,
    slug,
    type: 'peptide',
    categoryId,
    facts: { sealedShelfDays: 30 },
    texts: { summary: { pt: 'Texto preservado durante a validação.', en: 'Text retained during validation.' } },
  });
  await expect(page.getByRole('status')).toHaveText('Rascunho salvo.');
  expect(writes).toBe(1);
  const client = await db();
  try {
    const saved = await client.query<{ name: string; slug: string; type: string; category_id: string }>('SELECT name, slug, type, category_id FROM products WHERE id = $1', [product.id]);
    expect(saved.rows).toEqual([{
      name, slug, type: 'peptide', category_id: categoryId,
    }]);
  } finally {
    await client.end();
  }
});
