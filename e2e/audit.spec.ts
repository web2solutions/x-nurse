import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  expect, test, type Locator, type Page,
} from '@playwright/test';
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

// XNU-306: the dashboard also has audit rows. Both it and the previous filter can
// still be visible while React renders the response to the operator's next action.
type Filters = { changes?: '1'; operator?: string; action?: string };

async function expectOnlyOperator(page: Page, trigger: Locator, filter: Filters, email: string) {
  const expected = new URLSearchParams({ ...filter, pageSize: '25' });
  expected.sort();
  const count = await test.step('Check the requested audit page and operator scope', async () => {
    const [response] = await Promise.all([
      page.waitForResponse((answer) => {
        const url = new URL(answer.url());
        url.searchParams.sort();
        return answer.request().method() === 'GET' && url.origin === backoffice
          && url.pathname === '/v1/admin/audit' && url.searchParams.toString() === expected.toString();
      }, { timeout: 15_000 }),
      trigger.click(),
    ]);
    expect(response.status()).toBe(200);
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object' || !('entries' in result)) {
      throw new Error('Expected audit entries in the response');
    }
    const { entries } = result;
    if (!Array.isArray(entries)) throw new Error('Expected an array of audit entries');
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry: unknown) => (
      entry !== null && typeof entry === 'object' && 'operatorEmail' in entry && entry.operatorEmail === email
    )), 'The audit response must contain only the requested operator').toBe(true);
    return entries.length;
  });
  await test.step('Verify the operator on every rendered audit row', async () => {
    const table = page.getByTestId('audit-table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader').nth(1)).toHaveText('Operador');
    const rows = table.locator('tbody tr');
    await expect(rows).toHaveCount(count);
    await expect.poll(async () => {
      const cells = await rows.locator('td:nth-child(2)').allTextContents();
      return cells.length === count && cells.every((cell) => cell === email);
    }, { message: 'Every visible audit row must belong to the requested operator' }).toBe(true);
  });
}

test('AC-018.1 the super admin filters the audit by one operator and only that operator appears', async ({ page }) => {
  test.setTimeout(120_000);
  const editor = createOperator('catalog editor');
  await signInWithPassword(page, editor);
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  // The read must land before the sign-out: the catalog screen fetches on mount, and a
  // session ended mid-flight answers 401 without auditing a catalog:read row — on a loaded
  // runner the sign-out otherwise wins the race and the trail below stays empty.
  await expect(page.getByRole('heading', { name: 'Peptídeos' })).toBeVisible();
  await expect(page.getByTestId('catalog-table')).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);

  await signInSuperAdmin(page, createOperator('super admin'));
  await page.getByRole('link', { name: 'Auditoria', exact: true }).click();
  await expect(page).toHaveURL(/\/auditoria$/u);

  // FR-018: filter by operator; AC-018.1: only that operator's actions appear.
  await page.getByLabel('Operador').fill(editor);
  const apply = page.getByRole('button', { name: 'Aplicar' });
  await expectOnlyOperator(page, apply, { operator: editor, changes: '1' }, editor);
  await expect(page.getByTestId('audit-page')).toHaveText('Página 1 de 1');

  // Reads are left out by default; the operator asks for them, then the action filter narrows
  // the same trail.
  await expect(page.getByRole('cell', { name: 'Leu o catálogo' })).toHaveCount(0);
  await page.getByLabel('Só alterações e recusas').uncheck();
  await page.getByLabel('Ação').fill('catalog');
  await expectOnlyOperator(page, apply, { operator: editor, action: 'catalog' }, editor);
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
  const editor = await test.step('Provision a catalog editor', () => createOperator('catalog editor'));
  await test.step('Sign in to the backoffice as the editor', async () => {
    await signInWithPassword(page, editor);
    await expect(page).toHaveURL(/\/painel$/u);
  });
  const audit = page.getByRole('link', { name: 'Auditoria', exact: true });
  await expectOnlyOperator(page, audit, { changes: '1' }, editor);
  await expect(page).toHaveURL(/\/auditoria$/u);
  // The operator filter exists only for the super admin.
  await expect(page.getByLabel('Operador')).toHaveCount(0);
});
