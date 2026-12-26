import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// T-105 (XNU-81, 001/FR-003, NFR-003, decision 0010): the group's time zone starts at the
// device's and can change; in manual mode an earlier day's dose stays pending, and in assume mode
// it becomes taken, lowers the stock, and can be undone. Changing the group's time zone from
// UTC-11 to UTC+14 moves the local day forward, so the planned dose belongs to an earlier day.
// Real screens, real API, real Postgres.

test.use({ timezoneId: 'Pacific/Pago_Pago' });

test('AC-003.1 AC-003.2 manual keeps an earlier dose pending, assume takes it and undo restores it', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await expect(page.getByLabel('Fuso horário')).toHaveValue('Pacific/Pago Pago');
  await expect(page.getByLabel(/^Manual/u)).toBeChecked();

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  // Saving the item opened its cycle (AC-014.1); the dose and time are set on that cycle.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  // 19:00 falls in the Noite window, which ends at 24:00; the window-end close (AC-038.2)
  // skips a window ending at midnight, so today's dose stays pending at any run time and only
  // the earlier day's dose is assumed — the assertion below stays independent of the clock.
  await editor.getByLabel('Horário', { exact: true }).fill('19:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  // The dose of the group's current day is planned.
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const today = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(today.getByText('Pendente')).toBeVisible();

  // Manual mode, next local day: yesterday's dose stays pending and the stock is unchanged.
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await page.getByLabel('Nome do grupo').fill('Casa');
  await choose(page.getByLabel('Fuso horário'), 'Pacific/Kiritimati');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await expect(today.getByText('Pendente')).toBeVisible();
  await expect(page.getByText('Dias anteriores')).toHaveCount(0);
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  // Assume mode: the earlier day's dose becomes taken and lowers the stock.
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await page.getByLabel(/^Assumir como feita/u).check();
  await expect(page.getByText(/serão assumidas como feitas/u)).toBeVisible();
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const earlier = page.getByRole('region', { name: 'Dias anteriores' })
    .getByTestId('dose-row').filter({ hasText: product.name });
  await expect(earlier.getByText('Assumida')).toBeVisible();
  await page.reload();
  await expect(earlier).toHaveCount(1);
  await expect(earlier.getByText('Assumida')).toBeVisible();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  // Undo restores the pending dose and the stock, and the dose does not close again.
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await earlier.getByRole('button', { name: /^Desfazer/u }).click();
  await expect(earlier.getByText('Pendente')).toBeVisible();
  await page.reload();
  await expect(earlier.getByText('Pendente')).toBeVisible();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('10 mg de 10 mg');
});
