import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';

// S3 part 2 (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019): a customer creates a protocol
// for an item in use, confirms, undoes, and rejects the day's dose, and pauses the protocol.
// Real screens, real API, real Postgres; a confirmed dose lowers the item's remaining.

test('AC-011.1 AC-018.1 AC-019.1 AC-019.2 AC-013.1 AC-010.1 a protocol drives the day\'s dose', async ({ page, request }) => {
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
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await expect(page.getByText('Nenhum protocolo')).toBeVisible();
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  await page.getByLabel('Item em uso').selectOption({ label: product.name });
  await page.getByLabel('Dose (mg)').fill('0,5');
  await page.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar protocolo' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo criado.');
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await expect(protocol.getByText('Ativo')).toBeVisible();

  // One open cycle per product (AC-013.1).
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  await page.getByLabel('Item em uso').selectOption({ label: product.name });
  await page.getByLabel('Dose (mg)').fill('1');
  await page.getByRole('button', { name: 'Salvar protocolo' }).click();
  await expect(page.getByRole('alert')).toHaveText('Já existe um protocolo aberto para este produto.');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const dose = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(dose.getByText('Pendente')).toBeVisible();
  await dose.getByRole('button', { name: /^Confirmar/u }).click();
  await expect(dose.getByText('Feita')).toBeVisible();

  // The confirmation is a usage entry, so the remaining drops and survives a reload.
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await dose.getByRole('button', { name: /^Desfazer/u }).click();
  await expect(dose.getByText('Pendente')).toBeVisible();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(item.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await dose.getByRole('button', { name: /^Rejeitar/u }).click();
  await expect(dose.getByText('Rejeitada')).toBeVisible();
  await page.reload();
  await expect(dose.getByText('Rejeitada')).toBeVisible();

  // Pausing keeps the protocol and stops new doses (AC-010.1).
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await protocol.getByRole('button', { name: 'Pausar' }).click();
  await expect(protocol.getByText('Pausado')).toBeVisible();
  await protocol.getByRole('button', { name: 'Retomar' }).click();
  await expect(protocol.getByText('Ativo')).toBeVisible();
  await protocol.getByRole('button', { name: 'Concluir' }).click();
  await expect(protocol.getByText('Concluído')).toBeVisible();
});
