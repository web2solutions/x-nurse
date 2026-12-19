import { expect, test } from '@playwright/test';
import {
  api, db, memberToken, newEmail, resetAttempts, signInMemberUi, signUpMember,
} from './training-support';
import choose from './choice';

// 001/AC-050.2, AC-050.3 (XNU-183): an estimate with a missing input omits the row and
// names the omission, and a completed estimate never creates an order.
// Real browser, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('a missing duration omits the row and names the omission (AC-050.2)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('estimate-omit');
  await signUpMember(request, email);
  await signInMemberUi(page, email);

  await page.goto('/estimativa');
  await page.getByLabel('Dose').fill('500 mcg');
  await choose(page.getByLabel('Frequência'), 'diária');
  await page.getByLabel('Frasco').fill('10 mg');
  await page.getByLabel('Preço (USD)', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Estimar' }).click();
  await expect(page.getByRole('status')).toContainText('Falta a duração. A estimativa não inventa um prazo.');
  await expect(page.getByTestId('estimate-low')).toHaveCount(0);
  await expect(page.getByTestId('estimate-high')).toHaveCount(0);
});

test('a completed estimate creates no order (AC-050.3)', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('estimate-order');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  await signInMemberUi(page, email);

  await page.goto('/estimativa');
  await page.getByLabel('Dose').fill('500 mcg');
  await choose(page.getByLabel('Frequência'), 'diária');
  await page.getByLabel('Duração').fill('28 dias');
  await page.getByLabel('Frasco').fill('10 mg');
  await page.getByLabel('Preço (USD)', { exact: true }).fill('50');
  await page.getByRole('button', { name: 'Estimar' }).click();
  await expect(page.getByTestId('estimate-low').filter({ hasText: '14 mg' })).toContainText('14 mg');

  await page.goto('/pedidos');
  await expect(page.getByTestId('orders-empty')).toBeVisible();
  await expect(page.getByTestId('order-row')).toHaveCount(0);

  const listed = await request.get(`${api}/v1/app/orders`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(listed.status()).toBe(200);
  const body = await listed.json() as { orders: unknown[] };
  expect(body.orders).toEqual([]);
});
