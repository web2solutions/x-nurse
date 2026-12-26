import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins } from './origins';
import {
  createOperator, operatorPassword, signUpCustomer,
} from './support';
import { totp } from './training-support';
import choose from './choice';

// 003/FR-015 (T-113, AC-015.1): a customer sends feedback from the app, support finds it as
// new in the backoffice, adds a note, and marks it resolved; state and note stay saved after a
// reload. A role outside the matrix sees no Feedback area and the API refuses it.

const { backoffice, web } = origins;

// Support enrolls the second factor at first sign-in; the catalog editor role does not.
async function officeSignIn(page: Page, email: string, enroll = true): Promise<void> {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  if (!enroll) {
    await expect(page).toHaveURL(/\/painel$/u);
    return;
  }
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test('XNU-67 a customer sends feedback and support resolves it with a note', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  const message = `O lembrete das 8h não tocou ${randomUUID().slice(0, 8)}`;

  await page.goto(`${web}/feedback`);
  await page.getByRole('button', { name: '4 de 5 estrelas' }).click();
  await choose(page.getByLabel('Assunto'), 'bug');
  await page.getByLabel('Mensagem').fill(message);
  await expect(page.getByText(`Pelo e-mail da conta: ${email}`)).toBeVisible();
  await page.getByRole('button', { name: 'Enviar feedback' }).click();
  await expect(page.getByTestId('feedback-sent')).toContainText('Sua mensagem chegou à equipe');

  const office = await (await browser.newContext()).newPage();
  await officeSignIn(office, createOperator('support'));
  await office.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Feedback' }).click();
  const row = office.getByTestId(/^feedback-row-/u).filter({ hasText: message });
  await expect(row).toContainText('Nova');
  await row.click();
  const detail = office.getByTestId('feedback-detail');
  await expect(detail).toContainText(message);
  await expect(detail).toContainText(email);
  await expect(detail).toContainText('★★★★☆');

  await detail.getByLabel('Nova nota').fill('Reproduzido no Android 14, correção na 1.4.');
  await detail.getByRole('button', { name: 'Adicionar nota' }).click();
  await confirmOfficeWrite(office);
  await expect(detail.getByTestId('feedback-notes')).toContainText('Reproduzido no Android 14, correção na 1.4.');
  await detail.getByRole('button', { name: 'Resolver' }).click();
  await confirmOfficeWrite(office);
  await expect(detail.getByTestId('feedback-state')).toHaveText('Resolvida');

  // A fresh read from the API under the Resolvida filter still has state and note.
  await office.keyboard.press('Escape');
  await office.getByLabel('Situação').selectOption('resolved');
  await expect(row).toContainText('Resolvida');
  await row.click();
  await expect(detail.getByTestId('feedback-state')).toHaveText('Resolvida');
  await expect(detail.getByTestId('feedback-notes')).toContainText('Reproduzido no Android 14');
});

test('XNU-67 a role outside the matrix has no feedback area and the API refuses it', async ({ page, request }) => {
  test.setTimeout(120_000);
  const editor = createOperator('catalog editor');
  await officeSignIn(page, editor, false);
  await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Feedback' }))
    .toHaveCount(0);

  const signedIn = await request.post(`${origins.api}/v1/admin/auth/sign-in`, {
    data: { email: editor, password: operatorPassword },
  });
  const { token } = await signedIn.json() as { token: string };
  const denied = await request.get(`${origins.api}/v1/admin/feedback`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(denied.status()).toBe(403);
});
