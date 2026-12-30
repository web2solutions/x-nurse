import type { Page } from '@playwright/test';
import { expect, test } from './lake-custody';
import { signUpCustomer } from './support';
import choose from './choice';

// 001/NFR-002 (T-027/T-127, XNU-190): account deletion succession. When the owner closes their
// account, the group passes to the member whose account is the oldest; the last account takes
// the group with it. Real screens, real API, real Postgres.

const password = 'uma frase longa e segura';

/** The owner adds a dependent member and returns the single-use invitation link card. */
const invite = async (page: Page, name: string) => {
  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await choose(page.getByLabel('Papel'), 'dependent');
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  await expect(page.getByRole('status')).toHaveText('Membro adicionado.');
  const row = page.getByTestId('member-row').filter({ hasText: name });
  await row.getByRole('button', { name: `Convidar ${name}` }).click();
  // The invite card renders heading and link in the same state update; wait for the heading so
  // the inputValue below never reads the previous invite's link still sitting in the card.
  await expect(page.getByRole('heading', { name: `Convite para ${name}` })).toBeVisible();
  const link = page.getByLabel('Link do convite');
  await expect(link).toHaveValue(/\/convite\/[\w-]+$/u);
  return link.inputValue();
};

const acceptInvite = async (page: Page, link: string) => {
  await page.goto(new URL(link).pathname);
  await page.getByRole('button', { name: 'Aceitar convite' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
};

/** The signed-in owner closes the account from the settings screen and lands on sign-in. */
const closeOwnAccount = async (page: Page) => {
  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Encerrar conta' }).click();
  const dialog = page.getByRole('dialog', { name: 'Encerrar a conta' });
  await dialog.getByLabel('Senha atual').fill(password);
  await dialog.getByRole('button', { name: 'Apagar a conta' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
};

/** A deleted account's credentials no longer open a session (the empty subsequent read). */
const expectSignInRefused = async (page: Page, email: string) => {
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
};

test('NFR-002 the owner closing the account passes the group to the oldest remaining account', async ({ page, browser, request }) => {
  test.setTimeout(300_000);
  const ownerEmail = await signUpCustomer(page, request);

  // Two more accounts join the group, Bia before Caio, so Bia holds the oldest member account.
  const biaLink = await invite(page, 'Bia');
  const biaContext = await browser.newContext();
  const bia = await biaContext.newPage();
  await signUpCustomer(bia, request);
  await acceptInvite(bia, biaLink);

  const caioLink = await invite(page, 'Caio');
  const caioContext = await browser.newContext();
  const caio = await caioContext.newPage();
  await signUpCustomer(caio, request);
  await acceptInvite(caio, caioLink);

  // Before the deletion neither invited account reaches the owner-gated settings screen.
  await bia.goto('/configuracoes');
  await expect(bia.getByRole('alert')).toHaveText('Somente o dono do grupo muda as configurações.');
  await caio.goto('/configuracoes');
  await expect(caio.getByRole('alert')).toHaveText('Somente o dono do grupo muda as configurações.');

  // The owner closes the account from the settings screen.
  await closeOwnAccount(page);

  // The deleted account reads empty: its credentials no longer open a session.
  await expectSignInRefused(page, ownerEmail);

  // The oldest remaining account inherits the group: the owner-gated settings screen opens.
  await bia.goto('/configuracoes');
  await expect(bia.getByLabel('Nome do grupo')).toBeVisible();
  await expect(bia.getByRole('alert')).toHaveCount(0);

  // The newer remaining account is still not the owner.
  await caio.goto('/configuracoes');
  await expect(caio.getByRole('alert')).toHaveText('Somente o dono do grupo muda as configurações.');

  // The group data survived the handover.
  await bia.goto('/grupo');
  await expect(bia.getByTestId('member-row').filter({ hasText: 'Caio' })).toBeVisible();

  await biaContext.close();
  await caioContext.close();
});

test('NFR-002 the last account takes the group with it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  await closeOwnAccount(page);
  await expectSignInRefused(page, email);
});
