import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { origins } from './origins';
import {
  createOperator, operatorPassword, signUpCustomer,
} from './support';
import { db, totp } from './training-support';

// 003/FR-024 (T-118), across both apps: a super admin publishes a new terms version in the
// backoffice; a customer who accepted the earlier version at sign-up is held at the acceptance
// screen on the next load and gets the app back after accepting. A catalog editor's publish is
// refused by the API.
//
// Publishing changes what every account must accept, so playwright.config.ts runs this file in
// its own project after the rest of the suite.

const { backoffice, web, api } = origins;

test('XNU-67 a new terms version blocks the customer app until accepted', async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  // 024/AC-012.1: the legal job starts on a freshly migrated database. Exercise a
  // genuine transition from accepted terms even on the first run and on a retry.
  const client = await db();
  let previous: number;
  let email: string;
  try {
    const prior = await client.query<{ version: number }>(
      `INSERT INTO legal_documents (kind, version, body_pt, body_en, published_at)
       SELECT 'terms', coalesce(max(version), 0) + 1,
              'Termos anteriores ao cadastro.', 'Terms before registration.', now()
         FROM legal_documents WHERE kind = 'terms'
       RETURNING version`,
    );
    const row = prior.rows[0];
    if (!row) throw new Error('Missing initial terms version.');
    previous = row.version;
    email = await signUpCustomer(page, request);
    const accepted = await client.query(
      `SELECT 1 FROM legal_acceptances a JOIN accounts u ON u.id = a.account_id
        WHERE a.kind = 'terms' AND a.version = $1 AND u.email = $2`,
      [previous, email],
    );
    expect(accepted.rowCount).toBe(1);
  } finally {
    await client.end();
  }
  await expect(page.getByTestId('legal-gate')).toHaveCount(0);

  const office = await browser.newPage();
  const admin = createOperator('super admin');
  await office.goto(`${backoffice}/entrar`);
  await office.getByLabel('E-mail').fill(admin);
  await office.getByLabel('Senha').fill(operatorPassword);
  await office.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await office.getByTestId('totp-secret').textContent())!.trim();
  await office.getByLabel('Código').fill(totp(secret));
  await office.getByRole('button', { name: 'Verificar' }).click();
  await expect(office).toHaveURL(/\/painel$/u);
  await office.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Termos' }).click();

  const marker = randomUUID().slice(0, 8);
  await office.getByLabel('Texto em português').fill(`Termos de uso revisados ${marker}. Texto completo.`);
  await office.getByLabel('Texto em inglês').fill(`Revised terms of use ${marker}. Full text.`);
  await office.getByLabel('Resumo da mudança').fill(`Nova seção ${marker}`);
  await office.getByRole('button', { name: 'Publicar nova versão' }).click();
  const dialog = office.getByRole('dialog', { name: 'Publicar termos de uso?' });
  await dialog.getByRole('button', { name: 'Publicar' }).click();
  await expect(office.getByTestId('legal-notice')).toContainText('publicados como versão');
  const history = office.getByTestId('legal-history-list').getByRole('listitem').first();
  await expect(history).toContainText('Atual');
  await expect(history).toContainText('0 aceites');

  // The customer's next load stops at the acceptance screen.
  await page.goto(`${web}/hoje`);
  const gate = page.getByTestId('legal-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toContainText(`Nova seção ${marker}`);
  await expect(page.getByTestId('legal-text-terms')).toContainText(`Termos de uso revisados ${marker}`);
  await expect(page.getByRole('button', { name: 'Aceitar e continuar' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Li e aceito as versões acima.' }).check();
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(gate).toHaveCount(0);
  await expect(page).toHaveURL(/\/hoje$/u);

  // The acceptance is stored: a reload goes straight to the app, and the count shows it.
  await page.reload();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('legal-gate')).toHaveCount(0);
  const nav = office.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Painel' }).click();
  await nav.getByRole('link', { name: 'Termos' }).click();
  await expect(office.getByTestId('legal-history-list').getByRole('listitem').first())
    .toContainText('1 aceite');

  const check = await db();
  try {
    const accepted = await check.query<{ version: number }>(
      `SELECT a.version FROM legal_acceptances a JOIN accounts u ON u.id = a.account_id
        WHERE a.kind = 'terms' AND u.email = $1 ORDER BY a.version`,
      [email],
    );
    expect(accepted.rows.map((row) => row.version)).toEqual([previous, previous + 1]);
  } finally {
    await check.end();
  }

  // A catalog editor gets no Termos area from the API either: the publish is refused.
  const editor = createOperator('catalog editor');
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: editor, password: operatorPassword },
  });
  const { token } = await signIn.json() as { token: string };
  const refused = await request.post(`${api}/v1/admin/legal/terms`, {
    headers: { authorization: `Bearer ${token}` },
    data: { bodyPt: 'x'.repeat(30), bodyEn: 'y'.repeat(30) },
  });
  expect(refused.status()).toBe(403);
  await office.close();
});
