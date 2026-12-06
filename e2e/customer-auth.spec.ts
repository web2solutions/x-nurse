import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

// S1 (XNU-79): a customer signs up, confirms from the real e-mail in Mailpit, signs in, keeps
// the session across a reload through the HttpOnly renewal cookie, and signs out. Real screen,
// real API, real Postgres; nothing is stubbed.

const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';

async function confirmationLink(request: APIRequestContext, email: string): Promise<string> {
  let link = '';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    if (messages.length === 0) {
      return '';
    }
    const message = await request.get(`${mailpit}/api/v1/message/${messages[0]!.ID}`);
    const { Text } = await message.json() as { Text: string };
    link = /https?:\/\/\S+\/confirmar#[\w-]+/u.exec(Text)?.[0] ?? '';
    return link;
  }, { timeout: 15_000 }).not.toBe('');
  return link;
}

test('a customer signs up, confirms by e-mail, signs in, stays signed in, and signs out', async ({ page, request }) => {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/hoje');
  await expect(page).toHaveURL(/\/entrar$/u);

  await page.getByRole('link', { name: 'Criar conta grátis' }).click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('Confirme seu e-mail');

  const link = await confirmationLink(request, email);
  await page.goto(link);
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await expect(page).toHaveURL(/\/confirmar$/u);

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mas longa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');

  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

  const cookies = await page.context().cookies();
  const renewal = cookies.find((cookie) => cookie.name === '__Host-xn_renew');
  expect(renewal).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('xn_renew');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).toBe('{}');

  await page.reload();
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await page.goto('/hoje');
  await expect(page).toHaveURL(/\/entrar$/u);
});
