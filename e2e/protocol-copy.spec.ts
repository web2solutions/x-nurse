import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';

// T-111 (XNU-205, 001/FR-015, AC-015.1): the owner copies a protocol configuration to another
// member of the group and each member keeps their own dose afterwards. Real screens, real API,
// real Postgres (AGENTS.md section 9).

test('AC-015.1 copying a protocol configuration to another member keeps per-member doses', async ({ page, request }) => {
  test.setTimeout(240_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  // A dependent member belongs to the group (the invitation flow itself is proven in
  // members.spec.ts; here Theo is setup for the copy flow).
  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Theo');
  await page.getByLabel('Papel').selectOption('dependent');
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  await expect(page.getByRole('status')).toHaveText('Membro adicionado.');

  // An in-use liquid item opens an ad-hoc cycle for the owner's member (AC-014.1).
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Forma').selectOption('liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Protocolo').selectOption('ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  // The owner's member doses 0,5 mg at 08:00.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const agendaRow = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await agendaRow.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  // The configuration is copied to Theo from the Protocolos screen (AC-015.1).
  await page.getByRole('link', { name: 'Protocolos' }).first().click();
  const ownerRow = page.getByTestId('protocol-row')
    .filter({ hasText: product.name })
    .filter({ hasNotText: 'Theo' });
  await ownerRow.getByRole('button', { name: 'Copiar' }).click();
  const copyDialog = page.getByRole('dialog');
  await copyDialog.getByLabel('Copiar a configuração para').selectOption({ label: 'Theo' });
  await copyDialog.getByRole('button', { name: 'Copiar configuração' }).click();
  await expect(page.getByRole('status')).toHaveText('Configuração copiada para Theo.');

  // The group now holds two cycles of the product, one per member, both at 0,5 mg.
  const theoRow = page.getByTestId('protocol-row').filter({ hasText: 'Theo' });
  await expect(page.getByTestId('protocol-row').filter({ hasText: product.name })).toHaveCount(2);
  await expect(theoRow).toContainText('0,5 mg');
  await expect(ownerRow).toContainText('0,5 mg');

  // The dose of Theo's copy changes to 1 mg and the owner's dose stays (AC-015.1).
  await theoRow.getByRole('button', { name: 'Detalhes' }).click();
  const details = page.getByRole('dialog');
  await details.getByRole('button', { name: 'Editar dose' }).click();
  await details.getByLabel('Nova dose (mg)').fill('1');
  await details.getByLabel('Motivo').selectOption('manual');
  await details.getByRole('button', { name: 'Salvar dose' }).click();
  await expect(page.getByRole('status')).toHaveText('Dose atualizada e ajuste registrado.');
  await details.getByRole('button', { name: /fechar|close/iu }).click();
  await expect(theoRow).toContainText('1 mg');
  await expect(ownerRow).toContainText('0,5 mg');

  // The real schedule shows both members at their own dose.
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const doses = page.getByTestId('dose-row');
  await expect(doses).toHaveCount(2);
  await expect(doses.filter({ hasText: '0,5 mg' })).toHaveCount(1);
  await expect(doses.filter({ hasText: '1 mg' })).toHaveCount(1);

  // A second copy of the same product to Theo is refused: one open cycle per member (FR-013).
  await page.getByRole('link', { name: 'Protocolos' }).first().click();
  await ownerRow.getByRole('button', { name: 'Copiar' }).click();
  await copyDialog.getByLabel('Copiar a configuração para').selectOption({ label: 'Theo' });
  await copyDialog.getByRole('button', { name: 'Copiar configuração' }).click();
  await expect(page.getByRole('alert')).toHaveText('Este membro já tem um ciclo aberto deste produto.');
});
