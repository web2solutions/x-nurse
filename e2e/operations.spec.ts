import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';
import { db, totp } from './training-support';

// 003/FR-019, FR-020, FR-021 (T-116, T-117, AC-019.1, AC-021.1): the super admin sees a failed
// scheduled run on the dashboard and on Rotinas, re-runs the job, and the new run appears with
// its result; then records a manual exchange rate with a reason, which becomes the rate in use.
// Support has neither area, and the API refuses its call.

const { backoffice, api } = origins;

async function signIn(page: Page, email: string, secondFactor = false) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  // A super admin enrolls the second factor at first sign-in (003/FR-002).
  if (secondFactor) {
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('Código').fill(totp(secret));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
}

// 002/FR-022, AC-022.1 (T-028, T-128). Draft cleanup is one atomic DELETE.
// The site refresh processes separate queue entries and can fail after its first success.
async function retryPartialRefresh(page: Page) {
  const owner = await db();
  const first = randomUUID();
  const second = randomUUID();
  const job = page.getByTestId('job-site-refresh');
  const run = async (message: RegExp) => {
    await job.getByRole('button', { name: 'Executar agora' }).click();
    const dialog = page.getByRole('dialog', { name: 'Executar a rotina agora?' });
    const response = page.waitForResponse((res) => res.request().method() === 'POST'
      && res.url().includes('site-refresh'));
    await dialog.getByRole('button', { name: 'Executar' }).click();
    expect((await response).ok()).toBe(true);
    await expect(page.getByTestId('jobs-message')).toContainText(message);
  };
  const entries = async () => (await owner.query<{
    id: string; status: string; attempts: number; version: string; completed: boolean;
  }>(
    `SELECT id, status, attempts, xmin::text AS version, succeeded_at IS NOT NULL AS completed
       FROM site_refresh_queue WHERE id IN ($1, $2) ORDER BY id = $1 DESC`,
    [first, second],
  )).rows;
  try {
    await owner.query(
      `INSERT INTO site_refresh_queue (id, scope, status, updated_at)
       VALUES ($1, $2, 'pending', now() - interval '2 minutes'),
              ($3, $4, 'pending', now() - interval '1 minute')`,
      [first, `catalog:${first}`, second, `catalog:${second}`],
    );
    // Fail just the second completion. The job must still persist its failed attempt.
    const { rows: [ddl] } = await owner.query<{ reject: string; restore: string }>(
      `SELECT format('ALTER TABLE site_refresh_queue ADD CONSTRAINT %I
                      CHECK (id <> %L OR status = ''pending'') NOT VALID',
                     $1::text, $2::text) AS reject,
              format('ALTER TABLE site_refresh_queue DROP CONSTRAINT %I', $1::text) AS restore`,
      [`block_${second}`, second],
    );
    if (!ddl) throw new Error('Missing refresh failure constraint');
    await owner.query(ddl.reject);
    try {
      await run(/Nova execução: parcial/u);
    } finally {
      await owner.query(ddl.restore);
    }
    const partial = await entries();
    expect(partial).toMatchObject([
      {
        id: first, status: 'succeeded', attempts: 0, completed: true,
      },
      {
        id: second, status: 'pending', attempts: 1, completed: false,
      },
    ]);

    // Other workers can enqueue unrelated scopes. Check effects on the two owned rows.
    await run(/Nova execução: concluída/u);
    const recovered = await entries();
    // PostgreSQL changes xmin even if an UPDATE rewrites identical column values.
    expect(recovered[0]).toEqual(partial[0]);
    expect(recovered[1]).toMatchObject({
      id: second, status: 'succeeded', attempts: 1, completed: true,
    });
    await run(/Nova execução: concluída/u);
    expect(await entries()).toEqual(recovered);
  } finally {
    await owner.end();
  }
}

test('XNU-67 super admin re-runs a failed job and records a manual rate (AC-019.1)', async ({ page }) => {
  test.setTimeout(180_000);
  const failedRun = randomUUID();
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `INSERT INTO scheduled_runs (id, job, started_at, finished_at, affected, status, failures, error)
       VALUES ($1, 'training-drafts', now() - interval '3 hours', now() - interval '3 hours', 0,
               'failed', 1, 'E2E: conexão perdida')`,
      [failedRun],
    );
    // The rate table is shared across the suite and a previous spec may have left automatic
    // rows dated ahead of now; the manual rate below must be the newest row to become current.
    await owner.query('DELETE FROM exchange_rates');
  } finally {
    await owner.end();
  }

  await signIn(page, createOperator('super admin'), true);
  await expect(page.getByTestId('dashboard-failed-runs-card')).toHaveText(/dias\)\D*[1-9]/u);
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Rotinas' }).click();
  const job = page.getByTestId('job-training-drafts');
  await expect(job.getByTestId(`run-${failedRun}`)).toContainText('Falhou');
  const runs = job.locator('[data-testid^="run-"]');
  const before = await runs.count();
  await job.getByRole('button', { name: 'Executar agora' }).click();
  await page.getByRole('dialog', { name: 'Executar a rotina agora?' }).getByRole('button', { name: 'Executar' }).click();
  await expect(page.getByTestId('jobs-message')).toContainText('Nova execução: concluída');
  await expect(runs).toHaveCount(before + 1);
  await expect(runs.first()).toContainText('Concluída');
  await expect(runs.first()).not.toContainText('Agendada');
  await retryPartialRefresh(page);

  await nav.getByRole('link', { name: 'Câmbio' }).click();
  await page.getByLabel('Cotação (1 USD em BRL)').fill('5,4321');
  const submit = page.getByRole('button', { name: 'Registrar cotação' });
  await expect(submit).toBeDisabled();
  await page.getByLabel('Motivo').fill('E2E: fonte automática indisponível');
  await submit.click();
  await page.getByRole('dialog', { name: 'Registrar cotação manual?' }).getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByTestId('rates-message')).toContainText('Cotação manual registrada');
  await expect(page.getByTestId('rate-current')).toContainText('5,4321');
  await expect(page.getByTestId('rate-current')).toContainText('Manual');
  // Stored, not kept in the screen: leave and come back (the session lives in memory only).
  await nav.getByRole('link', { name: 'Rotinas' }).click();
  await nav.getByRole('link', { name: 'Câmbio' }).click();
  await expect(page.getByTestId('rate-current')).toContainText('E2E: fonte automática indisponível');
});

test('XNU-67 support and affiliate finance have no scheduled work or exchange rate (FR-003)', async ({ page, request }) => {
  await signIn(page, createOperator('support'), true);
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link', { name: 'Auditoria' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Rotinas' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Câmbio' })).toHaveCount(0);
  // The API refuses a role without the action; affiliate finance signs in with a password only.
  const finance = createOperator('affiliate finance');
  const session = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: finance, password: operatorPassword },
  });
  const { token } = await session.json() as { token: string };
  const headers = { authorization: `Bearer ${token}` };
  const refused = await request.post(`${api}/v1/admin/exchange-rates`, {
    headers, data: { rate: 5, reason: 'Tentativa sem permissão' },
  });
  expect(refused.status()).toBe(403);
  expect((await request.post(`${api}/v1/admin/jobs/training-drafts/rerun`, { headers, data: {} }))
    .status()).toBe(403);
});
