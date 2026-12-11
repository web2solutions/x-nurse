import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { createOperator, operatorPassword, signUpCustomer } from './support';
import { totp } from './training-support';

// 003/FR-012 (T-110, AC-012.1): a member saves sealed health notes on the real customer screen;
// support finds the account, sees the item masked, reveals it with a justification, reads it,
// and the screen masks it again when the reveal runs out. The server side of the expiry (a read
// after the window answers 410 and returns no row to app_reveal) is proven on Postgres in
// health-reveal-flow.test.ts; here the browser clock moves past the window.

const { backoffice } = origins;

test('XNU-67 support reveals sealed health notes with a justification, then they mask again', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  await page.getByLabel('Nome de exibição').fill('Ana Lima');
  await page.getByLabel('Observações de saúde').fill('Alergia a dipirona');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');

  const office = await (await browser.newContext()).newPage();
  await office.clock.install();
  const agent = createOperator('support');
  await office.goto(`${backoffice}/entrar`);
  await office.getByLabel('E-mail').fill(agent);
  await office.getByLabel('Senha').fill(operatorPassword);
  await office.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await office.getByTestId('totp-secret').textContent())!.trim();
  await office.getByLabel('Código').fill(totp(secret));
  await office.getByRole('button', { name: 'Verificar' }).click();
  await expect(office).toHaveURL(/\/painel$/u);

  await office.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await office.getByRole('row', { name: new RegExp(email) }).click();
  const panel = office.getByTestId('health-reveal');
  await expect(panel).toContainText('Perfil de saúde');
  await expect(panel).not.toContainText('dipirona');

  await panel.getByRole('button', { name: 'Revelar' }).click();
  const dialog = office.getByRole('dialog', { name: 'Revelar este dado de saúde?' });
  await dialog.getByLabel('Motivo da revelação').fill('curto');
  await expect(dialog.getByRole('button', { name: 'Revelar' })).toBeDisabled();
  await dialog.getByLabel('Motivo da revelação').fill('Cliente pediu revisão no chamado 4821');
  await dialog.getByRole('button', { name: 'Revelar' }).click();
  await expect(panel.getByTestId('revealed-content')).toContainText('Alergia a dipirona');
  await expect(panel.getByTestId('reveal-notice')).toContainText('A leitura ficou registrada na auditoria.');
  await expect(panel).toContainText('Visível até');

  // The window is 15 minutes by default; past it the screen drops the content.
  await office.clock.fastForward('16:00');
  await expect(panel.getByTestId('revealed-content')).toHaveCount(0);
  await expect(panel).not.toContainText('dipirona');
  await expect(panel.getByTestId('reveal-notice')).toHaveText('A revelação expirou; o conteúdo voltou a ficar oculto.');
});
