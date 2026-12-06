import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

// XNU-91, 002/FR-021: after ten failed sign-ins for one account within 15 minutes, the real
// sign-in screen shows the dedicated limit error, and the API refuses before checking the password.

test('FR-021: after ten failed sign-ins the account sees the limit error on the sign-in screen', async ({ page }) => {
  test.setTimeout(90_000);
  const email = `e2e-limit-${randomUUID()}@example.test`;

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mas longa');
  await Array.from({ length: 10 }).reduce(async (previous) => {
    await previous;
    const answer = page.waitForResponse((response) => response.url().endsWith('/v1/app/auth/sign-in'));
    await page.getByRole('button', { name: 'Entrar' }).click();
    expect((await answer).status()).toBe(401);
    await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
  }, Promise.resolve());

  const limited = page.waitForResponse((response) => response.url().endsWith('/v1/app/auth/sign-in'));
  await page.getByRole('button', { name: 'Entrar' }).click();
  expect((await limited).status()).toBe(429);
  await expect(page.getByRole('alert')).toContainText('Muitas tentativas. Aguarde 15 minutos');
});
