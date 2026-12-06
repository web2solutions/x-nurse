import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';

// S3 part 1 (XNU-81, 001/FR-007..FR-009, FR-020, FR-046): a customer records a vial of a
// published product, reconstitutes it, logs use, and finishes it. Real screens, real API, real
// Postgres; the remaining quantity is always derived from the usage entries.

test('AC-008.1 AC-020.1 AC-046.1 AC-009.1 a vial is reconstituted, used, and archived', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 60,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(page).toHaveURL(/\/estoque$/u);
  await expect(page.getByText('Nenhum item')).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Lote').fill('L-42');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(row.getByText('Lacrado')).toBeVisible();
  await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  await row.getByRole('button', { name: 'Reconstituir' }).click();
  await page.getByLabel('Volume do diluente (ml)').fill('2');
  await page.getByLabel('Data da reconstituição').fill('2026-12-01');
  await page.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} reconstituído.`);
  await expect(row.getByText('Em uso')).toBeVisible();
  await expect(row.getByTestId('concentration')).toHaveText('5 mg/ml');
  await expect(row.getByTestId('expires')).toHaveText('30/01/2027');
  await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  await row.getByRole('button', { name: 'Registrar uso' }).click();
  await page.getByLabel('Quantidade usada (mg)').fill('0,5');
  await page.getByRole('button', { name: 'Registrar uso' }).last().click();
  await expect(page.getByRole('status')).toHaveText('Uso registrado.');
  await expect(row.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  // The remaining is derived from the entries, so it survives a reload from the database.
  await page.reload();
  await expect(row.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  await row.getByRole('button', { name: 'Registrar uso' }).click();
  await page.getByLabel('Quantidade usada (mg)').fill('20');
  await page.getByRole('button', { name: 'Registrar uso' }).last().click();
  await expect(page.getByRole('alert')).toHaveText('A quantidade passa do que resta no item.');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await row.getByRole('button', { name: 'Finalizar' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} finalizado.`);
  await expect(page.getByText('Nenhum item')).toBeVisible();
  await page.getByRole('tab', { name: 'Arquivo' }).click();
  await expect(row.getByText('Finalizado')).toBeVisible();
  await expect(row.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');
});

test('AC-007.1 a liquid item is concentration times volume and opens without reconstitution', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Estoque' }).first().click();

  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Forma').selectOption('liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByRole('button', { name: 'Salvar item' }).click();

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');
  await expect(row.getByTestId('concentration')).toHaveText('2,5 mg/ml');
  await expect(row.getByRole('button', { name: 'Reconstituir' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Abrir' }).click();
  await expect(row.getByText('Em uso')).toBeVisible();
});
