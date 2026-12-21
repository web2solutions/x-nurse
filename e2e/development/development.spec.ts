import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { signUpCustomer } from '../support';
import { origins } from '../origins';

test('010/AC-002.1, AC-005.1, AC-007.1 Bun development renders and persists a real customer profile', async ({ page, request }) => {
  test.setTimeout(120_000);
  expect(process.versions.bun).toBeTruthy();
  const publicPage = await page.goto(origins.site);
  expect(publicPage?.ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // This helper drives registration, reads the real Mailpit confirmation, and signs in.
  await page.goto(origins.web);
  const email = await signUpCustomer(page, request);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  await page.getByLabel('Nome de exibição').fill('Desenvolvimento Bun');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');
  await page.reload();
  await expect(page.getByLabel('Nome de exibição')).toHaveValue('Desenvolvimento Bun');

  // Change the stylesheet Vite actually serves, proving the development edit loop rather
  // than a browser-side style injection. This dedicated suite uses an isolated checkout.
  const stylesheet = fileURLToPath(new URL('../../apps/web/src/styles.css', import.meta.url));
  const original = readFileSync(stylesheet);
  const marker = `xnu-${randomUUID()}`;
  const property = '--xnu-development-hmr';
  const previous = await page.evaluate((name) => (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  ), property);
  await page.getByLabel('Nome de exibição').fill('Edição sem recarregar');
  await page.evaluate((value) => {
    document.documentElement.dataset.xnuHmrSession = value;
  }, marker);
  try {
    writeFileSync(stylesheet, Buffer.concat([original, Buffer.from(`\n:root { ${property}: ${marker}; }\n`)]));
    await expect.poll(() => page.evaluate((name) => (
      getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    ), property)).toBe(marker);
    expect(await page.evaluate(() => document.documentElement.dataset.xnuHmrSession)).toBe(marker);
    await expect(page.getByLabel('Nome de exibição')).toHaveValue('Edição sem recarregar');
  } finally {
    // Restore the original bytes on success and failure; no source edit survives the test.
    writeFileSync(stylesheet, original);
  }
  expect(readFileSync(stylesheet)).toEqual(original);
  await expect.poll(() => page.evaluate((name) => (
    getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  ), property)).toBe(previous);

  // Verify the screen's successful write in the actual isolated PostgreSQL database.
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const { rows } = await owner.query<{ name: string }>(
      `SELECT m.name FROM members m JOIN accounts a ON a.id = m.account_id
       WHERE a.email = $1`,
      [email],
    );
    expect(rows).toEqual([{ name: 'Desenvolvimento Bun' }]);
  } finally {
    await owner.end();
  }
  await page.goto(`${origins.web}/configuracoes`);
  await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
});
