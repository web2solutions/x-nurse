import { expect, test } from '@playwright/test';
import { origins } from './origins';
import {
  createOperator, lastLink, operatorPassword, signUpCustomer,
} from './support';
import { totp } from './training-support';

// 003/FR-013 (T-111, AC-013.1): support records a deletion with a reason, the account confirms
// it from the real e-mail on the customer screen, support completes it by typing the e-mail,
// and the account no longer appears in the search while the request keeps who asked and why.

const { backoffice } = origins;

test('XNU-67 support requests, the account confirms, support completes a deletion', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);

  const office = await (await browser.newContext()).newPage();
  const agent = createOperator('support');
  await office.goto(`${backoffice}/entrar`);
  await office.getByLabel('E-mail').fill(agent);
  await office.getByLabel('Senha').fill(operatorPassword);
  await office.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await office.getByTestId('totp-secret').textContent())!.trim();
  await office.getByLabel('Código').fill(totp(secret));
  await office.getByRole('button', { name: 'Verificar' }).click();
  await expect(office).toHaveURL(/\/painel$/u);

  const menu = office.getByRole('navigation', { name: 'Principal' });
  await menu.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await office.getByRole('row', { name: new RegExp(email) }).click();
  await office.getByTestId('account-detail').getByRole('button', { name: 'Pedir exclusão da conta' }).click();
  const ask = office.getByRole('dialog', { name: 'Pedir a exclusão desta conta?' });
  await ask.getByLabel('Motivo do pedido').fill('Titular pediu por e-mail, chamado 9001');
  await ask.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(office.getByTestId('account-support-notice')).toContainText('Pedido de exclusão registrado.');

  // The deletion cannot complete before the account confirms.
  await office.keyboard.press('Escape');
  await menu.getByRole('link', { name: 'Exclusões' }).click();
  const row = office.getByTestId(/^deletion-row-/u).filter({ hasText: email });
  await expect(row).toContainText('Aguardando confirmação');
  await row.click();
  const detail = office.getByTestId('deletion-detail');
  await expect(detail).toContainText('Titular pediu por e-mail, chamado 9001');
  await expect(detail.getByRole('button', { name: 'Concluir exclusão' })).toBeDisabled();

  // The account opens the mailed link; nothing happens until the button is pressed.
  await page.goto(await lastLink(request, email, 'confirmar-exclusao'));
  await expect(page.getByRole('heading', { name: 'Excluir sua conta' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar exclusão da conta' }).click();
  await expect(page.getByText('Pedido confirmado')).toBeVisible();

  await office.keyboard.press('Escape');
  await office.getByRole('button', { name: 'Atualizar' }).click();
  await expect(row).toContainText('Confirmado pela conta');
  await row.click();
  await expect(detail.getByTestId('deletion-state')).toHaveText('Confirmado pela conta');
  await detail.getByRole('button', { name: 'Concluir exclusão' }).click();
  const confirm = office.getByRole('dialog', { name: 'Excluir esta conta?' });
  await expect(confirm.getByRole('button', { name: 'Excluir conta' })).toBeDisabled();
  await confirm.getByLabel(/Digite para confirmar/u).fill(email);
  await confirm.getByRole('button', { name: 'Excluir conta' }).click();
  await expect(office.getByTestId('deletions-notice')).toContainText('Exclusão concluída.');
  await expect(detail.getByTestId('deletion-state')).toHaveText('Concluído');
  await expect(detail).toContainText('Titular pediu por e-mail, chamado 9001');
  await expect(detail).toContainText(agent);

  await office.keyboard.press('Escape');
  await menu.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await expect(office.getByRole('row', { name: new RegExp(email) })).toHaveCount(0);
});
