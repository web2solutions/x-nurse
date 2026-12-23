import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

// XNU-221 (002/FR-027, FR-028, FR-029, FR-030; AC-030.1): a signed-in customer changes the
// password on the real settings screen, re-authenticating with the current password, with a
// live strength indicator (FR-027), the notice e-mail out (FR-028), and the other device's
// session ended (AC-030.1) while the session that changed stays signed in. Real screen, real
// API, real Postgres; nothing is stubbed.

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

test('a signed-in customer changes the password and every other session ends', async ({ page, request, browser }) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';
  const nextPassword = 'outra frase ainda mais segura e longa';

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

  // The desktop signs in; a second device (phone) stays signed in meanwhile.
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);

  const phone = await browser.newContext();
  const phonePage = await phone.newPage();
  await phonePage.goto('/entrar');
  await phonePage.getByLabel('E-mail').fill(email);
  await phonePage.getByLabel('Senha', { exact: true }).fill(password);
  await phonePage.getByRole('button', { name: 'Entrar' }).click();
  await expect(phonePage).toHaveURL(/\/hoje$/u);

  // FR-029: a wrong current password is refused on the settings screen, and nothing changes.
  await page.goto('/configuracoes');
  await expect(page.getByRole('heading', { name: 'Senha', exact: true })).toBeVisible();
  const passwordForm = page.locator('form').filter({
    has: page.getByRole('button', { name: 'Alterar senha' }),
  });
  await passwordForm.getByLabel('Senha atual').fill('senha atual errada de proposito');
  await page.getByLabel('Nova senha').fill(nextPassword);
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page.getByRole('alert')).toContainText('A senha atual está incorreta.');

  // FR-027: the strength indicator answers while the person types.
  await passwordForm.getByLabel('Senha atual').fill(password);
  await expect(page.getByText('Força da senha: Forte')).toBeVisible();

  await page.getByRole('button', { name: 'Alterar senha' }).click();
  await expect(page.getByText('Senha alterada. As outras sessões foram encerradas.')).toBeVisible();

  // FR-028: the security notice arrived without a secret or a link that signs anyone in.
  const notice = await mailText(request, email, /senha da sua conta x-nurse foi alterada/u);
  expect(notice).not.toContain('http');
  expect(notice).not.toContain(nextPassword);

  // AC-030.1: the other device's renewal cookie is dead — reload sends it to sign in.
  await phonePage.reload();
  await expect(phonePage).toHaveURL(/\/entrar$/u);
  await phone.close();

  // FR-030: the session that made the change stays signed in.
  await page.reload();
  await expect(page).toHaveURL(/\/configuracoes$/u);

  // The old password is dead; the new one signs in.
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
  await page.getByLabel('Senha', { exact: true }).fill(nextPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});
