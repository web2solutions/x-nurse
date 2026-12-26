import { expect, test } from '@playwright/test';
import { identity, projection } from './lake-projection';
import { origins } from './origins';
import {
  createOperator, lastLink, operatorPassword, signUpCustomer,
} from './support';
import { totp } from './training-support';
import choose from './choice';

// 003/FR-013 (T-111, AC-013.1): support records a deletion with a reason, the account confirms
// it from the real e-mail on the customer screen, support completes it by typing the e-mail,
// and the account no longer appears in the search while the request keeps who asked and why.

const { backoffice } = origins;

test('XNU-67 support requests, the account confirms, support completes a deletion', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  // 034/AC-012.3. Keep consent enabled until the real deletion completes.
  const subject = await identity(email);
  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  await page.getByLabel('Peso (kg)').fill('72,5');
  await page.getByRole('checkbox', { name: /Autorizo o uso/ }).check();
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');
  expect(await projection(subject)).toHaveLength(1);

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
  await expect(office.getByTestId('account-support-notice')).toContainText(`Pedido de exclusão de ${email} registrado.`);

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
  await confirm.getByLabel(/Digite para confirmar/u).fill(`other-${email}`);
  await expect(confirm.getByRole('button', { name: 'Excluir conta' })).toBeDisabled();
  await confirm.getByLabel(/Digite para confirmar/u).fill(` ${email} `);
  await expect(confirm.getByRole('button', { name: 'Excluir conta' })).toBeDisabled();
  await confirm.getByLabel(/Digite para confirmar/u).fill(email);
  await confirm.getByRole('button', { name: 'Excluir conta' }).click();
  await expect(office.getByTestId('deletions-notice')).toContainText('Exclusão concluída.');
  await expect(detail.getByTestId('deletion-state')).toHaveText('Concluído');
  await expect(detail).toContainText('Titular pediu por e-mail, chamado 9001');
  await expect(detail).toContainText(agent);
  expect(await projection(subject)).toHaveLength(0);

  await office.keyboard.press('Escape');
  await menu.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await expect(office.getByRole('row', { name: new RegExp(email) })).toHaveCount(0);
});

// XNU-153 (003/FR-013, 002/FR-017): support records the deletion of one member of the account's
// group — a member without an account of their own — the account confirms by the same mailed
// link, support completes it by typing the member name, and the member is gone while the
// account, its group, and the audit record of who asked and why remain.

test('XNU-153 support requests, the account confirms, support completes a member deletion', async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  const email = await signUpCustomer(page, request);

  // The group owner adds a dependent member who has no account of their own.
  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Theo');
  await choose(page.getByLabel('Papel'), 'dependent');
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  await expect(page.getByRole('status')).toHaveText('Membro adicionado.');
  await expect(page.getByTestId('member-row').filter({ hasText: 'Theo' })).toContainText('Sem conta');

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
  const members = office.getByTestId('group-members');
  await expect(members).toContainText('Theo');
  await expect(members.getByRole('button', { name: 'Pedir exclusão de Theo' })).toBeVisible();
  await members.getByRole('button', { name: 'Pedir exclusão de Theo' }).click();
  const ask = office.getByRole('dialog', { name: 'Pedir a exclusão de Theo?' });
  await ask.getByLabel('Motivo do pedido').fill('Família pediu a retirada de Theo, chamado 9002');
  await ask.getByRole('button', { name: 'Registrar pedido' }).click();
  await expect(office.getByTestId('account-support-notice')).toContainText('Pedido de exclusão de Theo registrado.');

  // The member request cannot complete before the account confirms.
  await office.keyboard.press('Escape');
  await menu.getByRole('link', { name: 'Exclusões' }).click();
  const row = office.getByTestId(/^deletion-row-/u).filter({ hasText: 'Theo' });
  await expect(row).toContainText('Aguardando confirmação');
  await row.click();
  const detail = office.getByTestId('deletion-detail');
  await expect(detail).toContainText('Família pediu a retirada de Theo, chamado 9002');
  await expect(detail.getByRole('button', { name: 'Concluir exclusão' })).toBeDisabled();

  // The account opens the mailed link and sees the member named; nothing happens until the press.
  await page.goto(await lastLink(request, email, 'confirmar-exclusao'));
  await expect(page.getByRole('heading', { name: 'Excluir membro Theo' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar exclusão de Theo' }).click();
  await expect(page.getByText('Pedido confirmado')).toBeVisible();

  await office.keyboard.press('Escape');
  await office.getByRole('button', { name: 'Atualizar' }).click();
  await expect(row).toContainText('Confirmado pela conta');
  await row.click();
  await expect(detail.getByTestId('deletion-state')).toHaveText('Confirmado pela conta');
  await detail.getByRole('button', { name: 'Concluir exclusão' }).click();
  const confirm = office.getByRole('dialog', { name: 'Excluir este membro?' });
  await expect(confirm.getByRole('button', { name: 'Excluir membro' })).toBeDisabled();
  await confirm.getByLabel(/Digite para confirmar/u).fill('Theodore');
  await expect(confirm.getByRole('button', { name: 'Excluir membro' })).toBeDisabled();
  await confirm.getByLabel(/Digite para confirmar/u).fill('Theo');
  await confirm.getByRole('button', { name: 'Excluir membro' }).click();
  await expect(office.getByTestId('deletions-notice')).toContainText('Exclusão concluída.');
  await expect(office.getByTestId('deletions-notice')).toContainText('a conta continua');
  await expect(detail.getByTestId('deletion-state')).toHaveText('Concluído');
  await expect(detail).toContainText('Família pediu a retirada de Theo, chamado 9002');
  await expect(detail).toContainText(agent);

  // The member is gone from the group; the account and its data remain. The customer page is
  // still on the mailed link's confirmation screen, so it navigates back to the app.
  await page.goto(`${origins.web}/grupo`);
  await expect(page.getByTestId('member-row').filter({ hasText: 'Theo' })).toHaveCount(0);

  await office.keyboard.press('Escape');
  await menu.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await expect(office.getByRole('row', { name: new RegExp(email) })).toHaveCount(1);
});
