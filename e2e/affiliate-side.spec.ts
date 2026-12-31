import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import {
  createOperator, googlePerson, operatorPassword, signUpCustomer,
} from './support';

// 001/FR-037, 002/FR-020, AC-037.1 (XNU-157): the affiliate's own side on the real screens,
// the real API and real Postgres. Finance sets the sign-up commission; the customer activates
// a code and copies the link; another person opens the link (the click is recorded) and signs
// up through it (the pending commission is created); finance approves it; the affiliate asks
// for a payout up to the available balance, and everything stays after leaving and coming back.

const { backoffice, api, site } = origins;

test('XNU-157 affiliate side: link, click, commission at sign-up, payout request (AC-037.1)', async ({ page, request, browser }) => {
  test.setTimeout(300_000);
  const code = `e2e-${randomUUID().slice(0, 8)}`;

  // 002/FR-020: finance turns the sign-up commission on through the backoffice screen.
  const finance = createOperator('affiliate finance');
  // The suite shares one database, and the screen disables "Salvar comissão" while the typed
  // amount equals the stored one; pin the stored amount through the same admin API so the
  // screen flow below starts from the off state no matter what a previous run left behind.
  const financeSignIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: finance, password: operatorPassword },
  });
  const { token: financeToken } = await financeSignIn.json() as { token: string };
  const pinned = await request.put(`${api}/v1/admin/affiliate-commission`, {
    headers: { authorization: `Bearer ${financeToken}` },
    data: { commissionCents: 0 },
  });
  expect(pinned.status(), await pinned.text()).toBe(200);
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(finance);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Afiliados' }).click();
  const setting = page.getByTestId('commission-setting');
  // The first load fills the input with the stored amount; wait for it before typing.
  await expect(setting.getByLabel('Comissão por cadastro (R$)')).toHaveValue('0,00');
  await setting.getByLabel('Comissão por cadastro (R$)').fill('20,00');
  await setting.getByRole('button', { name: 'Salvar comissão' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId('affiliates-message'))
    .toHaveText(/geram R\$\s*20,00 de comissão\./u);

  // The customer activates a code on the referral screen and sees the link.
  const affiliate = await browser.newPage();
  await signUpCustomer(affiliate, request);
  await affiliate.goto('/indicar');
  await affiliate.getByLabel('Código').fill(code);
  await affiliate.getByRole('button', { name: 'Ativar código' }).click();
  await expect(affiliate.getByTestId('referral-notice')).toContainText('Código ativado');
  await expect(affiliate.getByTestId('referral-link')).toContainText(`/convite/${code}`);

  // AC-037.1: another person opens the link; the click is recorded and the page says so, and
  // the sign-up through the link creates the pending commission with the account.
  const invited = await browser.newPage();
  // 005/FR-014: the site landing records the click and leads to the app's sign-up with the code.
  await invited.goto(ptSite(site, `/convite/${code}`));
  await expect(invited).toHaveURL(/\/criar-conta\?ref=.*/u);
  await expect(invited.getByTestId('referral-note')).toContainText(code);
  await invited.getByLabel('E-mail').fill(`e2e-${randomUUID()}@example.test`);
  await invited.getByLabel('Senha', { exact: true }).fill('uma frase longa e segura');
  await invited.getByRole('checkbox').check();
  await invited.getByRole('button', { name: 'Criar conta' }).click();
  await expect(invited.getByText('Verifique seu e-mail')).toBeVisible();
  await invited.close();

  // The affiliate follows the numbers: one click, one sign-up, the pending commission.
  await affiliate.reload();
  const numbers = affiliate.getByTestId('referral-numbers');
  await expect(numbers).toContainText('Cliques');
  await expect(numbers.getByText('1', { exact: true }).first()).toBeVisible();
  await expect(affiliate.getByTestId('my-commission')).toHaveText(/R\$\s*20,00/u);
  await expect(affiliate.getByTestId('my-commission')).toContainText('Em análise');
  await expect(affiliate.getByTestId('referral-available')).toHaveText(/R\$\s*0,00/u);

  // The click route answers the same for a code that does not exist.
  const unknown = await request.post(`${api}/v1/public/affiliates/ninguem/clicks`);
  expect(unknown.status()).toBe(204);

  // Finance approves the commission; the balance becomes available.
  await page.getByRole('navigation', { name: 'Principal' }).locator('a[href="/painel"]').click();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Afiliados' }).click();
  await page.getByTestId(`affiliate-row-${code}`).click();
  const detail = page.getByTestId('affiliate-detail');
  await detail.getByRole('tab', { name: /Comissões/u }).click();
  await detail.getByRole('button', { name: 'Aprovar' }).click();
  await page.getByRole('dialog', { name: 'Aprovar comissão?' })
    .getByRole('button', { name: 'Aprovar' }).click();
  await expect(detail.getByTestId('affiliate-balance')).toHaveText(/20,00/u);

  // The affiliate cannot ask for more than the balance, and asks for part of it.
  await affiliate.reload();
  await expect(affiliate.getByTestId('referral-available')).toHaveText(/R\$\s*20,00/u);
  const requestButton = affiliate.getByRole('button', { name: 'Pedir saque' });
  await affiliate.getByLabel('Valor (R$)').fill('25,00');
  await expect(requestButton).toBeDisabled();
  await affiliate.getByLabel('Valor (R$)').fill('15,00');
  await requestButton.click();
  await expect(affiliate.getByTestId('referral-notice')).toContainText('Saque solicitado');
  await expect(affiliate.getByTestId('referral-available')).toHaveText(/R\$\s*5,00/u);
  const payouts = affiliate.locator('[data-testid^="my-payout-"]');
  await expect(payouts).toHaveCount(1);
  await expect(payouts.first()).toHaveText(/R\$\s*15,00/u);
  await expect(payouts.first()).toContainText('Solicitado');

  // 001/AC-001.3: a Google sign-up through the link gives one more commission, and only one.
  // An account that already exists, an unknown code, and a bad code give none.
  const enterWithGoogle = async (email: string, ref: string) => {
    const person = await browser.newPage();
    await googlePerson(person, email);
    await person.goto(`/criar-conta?ref=${ref}`);
    await person.getByRole('button', { name: 'Continuar com Google' }).click();
    await expect(person).toHaveURL(/\/hoje$/u);
    await expect(person.getByTestId('signed-in-email')).toHaveText(email);
    await person.close();
  };
  const commissions = affiliate.getByTestId('my-commission');
  const invitedByGoogle = `e2e-google-${randomUUID()}@example.test`;
  await expect(commissions).toHaveCount(1);
  await enterWithGoogle(invitedByGoogle, code);
  await affiliate.reload();
  await expect(commissions).toHaveCount(2);
  const pending = commissions.filter({ hasText: 'Em análise' });
  await expect(pending).toHaveCount(1);
  await expect(pending).toHaveText(/R\$\s*20,00/u);
  await enterWithGoogle(invitedByGoogle, code);
  await enterWithGoogle(`e2e-google-${randomUUID()}@example.test`, `e2e-${randomUUID().slice(0, 8)}`);
  await enterWithGoogle(`e2e-google-${randomUUID()}@example.test`, '--');
  await affiliate.reload();
  await expect(affiliate.getByTestId('referral-available')).toHaveText(/R\$\s*5,00/u);
  await expect(commissions).toHaveCount(2);

  // Everything stays: leave the screen and come back.
  await affiliate.goto('/hoje');
  await affiliate.getByRole('link', { name: 'Indicar amigos' }).click();
  await expect(affiliate.getByTestId('referral-link')).toContainText(`/convite/${code}`);
  await expect(affiliate.locator('[data-testid^="my-payout-"]')).toHaveCount(1);
  await affiliate.close();

  // An account without an activated code sees the activation card, never another affiliate.
  const stranger = await browser.newPage();
  await signUpCustomer(stranger, request);
  await stranger.goto('/indicar');
  await expect(stranger.getByText('Ative seu código de convite')).toBeVisible();
  await stranger.close();
});
