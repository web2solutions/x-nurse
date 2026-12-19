import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// XNU-189: the adherence counting of 001/AC-021.1 (001/FR-021), the open remainder of
// spec 001 T-013. Real screens, real API, real Postgres.
//
// Doses are only ever planned for the group's current day, so the 30-day window cannot be
// filled from a single day (a protocol has at most two times). The test uses the group time
// zone exactly as e2e/group-settings.spec.ts does: starting the browser in Pacific/Pago_Pago
// (UTC-11) and moving the group to Pacific/Kiritimati (UTC+14) moves the group day forward
// by one or two days at any wall-clock hour, so the window of the new day covers the earlier
// day. On the earlier group day the person confirms one of the two doses and rejects the
// other; the protocol is then edited down to one time, so the new group day plans exactly one
// pending dose. The adherence view of the protocol dialog then counts 3 scheduled, 1 taken,
// 1 skipped, and 33%.

test.use({ timezoneId: 'Pacific/Pago_Pago' });

test('AC-021.1 adherence counts scheduled, taken, and skipped across group days', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await choose(page.getByLabel('Fuso horário'), 'Pacific/Pago_Pago');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill('L-189');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  // The ad-hoc cycle of the opened item gets a dose and two times on the first group day.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('1');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await editor.getByLabel('Segundo horário').fill('09:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const morning = page.getByTestId('dose-row').filter({ hasText: '08:00' });
  const second = page.getByTestId('dose-row').filter({ hasText: '09:00' });
  await expect(morning.getByText('Pendente')).toBeVisible();
  await expect(second.getByText('Pendente')).toBeVisible();

  // One taken and one skipped on the first group day (AC-021.1's given).
  await morning.getByRole('button', { name: /^Confirmar/u }).click();
  await page.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(morning.getByText('Feita')).toBeVisible();
  await second.getByRole('button', { name: /^Rejeitar/u }).click();
  await expect(second.getByText('Rejeitada')).toBeVisible();

  // A single time from now on: the new group day will plan exactly one pending dose.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await protocol.getByRole('button', { name: 'Editar' }).click();
  // fill('') dispatches the input events React needs, unlike a bare value assignment.
  await page.getByRole('dialog').getByLabel('Segundo horário').fill('');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
  await expect(protocol).not.toContainText('09:00');

  // The group day moves forward one or two days, so the first day's doses enter the window
  // of the last 30 days as earlier days.
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await choose(page.getByLabel('Fuso horário'), 'Pacific/Kiritimati');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');

  // The new group day plans its one pending dose; it stays pending and counts as scheduled.
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const pending = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(pending).toHaveCount(1);
  await expect(pending.getByText('Pendente')).toBeVisible();

  await page.getByRole('link', { name: 'Protocolos' }).first().click();
  await protocol.getByRole('button', { name: 'Detalhes' }).click();
  const adherence = page.getByTestId('protocol-adherence');
  await expect(adherence).toContainText('3 programadas');
  await expect(adherence).toContainText('1 tomadas');
  await expect(adherence).toContainText('1 puladas');
  await expect(adherence).toContainText('33% de adesão');
});
