import { expect, test } from '@playwright/test';
import { identity, projection } from './lake-projection';
import { origins } from './origins';
import {
  createOperator, lastLink, operatorPassword, signUpCustomer,
} from './support';
import { db, totp } from './training-support';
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

  // 002/AC-017.1, T-023, T-123. Generate a valid blank PDF without copying user data.
  const blank = await page.context().newPage();
  const pdf = await blank.pdf();
  await blank.close();
  await page.getByRole('link', { name: 'Exames' }).first().click();
  await expect(page.getByLabel('Membro')).not.toHaveValue('');
  await choose(page.getByLabel('Origem'), 'pdf');
  await page.getByLabel('Data de coleta').fill(new Date().toLocaleDateString('en-CA'));
  await page.getByLabel('Analito').fill('Colesterol total');
  await page.getByLabel('Valor').fill('185');
  await page.getByLabel('Unidade').fill('mg/dL');
  await page.getByLabel('Arquivo PDF (até 5 MB)').setInputFiles({
    name: 'exame.pdf', mimeType: 'application/pdf', buffer: pdf,
  });
  await page.getByRole('button', { name: 'Salvar exame' }).click();
  await expect(page.getByRole('status')).toHaveText('Exame salvo.');
  await page.getByTestId('exam-row').getByRole('button', { name: 'Abrir' }).click();
  const href = await page.getByTestId('exam-file').getAttribute('href');
  if (!href) throw new Error('Missing file grant for the stored exam.');
  const grant = new URL(href, origins.api);
  expect(grant.origin).toBe(origins.api);
  expect(grant.pathname).toMatch(/^\/v1\/app\/files\/[a-f0-9-]{36}$/u);
  expect(grant.searchParams.has('grant')).toBe(true);
  const file = await request.get(grant.href);
  expect(file.status()).toBe(200);
  expect(await file.body()).toEqual(pdf);

  const attachment = async () => {
    const client = await db();
    try {
      const state = await client.query<{ stored: boolean; linked: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM group_files WHERE id = $1) AS stored,
                EXISTS (SELECT 1 FROM lab_results WHERE file_id = $1) AS linked`,
        [grant.pathname.split('/').at(-1)],
      );
      return state.rows[0];
    } finally {
      await client.end();
    }
  };
  expect(await attachment()).toEqual({ stored: true, linked: true });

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
  const accountId = (await row.getAttribute('data-testid'))?.slice('deletion-row-'.length);
  expect(accountId).toBeTruthy();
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

  // The unexpired grant no longer works, and neither the result nor the bytes remain.
  expect((await request.get(grant.href)).status()).toBe(404);
  expect(await attachment()).toEqual({ stored: false, linked: false });
  const client = await db();
  try {
    const audit = await client.query<{ requester: string; deleted: boolean }>(
      `SELECT o.email AS requester, NOT EXISTS (
         SELECT 1 FROM accounts WHERE id = r.account_id
       ) AS deleted
       FROM deletion_requests r
       JOIN operators o ON o.id = r.requested_by_operator
       JOIN audit_events a ON a.operator_id = o.id::text
         AND a.target = 'deletion_request:' || r.id::text || ':requested'
       WHERE r.account_id = $1 AND a.action = 'deletion:write' AND a.result = 'allowed'`,
      [accountId],
    );
    expect(audit.rows).toEqual([{ requester: agent, deleted: true }]);
  } finally {
    await client.end();
  }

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
