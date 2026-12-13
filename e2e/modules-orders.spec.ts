import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';

// 012 (FR-030..FR-032): the Pedidos e gastos screen registers an order, walks its states, lands
// the received items in the inventory, and totals the spending. Real screens, real API, real
// Postgres.

test('AC-030.1 AC-030.2 AC-032.1 an order lands in the inventory and totals the spending', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);
  const today = new Date().toLocaleDateString('en-CA');

  await page.getByRole('link', { name: 'Pedidos e gastos' }).first().click();
  await page.getByLabel('Data do pedido').fill(today);
  await page.getByLabel('Notas').fill('primeiro pedido');
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Quantidade').fill('2');
  await page.getByLabel('mg por unidade').fill('5');
  await page.getByLabel('Custo (US$)').fill('38');
  await page.getByRole('button', { name: 'Guardar item e adicionar outro' }).click();
  await expect(page.getByTestId('order-draft-items')).toContainText(product.name);
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido registrado.');

  const order = page.getByTestId('order-row').filter({ hasText: product.name });
  await expect(order).toContainText('Aberto');
  await expect(order).toContainText(`${product.name} ×2`);
  await expect(page.getByTestId('spending-month')).toContainText('US$ 38,00');

  await order.getByRole('button', { name: 'Enviado' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido em trânsito.');
  await expect(order).toContainText('Em trânsito');
  await order.getByRole('button', { name: 'Receber' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido recebido no estoque.');
  await expect(order).toContainText('Recebido');
  // FR-031/FR-032: the order counts at its date, the arriving items at theirs.
  await expect(page.getByTestId('spending-month')).toContainText('US$ 76,00');

  // Receiving stocked the items as arriving (AC-030.1): the inventory lists them.
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  const arriving = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(arriving).toHaveCount(1);
  await expect(arriving).toContainText('10 mg');

  // A second order is cancelled and leaves the spending (AC-032.1).
  await page.getByRole('link', { name: 'Pedidos e gastos' }).first().click();
  await page.getByLabel('Data do pedido').fill(today);
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Quantidade').fill('1');
  await page.getByLabel('mg por unidade').fill('5');
  await page.getByLabel('Custo (US$)').fill('100');
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido registrado.');
  const dropped = page.getByTestId('order-row').filter({ hasText: '×1' });
  await expect(page.getByTestId('spending-month')).toContainText('US$ 176,00');
  await dropped.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido cancelado.');
  await expect(dropped).toContainText('Cancelado');
  await expect(page.getByTestId('spending-month')).toContainText('US$ 76,00');
});
