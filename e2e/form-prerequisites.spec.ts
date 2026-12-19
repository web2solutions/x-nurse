import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// XNU-102 (009/FR-003, FR-008): the add-item and new-protocol forms explain a missing
// prerequisite, point to the next step, and offer no impossible submission. Real screens, real
// API, real Postgres.

test('new protocol explains the missing in-use item until one exists (XNU-102)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  // Empty inventory: the dialog says so, has no submit, and leads to the inventory.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  const missing = page.getByTestId('no-item-in-use');
  await expect(missing.getByRole('heading', { name: 'Nenhum item em uso' })).toBeVisible();
  await expect(missing).toContainText('O estoque do grupo ainda está vazio');
  await expect(page.getByRole('button', { name: 'Salvar protocolo' })).toHaveCount(0);
  await expect(page.getByLabel('Item em uso')).toHaveCount(0);
  await missing.getByRole('button', { name: 'Ir para o estoque' }).click();
  await expect(page).toHaveURL(/\/estoque$/u);

  // With a published product the add-item form is the real form, not the empty state.
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await expect(page.getByTestId('no-published-products')).toHaveCount(0);
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Precisa reconstituir').uncheck();
  await page.getByLabel('Lote').fill('P-1');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  // A sealed item is not linkable yet: the dialog asks to open or reconstitute it.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  await expect(missing).toContainText('Abra ou reconstitua um item no estoque');
  await expect(page.getByRole('button', { name: 'Salvar protocolo' })).toHaveCount(0);
  await missing.getByRole('button', { name: 'Fechar' }).click();

  // Once the item is in use, the form offers it and the empty state is gone.
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await row.getByRole('button', { name: 'Abrir' }).click();
  await expect(row.getByText('Em uso')).toBeVisible();
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  await expect(page.getByTestId('no-item-in-use')).toHaveCount(0);
  await page.getByLabel('Item em uso').click();
  await expect(page.getByRole('option', { name: product.name })).toHaveCount(1);
  await page.getByRole('heading', { name: 'Novo protocolo' }).click();
  await expect(page.getByRole('button', { name: 'Salvar protocolo' })).toBeVisible();
});
