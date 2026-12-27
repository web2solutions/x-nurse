import { expect, test, type Response } from '@playwright/test';
import pg from 'pg';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';

const { backoffice } = origins;
const isSessionCheck = (response: Response) => new URL(response.url()).pathname === '/v1/admin/me';

function remainingSeconds(text: string): number {
  const match = /(\d+):(\d+)\s*$/u.exec(text);
  expect(match).not.toBeNull();
  return Number(match![1]) * 60 + Number(match![2]);
}

test('XNU-143, 003/AC-002.3: idle does not renew itself, real activity renews, and the server ends an expired session', async ({ page }) => {
  test.setTimeout(120_000);
  const email = createOperator('catalog editor');
  let sessionChecks = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/v1/admin/me') sessionChecks += 1;
  });

  const initialCheck = page.waitForResponse((response) => (
    isSessionCheck(response) && response.status() === 200
  ));
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  // 002/AC-005.1: replay the real, live operator credential against a customer operation.
  const authorization = await (await initialCheck).request().headerValue('authorization');
  if (!authorization) throw new Error('expected a signed-in operator');
  const denied = await page.request.get(`${origins.api}/v1/app/auth/sessions`, {
    headers: { authorization },
  });
  expect(denied.status()).toBe(401);
  await expect(page.getByTestId('operator-email')).toHaveText(email);
  expect(sessionChecks).toBeGreaterThan(0);

  const beforeIdle = sessionChecks;
  // Observe two real countdown ticks: this is the measured idle window, not a readiness wait.
  await page.waitForTimeout(2200);
  // One already-starting StrictMode mount check is allowed; sustained renewal is not.
  expect(sessionChecks - beforeIdle, 'An idle backoffice must not continuously call adminMe.').toBeLessThanOrEqual(1);

  // 003/T-102 AC-002.3. StrictMode can start a second load. Each product read
  // starts one chain ending in import-runs and then provenance-issues.
  let loads = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/v1/admin/catalog/products') loads += 1;
  });
  const waitForLoads = async (previous: number) => {
    await expect.poll(() => loads > previous).toBe(true);
    // A late catalog answer must not refresh the idle clock after the test expires it.
    let seen = -1;
    await expect.poll(async () => {
      const current = loads;
      const stable = current === seen;
      seen = current;
      return stable;
    }, { intervals: [400] }).toBe(true);
  };
  const beforeNavigation = sessionChecks;
  const checkedNavigation = page.waitForResponse((response) => (
    isSessionCheck(response) && response.status() === 200
  ));
  const loadedCatalog = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/v1/admin/catalog/products' && response.status() === 200
  ));
  const loadedCategories = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/v1/admin/catalog/categories' && response.status() === 200
  ));
  await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
  await Promise.all([checkedNavigation, loadedCatalog, loadedCategories]);
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  expect(sessionChecks).toBeGreaterThan(beforeNavigation);

  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const updateLastUse = async (minutes: number) => owner.query(
      `UPDATE operator_sessions SET last_used_at = now() - ($2 * interval '1 minute')
       WHERE operator_id = (SELECT id FROM operators WHERE email = $1) AND ended_at IS NULL
       RETURNING last_used_at`,
      [email, minutes],
    );
    // Observe real countdown ticks after the route's requests; then alter only this test session.
    await page.waitForTimeout(2200);
    await waitForLoads(0);
    const initialLoads = loads;
    const nearlyExpired = await updateLastUse(29);
    expect(nearlyExpired.rows).toHaveLength(1);
    // A real accepted catalog request, without changing the route, must still renew activity.
    const beforeActivity = remainingSeconds(await page.getByTestId('session-countdown').innerText());
    const filteredCatalog = page.waitForResponse((response) => (
      new URL(response.url()).pathname === '/v1/admin/catalog/products' && response.status() === 200
    ));
    await page.getByRole('navigation', { name: 'Principal' }).locator('a[href="/farmacologia"]').click();
    await page.getByRole('link', { name: 'Peptídeos', exact: true }).click();
    await filteredCatalog;
    await expect.poll(async () => remainingSeconds(await page.getByTestId('session-countdown').innerText()))
      .toBeGreaterThan(beforeActivity);
    const renewed = await owner.query(
      `SELECT last_used_at FROM operator_sessions
       WHERE operator_id = (SELECT id FROM operators WHERE email = $1) AND ended_at IS NULL`,
      [email],
    );
    expect(renewed.rows).toHaveLength(1);
    expect(new Date(renewed.rows[0]!.last_used_at).getTime())
      .toBeGreaterThan(new Date(nearlyExpired.rows[0]!.last_used_at).getTime());

    await waitForLoads(initialLoads);
    const expired = await updateLastUse(31);
    expect(expired.rows).toHaveLength(1);
    const refused = page.waitForResponse((response) => (
      isSessionCheck(response) && response.status() === 401
    ));
    await page.getByRole('navigation', { name: 'Principal' }).locator('a[href="/painel"]').click();
    await refused;
    await expect(page).toHaveURL(/\/entrar$/u);
    await expect(page.getByLabel('E-mail')).toBeVisible();
    await expect(page.getByTestId('operator-email')).toHaveCount(0);
    const ended = await owner.query(
      `SELECT ended_at FROM operator_sessions
       WHERE operator_id = (SELECT id FROM operators WHERE email = $1)`,
      [email],
    );
    expect(ended.rows).toHaveLength(1);
    expect(ended.rows[0]!.ended_at).not.toBeNull();
  } finally {
    await owner.end();
  }
});
