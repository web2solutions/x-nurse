import { expect, test } from '@playwright/test';
import pg from 'pg';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 012 (FR-030..FR-032) + 001 (T-022/T-122: AC-034.1, AC-035.1, AC-042.1): the Pedidos e gastos
// screen registers an order, walks its four states, lands the received items in the inventory,
// totals the spending of the month and of the year, and converts dollars to reais at the PTAX
// rate on the order itself. Real screens, real API, real Postgres.

test('AC-030.1 AC-030.2 AC-032.1 AC-034.1 AC-035.1 AC-042.1 an order lands in the inventory, totals the spending, and converts at PTAX', async ({ page, request }) => {
  test.setTimeout(180_000);
  // 001/FR-042: stand a manual PTAX rate of 5 reais per dollar in for the hourly bulletin
  // (AC-042.1). Super admin sign-in requires the second factor, so the suite seeds the row the
  // way operations.spec.ts seeds scheduled_runs — straight into the real Postgres.
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `INSERT INTO exchange_rates (effective_hour, source, rate, reason, recorded_at)
       VALUES (date_trunc('hour', now()), 'manual', 5, 'e2e 001/T-122 AC-042.1', now())
       ON CONFLICT (effective_hour, source)
       DO UPDATE SET rate = EXCLUDED.rate, reason = EXCLUDED.reason, recorded_at = EXCLUDED.recorded_at`,
    );
  } finally {
    await owner.end();
  }

  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);
  const today = new Date().toLocaleDateString('en-CA');

  await page.getByRole('link', { name: 'Pedidos e gastos' }).first().click();
  await expect(page.getByTestId('rate-note')).toContainText('PTAX');
  await page.getByLabel('Data do pedido').fill(today);
  await page.getByLabel('Notas').fill('primeiro pedido');
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade').fill('2');
  await page.getByLabel('mg por unidade').fill('5');
  await page.getByLabel('Custo (US$)').fill('38');
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido registrado.');

  const order = page.getByTestId('order-row').filter({ hasText: product.name });
  await expect(order).toContainText('Aberto');
  await expect(order).toContainText(`${product.name} ×2`);
  // 001/AC-042.1: the order of US$ 38 also shows R$ 190 at the rate of 5.
  await expect(order).toContainText('US$ 38,00');
  await expect(order).toContainText('R$ 190,00');
  // 001/AC-035.1: the month's total and the year's total both appear, in dollars and reais.
  // The reais sit in a sibling line of the same card as the dollar figure.
  await expect(page.getByTestId('spending-month').locator('..')).toContainText('US$ 38,00');
  await expect(page.getByTestId('spending-month').locator('..')).toContainText('R$ 190,00');
  await expect(page.getByTestId('spending-year').locator('..')).toContainText('US$ 38,00');
  await expect(page.getByTestId('spending-year').locator('..')).toContainText('R$ 190,00');

  await order.getByRole('button', { name: 'Enviado' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido em trânsito.');
  await expect(order).toContainText('Em trânsito');
  await order.getByRole('button', { name: 'Receber' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido recebido no estoque.');
  await expect(order).toContainText('Recebido');
  // FR-031/FR-032: the order counts at its date, the arriving items at theirs.
  await expect(page.getByTestId('spending-month')).toContainText('US$ 76,00');
  await expect(page.getByTestId('spending-month').locator('..')).toContainText('R$ 380,00');
  await expect(page.getByTestId('spending-year')).toContainText('US$ 76,00');
  await expect(page.getByTestId('spending-year').locator('..')).toContainText('R$ 380,00');

  // 001/AC-034.1: receiving stocked the items as arriving; the inventory lists them.
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  const arriving = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(arriving).toHaveCount(1);
  await expect(arriving).toContainText('10 mg');

  // A second order is cancelled and leaves the spending (AC-032.1).
  await page.getByRole('link', { name: 'Pedidos e gastos' }).first().click();
  await page.getByLabel('Data do pedido').fill(today);
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade').fill('1');
  await page.getByLabel('mg por unidade').fill('5');
  await page.getByLabel('Custo (US$)').fill('100');
  await page.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido registrado.');
  const dropped = page.getByTestId('order-row').filter({ hasText: '×1' });
  await expect(page.getByTestId('spending-month')).toContainText('US$ 176,00');
  await expect(page.getByTestId('spending-year')).toContainText('US$ 176,00');
  await dropped.getByRole('button', { name: 'Cancelar pedido de US$ 100,00' }).click();
  await expect(page.getByRole('status')).toHaveText('Pedido cancelado. O valor sai do gasto.');
  await expect(dropped).toContainText('Cancelado');
  await expect(page.getByTestId('spending-month')).not.toContainText('176');
  await expect(page.getByTestId('spending-year')).not.toContainText('176');
});
