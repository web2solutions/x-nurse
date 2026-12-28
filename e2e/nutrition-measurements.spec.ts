import { expect, test } from '@playwright/test';
import {
  api, bearer, db, logWeight, member, openNutrition, resetAttempts, setProfile, signInMemberUi,
} from './nutrition-support';

// 008/T-112: body-fat formulas, the day-merge of measurements, and the skinfold bounds.
// Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const thirtyYearsAgo = () => {
  // Three days of slack: the browser clock and the group time zone can disagree
  // by one day around midnight, and the birthday must read as passed either way.
  const date = new Date(Date.now() - 3 * 86_400_000);
  date.setFullYear(date.getFullYear() - 30);
  return date.toISOString().slice(0, 10);
};

/** Saves measurement values through the member route; answers the status code. */
async function saveMeasurement(
  request: import('@playwright/test').APIRequestContext,
  token: string,
  values: Record<string, number>,
  manualBodyFatPercent?: number,
): Promise<number> {
  const res = await request.put(`${api}/v1/app/nutrition/measurements`, {
    headers: bearer(token),
    data: manualBodyFatPercent === undefined
      ? { values }
      : { values, manualBodyFatPercent },
  });
  return res.status();
}

test('AC-008.1 the male of BMI 25 and age 30 shows Deurenberg 20.7 and no Jackson-Pollock', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'deuren');
  await setProfile(request, a.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  // BMI 25 at 180 cm: 25 * 1.8^2 = 81 kg.
  await logWeight(request, a.token, 81);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByTestId('open-measures').click();
  await expect(page.getByTestId('body-fat-deurenberg')).toContainText('20,7%');
  await expect(page.getByTestId('body-fat-jackson-pollock-3')).toHaveCount(0);
  await expect(page.getByTestId('body-fat-jackson-pollock-7')).toHaveCount(0);
});

test('AC-008.2 a female Navy input without a hip hides Navy and keeps the manual value', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'navy');
  await setProfile(request, a.token, {
    biologicalSex: 'female', birthDay: thirtyYearsAgo(), heightCm: 165,
  });
  await logWeight(request, a.token, 60);
  expect(await saveMeasurement(request, a.token, { waistCm: 80, neckCm: 30 }, 18)).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByTestId('open-measures').click();
  await expect(page.getByTestId('body-fat-us-navy')).toHaveCount(0);
  await expect(page.getByTestId('body-fat-manual')).toContainText('18,0%');
});

test('AC-008.3 sex other with a manual value of 18 shows only the manual result', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'manual');
  await setProfile(request, a.token, {
    biologicalSex: 'other', birthDay: thirtyYearsAgo(), heightCm: 175,
  });
  expect(await saveMeasurement(request, a.token, {}, 18)).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByTestId('open-measures').click();
  const results = page.getByTestId('body-fat-results');
  await expect(results).toContainText('Manual: 18,0%');
  await expect(page.getByTestId('body-fat-deurenberg')).toHaveCount(0);
  await expect(page.getByTestId('body-fat-us-navy')).toHaveCount(0);
  await expect(results.locator('p[data-testid]')).toHaveCount(1);
});

test('AC-008.4 two formulas label their results and their lean mass with the formula', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'twof');
  await setProfile(request, a.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  await logWeight(request, a.token, 80);
  expect(await saveMeasurement(request, a.token, { waistCm: 85, neckCm: 38 })).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByTestId('open-measures').click();
  const navy = page.getByTestId('body-fat-us-navy');
  const deurenberg = page.getByTestId('body-fat-deurenberg');
  await expect(navy).toBeVisible();
  await expect(deurenberg).toBeVisible();
  await expect(navy).toContainText('Marinha dos EUA');
  await expect(navy).toContainText('massa magra');
  await expect(deurenberg).toContainText('Deurenberg');
  await expect(deurenberg).toContainText('massa magra');
  await expect(page.getByTestId('body-fat-results')).toContainText(
    'Cada fórmula dá o seu número. Acompanhe sempre a mesma.',
  );
  await expect(page.getByTestId('body-fat-results')).not.toContainText(/verdadeir|principal|correto|diagnóst/iu);
  await expect(navy).not.toContainText(/verdadeir|principal|correto/iu);
  await expect(deurenberg).not.toContainText(/verdadeir|principal|correto/iu);
});

test('AC-009.1 waist, chest, and thigh saved the same day land on one row', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'merge');
  await setProfile(request, a.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByTestId('open-measures').click();
  await page.getByTestId('measurement-waistCm').fill('90');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByText('Medidas salvas')).toBeVisible();
  await page.locator('label').filter({ has: page.getByTestId('method-jp3') }).click();
  await page.getByTestId('measurement-chestMm').fill('10');
  await page.getByTestId('measurement-thighMm').fill('20');
  // The notice of the first save is still on the screen, so the second one is waited by its answer.
  const saved = page.waitForResponse((response) => (
    response.url().includes('/nutrition/measurements') && response.request().method() === 'PUT'
  ));
  await page.getByTestId('measurement-save').click();
  expect((await saved).ok()).toBe(true);

  const view = await request.get(`${api}/v1/app/nutrition/measurements`, { headers: bearer(a.token) });
  const body = await view.json() as { values: Record<string, number | null> };
  expect(body.values.waistCm).toBe(90);
  expect(body.values.chestMm).toBe(10);
  expect(body.values.thighMm).toBe(20);

  const client = await db();
  try {
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM measurements
       WHERE account_id = (SELECT id FROM accounts WHERE email = $1)`,
      [a.email],
    );
    expect(rows[0]!.n).toBe(1);
  } finally {
    await client.end();
  }
});

test('AC-009.2 a skinfold of 0 or 101 mm is refused', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'skinfold');
  await setProfile(request, a.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  expect(await saveMeasurement(request, a.token, { chestMm: 0 })).toBe(400);
  expect(await saveMeasurement(request, a.token, { chestMm: 101 })).toBe(400);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await page.getByTestId('open-measures').click();
  await page.locator('label').filter({ has: page.getByTestId('method-jp3') }).click();
  await page.getByTestId('measurement-chestMm').fill('0');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByText('Medidas salvas')).toHaveCount(0);
  await page.getByTestId('measurement-chestMm').fill('101');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByText('Medidas salvas')).toHaveCount(0);

  const view = await request.get(`${api}/v1/app/nutrition/measurements`, { headers: bearer(a.token) });
  const body = await view.json() as { values: Record<string, number | null> };
  expect(body.values.chestMm ?? null).toBeNull();

  const client = await db();
  try {
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM measurements
       WHERE account_id = (SELECT id FROM accounts WHERE email = $1)`,
      [a.email],
    );
    expect(rows[0]!.n).toBe(0);
  } finally {
    await client.end();
  }
});
