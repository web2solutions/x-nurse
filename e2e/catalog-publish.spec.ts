import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';

// S2 (XNU-80) and decision 0020 (XNU-67): the catalog is role-gated. A denied role does not see
// the area in the menu, gets the denied panel on its URL, and the API refuses the read and writes
// the audit row. The publish-and-show proof moved to
// site-publish.spec.ts (005/T-036). Real screens, real API, real Postgres.

const { api, backoffice } = origins;
const password = 'operator long password';

function createOperator(roles: string): string {
  const email = `e2e-catalog-${randomUUID()}@example.test`;
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('packages/adapters/src/operator-cli.ts'), {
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
}

test('AC-003.1 an affiliate finance operator is denied the catalog, and the API audits the attempt', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = createOperator('affiliate finance');
  await signIn(page, email);
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await expect(menu.getByRole('link', { name: 'Peptídeos' })).toHaveCount(0);
  await page.evaluate(() => {
    window.history.pushState({}, '', '/catalogo');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByTestId('area-denied')).toBeVisible();

  // The API is the authority: the same operator's direct read is refused and audited.
  const signedIn = await request.post(`${api}/v1/admin/auth/sign-in`, { data: { email, password } });
  const { token } = await signedIn.json() as { token: string };
  const denied = await request.get(`${api}/v1/admin/catalog/products`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(denied.status()).toBe(403);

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
