import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { db, member, signInMemberUi } from './nutrition-support';
import { origins } from './origins';

// 038/AC-015.1, AC-001.1, FR-002: a real failure, on the real screen, API, and Postgres.
// The panel finds the same code in `infra/server/test/panel-drill.ts`.

test('AC-015.1 the customer reads the code of a failure, and the log has the steps of that request', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { email } = await member(request, 'failure-code');
  await signInMemberUi(page, email);
  await page.goto('/nutricao?parte=dia');
  await expect(page.getByTestId('check-in-open')).toBeVisible();
  await expect(page.getByTestId('failure-notice')).toHaveCount(0);

  // A sealed value that no key opens: only this member fails.
  const client = await db();
  try {
    await client.query(
      `INSERT INTO day_check_ins (account_id, local_day, answers_sealed)
       SELECT id, current_date + shift, 'damaged' FROM accounts, generate_series(-1, 1) AS shift WHERE email = $1`,
      [email],
    );
  } finally {
    await client.end();
  }
  const failed = page.waitForResponse((answer) => answer.status() === 500);
  await page.reload();
  expect(await (await failed).json()).toEqual({ code: 'internal', fields: [] });
  const notice = page.getByTestId('failure-notice');
  await expect(notice).toContainText('Algo falhou no nosso servidor.');
  const code = (await notice.locator('code').innerText()).trim();
  expect(code).toMatch(/^[\da-f]{32}$/u);

  type Line = {
    kind: string; request: string; status: number; code?: string; message?: string;
    steps?: { what: string; code: string | null }[];
  };
  const lines = readFileSync(origins.traceFile, 'utf8').split('\n').filter((line) => line.includes(code))
    .map((line) => JSON.parse(line) as Line);
  expect(lines.find(({ kind }) => kind === 'error')).toMatchObject({
    request: code, code: 'vault.unknown_format', message: 'Health field value has an unknown format.', status: 500,
  });
  const trace = lines.find(({ kind }) => kind === 'trace')!;
  expect(trace.status).toBe(500);
  expect(trace.steps!.filter(({ what }) => what === 'query').length).toBeGreaterThan(0);
  expect(trace.steps!.find(({ what }) => what === 'case')!.code).toBe('vault.unknown_format');
  expect(JSON.stringify(lines)).not.toContain(email);

  await page.setViewportSize({ width: 375, height: 700 });
  const box = await notice.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  await page.waitForLoadState('networkidle');
  await notice.getByRole('button', { name: 'Fechar aviso' }).click();
  await expect(notice).toHaveCount(0);
});

test('005/FR-033 a visitor makes no error in the browser', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') { errors.push(message.text()); } });
  const probe = page.waitForResponse((answer) => new URL(answer.url()).pathname === '/v1/app/auth/session');
  await page.goto(`${origins.site}/pt`);
  const answer = await probe;
  expect([answer.status(), await answer.json()]).toEqual([200, { email: null }]);
  await expect(page.getByRole('link', { name: 'Criar conta grátis' }).first()).toBeVisible();
  expect(errors.filter((text) => text.includes('401'))).toEqual([]);
});
