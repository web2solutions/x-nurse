import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { origins } from './origins';

// S2 (XNU-80): the catalog screen is role-gated. A denied role sees the refusal on the real
// screen and the API writes the audit row. The publish-and-show proof moved to
// site-publish.spec.ts (005/T-036). Real screens, real API, real Postgres.

const { backoffice } = origins;
const password = 'operator long password';

function createOperator(roles: string): string {
  const email = `e2e-catalog-${randomUUID()}@example.test`;
  execFileSync('pnpm', ['--filter', '@x-nurse/adapters', 'operator:create'], {
    env: {
      ...process.env, OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password, OPERATOR_ROLES: roles,
    },
    stdio: 'pipe',
  });
  return email;
}

/** Signs in a role without a second factor. The token lives in memory, so stay in the app. */
async function signIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
}

test('AC-003.1 an affiliate finance operator is denied the catalog, and the API audits the attempt', async ({ page }) => {
  test.setTimeout(120_000);
  const email = createOperator('affiliate finance');
  await signIn(page, email);
  await expect(page.getByRole('alert')).toHaveText('Seu papel não permite esta ação no catálogo.');

  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const { rows } = await owner.query<{ action: string; result: string }>(
      `SELECT DISTINCT a.action, a.result FROM audit_events a
       JOIN operators o ON o.id::text = a.operator_id::text
       WHERE o.email = $1 AND a.action LIKE 'catalog:%'`,
      [email],
    );
    expect(rows).toEqual([{ action: 'catalog:read', result: 'rejected' }]);
  } finally {
    await owner.end();
  }
});
