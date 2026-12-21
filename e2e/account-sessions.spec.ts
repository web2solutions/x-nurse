import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { confirmationLink } from './support';

// 018/AC-001.1, AC-002.1, AC-002.2, AC-003.1 (001/AC-048.1, 002/FR-029, FR-030): the account
// settings screen lists the person's sessions, ends one or all after the current password,
// and an ended device must sign in again. Real screen, real API, real Postgres.

const phoneAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) '
  + 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
}

async function confirmEnd(page: Page, password: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Confirmar a senha' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Senha atual').fill(password);
  await dialog.getByRole('button', { name: 'Encerrar' }).click();
}

test('the account screen lists sessions and ends one or all after the password', async ({
  page, request, browser,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();

  await signIn(page, email, password);

  const phone = await browser.newContext({ userAgent: phoneAgent });
  const phonePage = await phone.newPage();
  await signIn(phonePage, email, password);

  // AC-001.1: both sessions appear, with a device description and last use, and this one
  // is marked current.
  await page.goto('/configuracoes');
  await expect(page.getByRole('heading', { name: 'Segurança' })).toBeVisible();
  await expect(page.getByText('iPhone · Safari')).toBeVisible();
  await expect(page.getByText('Esta sessão')).toBeVisible();
  await expect(page.getByText(/Último uso/u)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Encerrar iPhone · Safari' })).toBeVisible();

  // AC-002.2: a wrong password ends nothing and the dialog shows the error.
  await page.getByRole('button', { name: 'Encerrar iPhone · Safari' }).click();
  await confirmEnd(page, 'senha atual errada de proposito');
  await expect(page.getByRole('dialog', { name: 'Confirmar a senha' }).getByRole('alert'))
    .toContainText('A senha atual está incorreta.');
  await page.getByRole('dialog', { name: 'Confirmar a senha' })
    .getByRole('button', { name: 'Voltar' }).click();
  await expect(page.getByText('iPhone · Safari')).toBeVisible();
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/hoje$/u);

  // AC-002.1: the correct password ends the phone session, and the phone must sign in again.
  await page.getByRole('button', { name: 'Encerrar iPhone · Safari' }).click();
  await confirmEnd(page, password);
  await expect(page.getByText('iPhone · Safari')).toHaveCount(0);
  await expect(page.getByText('Esta sessão')).toBeVisible();
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/entrar$/u);
  await phone.close();

  // AC-003.1: ending every session signs this device out too.
  await page.getByRole('button', { name: 'Encerrar todas as sessões' }).click();
  await confirmEnd(page, password);
  await expect(page).toHaveURL(/\/entrar/u);
  await page.goto('/configuracoes');
  await expect(page).toHaveURL(/\/entrar/u);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/entrar/u);
});

test('XNU-260 end-all during renewal leaves both devices signed out', async ({
  page, request, browser,
}) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await signIn(page, email, password);

  const phone = await browser.newContext({ userAgent: phoneAgent });
  const phonePage = await phone.newPage();
  await signIn(phonePage, email, password);
  await page.goto('/configuracoes');
  await expect(page.getByText('iPhone · Safari')).toBeVisible();
  await expect(page.getByText('Esta sessão')).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await phonePage.route('**/v1/app/auth/renew', async (route) => {
    await held;
    await route.continue();
  });
  const renewing = phonePage.reload();
  await page.getByRole('button', { name: 'Encerrar todas as sessões' }).click();
  await confirmEnd(page, password);
  release();
  await renewing;
  await expect(page).toHaveURL(/\/entrar/u);
  await expect(phonePage).toHaveURL(/\/entrar/u);
  await phonePage.goto('/configuracoes');
  await expect(phonePage).toHaveURL(/\/entrar/u);
  await phone.close();

  await signIn(page, email, password);
  await page.goto('/configuracoes');
  await expect(page.getByText('Esta sessão')).toBeVisible();
});
