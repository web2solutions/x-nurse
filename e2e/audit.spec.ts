import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';

// T-115 (XNU-83, 003/FR-018, AC-018.1): two operators act, the super admin filters the audit
// trail by one of them on the real screen, and only that operator's rows appear. A non-admin
// sees only its own rows. Real screen, real API, real Postgres.

const { backoffice } = origins;
const password = 'operator long password';

function createOperator(roles: string): string {
  const email = `e2e-audit-${randomUUID()}@example.test`;
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('packages/adapters/src/operator-cli.ts'), {
    env: {
      ...process.env, OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password, OPERATOR_ROLES: roles,
    },
    stdio: 'pipe',
  });
  return email;
}

/** RFC 6238 code for a base32 secret, as an authenticator app computes it. */
function totp(secret: string, at = new Date()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/gu)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! % 16;
  return String((digest.readUInt32BE(offset) % 0x80000000) % 1_000_000).padStart(6, '0');
}

async function signInWithPassword(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
}

/** Signs in a super admin, enrolling the second factor on the way (003/FR-002). */
async function signInSuperAdmin(page: Page, email: string) {
  await signInWithPassword(page, email);
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

/** Every row of the audit table shows this operator e-mail. */
async function expectOnlyOperator(page: Page, email: string) {
  const rows = page.getByRole('row').filter({ hasText: '@' });
  // The rows are the real filtered response; a busy runner can keep it slow, so the
  // data-dependent waits get a wider budget than the suite-wide 15s.
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const texts = await rows.allTextContents();
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.every((text) => text.includes(email))).toBe(true);
}

test('AC-018.1 the super admin filters the audit by one operator and only that operator appears', async ({ page }) => {
  test.setTimeout(120_000);
  const editor = createOperator('catalog editor');
  await signInWithPassword(page, editor);
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
  // The read must land before the sign-out: the catalog screen fetches on mount, and a
  // session ended mid-flight answers 401 without auditing a catalog:read row — on a loaded
  // runner the sign-out otherwise wins the race and the trail below stays empty.
  await expect(page.getByText(/^\d+ produtos neste filtro$/u)).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);

  await signInSuperAdmin(page, createOperator('super admin'));
  await page.getByRole('link', { name: 'Auditoria', exact: true }).click();
  await expect(page).toHaveURL(/\/auditoria$/u);

  // FR-018: filter by operator; AC-018.1: only that operator's actions appear.
  await page.getByLabel('Operador').fill(editor);
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await expectOnlyOperator(page, editor);
  await expect(page.getByTestId('audit-page')).toHaveText('Página 1 de 1');

  // Reads are left out by default; the operator asks for them, then the action filter narrows
  // the same trail.
  await expect(page.getByRole('cell', { name: 'Leu o catálogo' })).toHaveCount(0);
  await page.getByLabel('Só alterações e recusas').uncheck();
  await page.getByLabel('Ação').fill('catalog');
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await expectOnlyOperator(page, editor);
  await expect(page.getByRole('cell', { name: 'Leu o catálogo' }).first()).toBeVisible();

  // The detail dialog shows the real row, and the export downloads the CSV of the filter.
  await page.getByRole('button', { name: 'Detalhes' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByTestId('audit-correlation')).not.toBeEmpty();
  await page.getByRole('button', { name: 'Fechar' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  expect((await download).suggestedFilename()).toMatch(/^auditoria-\d{4}-\d{2}-\d{2}\.csv$/u);
});

test('a non-admin operator reads only its own actions on the audit screen (003 §6.1)', async ({ page }) => {
  test.setTimeout(120_000);
  const editor = createOperator('catalog editor');
  await signInWithPassword(page, editor);
  await expect(page).toHaveURL(/\/painel$/u);

  await page.getByRole('link', { name: 'Auditoria', exact: true }).click();
  await expect(page).toHaveURL(/\/auditoria$/u);
  // The operator filter exists only for the super admin.
  await expect(page.getByLabel('Operador')).toHaveCount(0);
  await expectOnlyOperator(page, editor);
});
