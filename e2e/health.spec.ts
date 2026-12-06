import { expect, test } from '@playwright/test';

// S0: the customer web app reads /v1/health through the API from the migrated Postgres.
test('the sign-in screen shows that the API reaches the database', async ({ page, request }) => {
  const health = await request.get('/v1/health');
  expect(health.status()).toBe(200);
  const body = await health.json() as { database: string; migration: string | null };
  expect(body.database).toBe('ok');
  expect(body.migration).toMatch(/^\d{14}-.+\.cjs$/u);

  await page.goto('/entrar');
  await expect(page.getByTestId('system-status'))
    .toHaveText('Servidor e banco de dados conectados');
});
