import { expect, test } from '@playwright/test';
import { origins } from './origins';
import {
  bearer, memberPassword, memberToken, newEmail, signUpMember,
} from './training-support';

const { api, backoffice, web } = origins;

test('003/AC-001.1 a confirmed customer cannot use their session or password in the backoffice', async ({ page }) => {
  const email = newEmail('operator-boundary');
  await signUpMember(page.request, email);
  const headers = bearer(await memberToken(page.request, email));
  expect((await page.request.get(`${api}/v1/app/auth/sessions`, { headers })).status()).toBe(200);
  expect((await page.request.get(`${api}/v1/admin/me`, { headers })).status()).toBe(401);

  await page.goto(`${backoffice}/entrar`);
  expect(new URL(page.url()).origin).not.toBe(new URL(web).origin);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /\bnoindex\b/u);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(memberPassword);
  const denied = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/v1/admin/auth/sign-in' && response.request().method() === 'POST'
  ));
  await page.getByRole('button', { name: 'Continuar' }).click();
  expect((await denied).status()).toBe(401);
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos.');
  await expect(page).toHaveURL(`${backoffice}/entrar`);
  await expect(page.getByTestId('operator-email')).toHaveCount(0);
  await expect(page.getByTestId('totp-secret')).toHaveCount(0);
});
