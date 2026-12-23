import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { lastLink, signUpCustomer } from './support';
import { origins } from './origins';

// 002/FR-028, FR-029, FR-031: e-mail change and group export on the real settings screen.

const password = 'uma frase longa e segura';
const { api } = origins;

test('AC-029.1 an e-mail change without the current password is refused on the real screen', async ({ page, request }) => {
  const email = await signUpCustomer(page, request);
  await page.goto('/configuracoes');
  const next = `novo-${randomUUID()}@example.test`;
  await page.getByLabel('Novo e-mail').fill(next);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  const current = page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual');
  await expect(current).toHaveJSProperty('validity.valueMissing', true);
  await expect(page.getByRole('status')).toHaveCount(0);
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${next}` } });
  const { messages } = await search.json() as { messages: unknown[] };
  expect(messages).toHaveLength(0);
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('AC-029.1 the owner changes the e-mail after the current password and confirms the new address', async ({ page, request }) => {
  await signUpCustomer(page, request);
  const next = `novo-${randomUUID()}@example.test`;
  await page.goto('/configuracoes');
  await page.getByLabel('Novo e-mail').fill(next);
  await page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual').fill(password);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('e-mail novo');
  await page.goto(await lastLink(request, next, 'confirmar-email'));
  await expect(page.getByText('E-mail alterado')).toBeVisible();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(next);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('AC-031.1 the owner exports the group once after the current password', async ({ page, request }) => {
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Exames' }).first().click();
  await expect(page.getByLabel('Membro')).not.toHaveValue('');
  await page.getByLabel('Arquivo do exame (PDF, JPEG, PNG ou WebP, até 5 MB)').setInputFiles({
    name: 'exame.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Length 1 >>\nstream\nBT (Colesterol) Tj ET\nendstream\nendobj\n'),
  });
  await expect(page.getByRole('status'))
    .toHaveText('Proposta guardada por 5 dias. Confirme os valores para salvar o exame.');

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Exportar dados' }).click();
  const dialog = page.getByRole('dialog', { name: 'Exportar dados do grupo' });
  await dialog.getByLabel('Senha atual').fill(password);
  const issued = page.waitForResponse((response) => (
    response.url().includes('/v1/app/group/export') && response.request().method() === 'POST'
  ));
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Baixar' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('grupo.json');
  const path = await file.path();
  if (path === null) {
    throw new Error('export download missing');
  }
  const exported = JSON.parse(await readFile(path, 'utf8')) as {
    members: unknown[]; files: { bytesBase64: string }[];
  };
  expect(exported.members.length).toBeGreaterThan(0);
  expect(exported.files.length).toBeGreaterThan(0);
  await expect(page.getByRole('status')).toContainText('Exportação baixada');

  const link = await (await issued).json() as { token: string };
  const again = await request.get(`${api}/v1/app/group/export/${link.token}`);
  expect(again.status()).toBeGreaterThanOrEqual(400);
});
