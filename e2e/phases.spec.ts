import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// T-111 (XNU-212, 001/FR-016, AC-016.1): a member's use holds ordered titration phases. Phase 1
// of N doses rules until N doses are taken; then phase 2 rules until its date passes. The
// generated schedule shows the current phase's dose — and the confirmation deducts it. Real
// screens, real API, real Postgres (AGENTS.md section 9).

test.use({ timezoneId: 'Pacific/Pago_Pago' });

test('AC-016.1 titration phases drive the scheduled dose', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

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

  // The use doses 0,5 mg at 19:00 with two phases: 0,25 mg until 1 taken dose, then 0,5 mg
  // until a date five days out. 19:00 keeps the dose pending at any run time (the window-end
  // close of AC-038.2 skips a window ending at midnight).
  const until = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)', { exact: true }).fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill('19:00');
  await editor.getByLabel('Fase 1 · quantidade (mg)').fill('0,25');
  await editor.getByLabel('Fase 1 · após N doses').fill('1');
  await editor.getByLabel('Fase 2 · quantidade (mg)').fill('0,5');
  await editor.getByLabel('Fase 2 · até (data)').fill(until);
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  // The current day is in phase 1.
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const dose = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(dose).toContainText('0,25 mg');
  await expect(dose.getByText('Pendente')).toBeVisible();

  // The confirmation deducts the phase dose.
  await dose.getByRole('button', { name: 'Confirmar' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(dose.getByText('Feita')).toBeVisible();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('9,75 mg de 10 mg');

  // The local day moves forward (UTC-11 → UTC+14); one dose is taken, so phase 2 rules.
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await choose(page.getByLabel('Fuso horário'), 'Pacific/Kiritimati');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const nextDay = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(nextDay).toContainText('0,5 mg');
  await expect(nextDay.getByText('Pendente')).toBeVisible();
});
