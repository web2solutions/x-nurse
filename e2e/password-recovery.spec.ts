import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

// XNU-90 (002/FR-004, FR-028, FR-030; AC-028.1, AC-030.1): a customer asks for a recovery link
// on the real screen, receives it through the real API in Mailpit, sets a new password, every
// previous session ends, the security notice arrives without a secret or a sign-in link, and
// only the new password signs in. Real screen, real API, real Postgres; nothing is stubbed.

const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';

type MailpitMessage = { ID: string; Subject: string };

/** The text of the newest message to the address whose body matches the pattern. */
async function mailText(
  request: APIRequestContext,
  email: string,
  pattern: RegExp,
): Promise<string> {
  let text = '';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: MailpitMessage[] };
    const bodies = await Promise.all(messages.map(async ({ ID }) => {
      const message = await request.get(`${mailpit}/api/v1/message/${ID}`);
      const { Text } = await message.json() as { Text: string };
      return Text;
    }));
    text = bodies.find((body) => pattern.test(body)) ?? '';
    return text;
  }, { timeout: 30_000 }).not.toBe('');
  return text;
}

test('a customer recovers the password by e-mail and every old session ends', async ({ page, request, browser }) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';
  const nextPassword = 'outra frase ainda mais segura';

  // Sign up and confirm through the real screens and the real confirmation e-mail.
  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  const confirmation = /https?:\/\/\S+\/confirmar#[\w-]+/u.exec(
    await mailText(request, email, /\/confirmar#/u),
  );
  await page.goto(confirmation![0]);
  await expect(page.getByText('E-mail confirmado')).toBeVisible();

  // A second device stays signed in while the recovery happens.
  const phone = await browser.newContext();
  const phonePage = await phone.newPage();
  await phonePage.goto('/entrar');
  await phonePage.getByLabel('E-mail').fill(email);
  await phonePage.getByLabel('Senha', { exact: true }).fill(password);
  await phonePage.getByRole('button', { name: 'Entrar' }).click();
  await expect(phonePage).toHaveURL(/\/hoje$/u);

  // Ask for the recovery link from the sign-in screen.
  await page.goto('/entrar');
  await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
  // Same React Router race as the sign-up test: the address commits before the DOM swap, so
  // pin the new page's heading before filling.
  await expect(page).toHaveURL(/\/esqueci-a-senha$/u);
  await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await expect(page.getByText('vale por 1 hora')).toBeVisible();

  const recovery = /https?:\/\/\S+\/recuperar-senha#[\w-]+/u.exec(
    await mailText(request, email, /\/recuperar-senha#/u),
  );
  await page.goto(recovery![0]);
  await expect(page).toHaveURL(/\/recuperar-senha$/u);

  await page.getByLabel('Nova senha').fill(nextPassword);
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page.getByText('Senha alterada')).toBeVisible();

  // The link dies after one use. Leave the page first so the screen remounts with the token.
  await page.goto('/entrar');
  await page.goto(recovery![0]);
  await page.getByLabel('Nova senha').fill(nextPassword);
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page.getByRole('alert')).toContainText('Link inválido ou expirado');

  // The security notice of 002/FR-028 arrived: no secret, no link that signs anyone in.
  const notice = await mailText(request, email, /senha da sua conta x-nurse foi alterada/u);
  expect(notice).not.toContain('http');

  // The second device's renewal cookie is dead: a reload sends it back to sign-in (AC-030.1).
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/entrar$/u);
  await phone.close();

  // The old password is dead; the new one signs in.
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
  await page.getByLabel('Senha', { exact: true }).fill(nextPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
});
