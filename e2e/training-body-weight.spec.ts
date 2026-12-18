import { expect, test } from '@playwright/test';
import {
  accountId, db, newEmail, resetAttempts, signInMemberUi, signUpMember,
} from './training-support';

// 007/T-113: body weight logged from training lands on the spec 001 weight record of the
// member's local day. Real screen, real API, real Postgres.

test('AC-007.1 AC-007.2 logging 82 kg then 81 kg keeps one row for the local day, reading 81 kg', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('weight');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/treinos/ajustes');
  // A new account starts the stepper at 70 kg; the weight moves by taps only (016/FR-009).
  await expect(page.getByTestId('weight-kg')).toHaveText('70 kg');

  const firstSaved = page.waitForResponse(
    (res) => res.url().includes('/v1/app/training/weight') && res.status() === 201,
  );
  await Array.from({ length: 12 }).reduce(async (previous) => {
    await previous;
    await page.getByTestId('weight-kg-plus1').click();
  }, Promise.resolve());
  await expect(page.getByTestId('weight-kg')).toHaveText('82 kg');
  await page.getByTestId('save-weight').click();
  await firstSaved;
  await expect(page.getByRole('status')).toContainText('Peso registrado');

  const client = await db();
  try {
    const id = await accountId(client, email);
    const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const first = await client.query<{ weight_kg: string }>(
      'SELECT weight_kg::text FROM weight_records WHERE account_id = $1 AND local_day = $2',
      [id, localDay],
    );
    expect(first.rows).toEqual([{ weight_kg: '82.00' }]);

    const secondSaved = page.waitForResponse(
      (res) => res.url().includes('/v1/app/training/weight') && res.status() === 201,
    );
    await expect(page.getByTestId('weight-kg')).toHaveText('82 kg');
    await page.getByTestId('weight-kg-minus1').click();
    await expect(page.getByTestId('weight-kg')).toHaveText('81 kg');
    await page.getByTestId('save-weight').click();
    await secondSaved;
    await expect(page.getByRole('status')).toContainText('Peso registrado');

    const second = await client.query<{ weight_kg: string }>(
      'SELECT weight_kg::text FROM weight_records WHERE account_id = $1 AND local_day = $2',
      [id, localDay],
    );
    expect(second.rows).toEqual([{ weight_kg: '81.00' }]);

    await resetAttempts(client);
  } finally {
    await client.end();
  }
});
