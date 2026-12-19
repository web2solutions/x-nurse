import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 012 (FR-001..FR-004): the Protocolos screen shows every protocol of the group with its
// adherence, saves the detail, and records a dose adjustment. Real screens, real API, real
// Postgres (AGENTS.md section 9).

test('AC-001.1 AC-003.1 AC-004.1 protocol detail, adherence, and a dose adjustment', async ({ page, request }) => {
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
  await page.getByLabel('Lote').fill('L-1');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Protocolos' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await expect(protocol).toHaveCount(1);
  await expect(protocol.getByText('Ativo')).toBeVisible();

  // The dialog shows the adherence of the last thirty days and saves the detail (AC-001.1).
  await protocol.getByRole('button', { name: 'Detalhes' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('protocol-adherence')).toContainText('Adesão dos últimos 30 dias');
  await expect(dialog.getByText('Nenhum ajuste registrado ainda.')).toBeVisible();
  await dialog.getByLabel('Descrição').fill('Ciclo de oito semanas.');
  await dialog.getByLabel('Notas').fill('Guardar na geladeira.');
  await dialog.getByLabel('Fim planejado').fill('2027-02-01');
  await dialog.getByRole('button', { name: 'Salvar detalhes' }).click();
  await expect(page.getByRole('status')).toHaveText('Detalhes salvos.');

  // A dose change asks for the reason and lands on the adjustment list (AC-004.1).
  await dialog.getByRole('button', { name: 'Editar dose' }).click();
  await dialog.getByLabel('Nova dose (mg)').fill('1');
  await choose(dialog.getByLabel('Motivo'), 'titration_up');
  const doseTime = dialog.getByLabel('Horário da dose');
  if (await doseTime.count()) {
    await doseTime.fill('09:00');
  }
  await dialog.getByLabel('Nota do ajuste').fill('Tolerância boa.');
  await dialog.getByRole('button', { name: 'Salvar dose' }).click();
  await expect(page.getByRole('status')).toHaveText('Dose atualizada e ajuste registrado.');
  await expect(dialog.getByTestId('adjustment-list')).toContainText('Tolerância boa.');
  await dialog.getByRole('button', { name: /fechar|close/iu }).click();

  // The lifecycle buttons walk the states (AC-002.x sibling of 001/AC-010.1).
  await protocol.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo pausado.');
  await expect(protocol.getByText('Pausado')).toBeVisible();
  await protocol.getByRole('button', { name: 'Ativar' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo ativado.');
  await protocol.getByRole('button', { name: 'Concluir' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo concluído.');
  await expect(protocol.getByText('Concluído')).toBeVisible();
});
