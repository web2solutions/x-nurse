import { expect, test } from '@playwright/test';
import {
  api, bearer, db, logWeight, member, openNutrition, patchSettings, resetAttempts,
  setProfile, signInMemberUi,
} from './nutrition-support';
import choose from './choice';

// 008/T-111: the daily target, the factor, the goal presets, and the notice labels.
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

/** The male of AC-005.1: 30 years, 180 cm, 80 kg. */
async function ac0051Male(request: import('@playwright/test').APIRequestContext, tag: string) {
  const a = await member(request, tag);
  await setProfile(request, a.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  await logWeight(request, a.token, 80);
  return a;
}

test('AC-005.1 the male of 30 years, 180 cm, and 80 kg has a basal rate of 1780.0', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await ac0051Male(request, 'basal');
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(page.getByTestId('nutrition-basal')).toContainText('1.780,0 kcal');
});

test('AC-005.4 the target names the training weight day and ignores the profile weight', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await ac0051Male(request, 'weightday');
  const profile = await request.put(`${api}/v1/app/profile`, {
    headers: bearer(a.token),
    data: {
      name: 'Peso',
      contactEmail: null,
      mobilePhone: null,
      weightKg: 99,
      heightCm: 180,
      biologicalSex: 'male',
      dateOfBirth: thirtyYearsAgo(),
      activityLevel: 'moderate',
      trainingType: 'weight_training',
      goals: '',
      healthNotes: '',
    },
  });
  expect(profile.status()).toBe(200);

  const target = await request.get(`${api}/v1/app/nutrition/target`, { headers: bearer(a.token) });
  const body = await target.json() as { weightKg: number; weightDay: string };
  expect(body.weightKg).toBe(80);
  expect(body.weightDay).toMatch(/^\d{4}-\d{2}-\d{2}$/u);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  const source = page.getByTestId('nutrition-weight-source');
  // 011/FR-002: the screen renders the date day/month/year and the weight with a decimal comma.
  const [year, month, day] = body.weightDay.split('-');
  await expect(source).toContainText(`Peso de ${day}/${month}/${year}: 80,0 kg`);
  await expect(source).toContainText('Treinos');
  await expect(source).not.toContainText('99');
});

test('AC-005.2 sex other or a missing weight shows no calories and names the missing input', async ({ page, request }) => {
  test.setTimeout(120_000);
  const other = await member(request, 'other');
  await setProfile(request, other.token, {
    biologicalSex: 'other', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  await logWeight(request, other.token, 80);
  const target = await request.get(`${api}/v1/app/nutrition/target`, { headers: bearer(other.token) });
  const body = await target.json() as { target: unknown; missing: string[] };
  expect(body.target).toBeNull();
  expect(body.missing).toContain('biologicalSex');

  const noWeight = await member(request, 'noweight');
  await setProfile(request, noWeight.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  await signInMemberUi(page, noWeight.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(page.getByText(/Complete:/u)).toContainText('peso');
  await expect(page.getByTestId('nutrition-basal')).toHaveCount(0);
});

test('AC-005.3 a missing weight names the weight and asks for it on the same screen', async ({ page, request }) => {
  test.setTimeout(120_000);
  const noWeight = await member(request, 'weightpointer');
  await setProfile(request, noWeight.token, {
    biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180,
  });
  await signInMemberUi(page, noWeight.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(page.getByTestId('nutrition-missing')).toContainText('Complete: peso.');
  await page.getByTestId('data-weight').fill('80');
  await page.getByTestId('data-save').click();
  await expect(page.getByTestId('nutrition-weight-source')).toContainText('80,0 kg, registrado em Treinos');
});

test('AC-006.1 the athlete profile starts from the factor 1.9', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'athlete');
  await setProfile(request, a.token, { activity: 'athlete' });
  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(page.getByTestId('settings-factor')).toHaveValue('1.9');
});

test('AC-006.2 an edited factor stays when the profile activity changes', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'factor');
  expect(await patchSettings(request, a.token, { factor: 1.6 })).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await page.getByTestId('data-others').locator('summary').click();
  await choose(page.getByTestId('settings-activity'), 'active');
  await page.getByTestId('data-save').click();
  await expect(page.getByText('Dados salvos')).toBeVisible();
  await expect(page.getByTestId('settings-factor')).toHaveValue('1.6');
});

test('AC-006.3 a factor of 0 or 3 is refused and the activity enum keeps exactly four values', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await ac0051Male(request, 'badfactor');
  expect(await patchSettings(request, a.token, { factor: 0 })).toBe(400);
  expect(await patchSettings(request, a.token, { factor: 3 })).toBe(400);

  const invalid = await request.put(`${api}/v1/app/nutrition/profile`, {
    headers: bearer(a.token),
    data: {
      biologicalSex: 'male', birthDay: thirtyYearsAgo(), heightCm: 180, activity: 'super',
    },
  });
  expect(invalid.status()).toBe(400);
  const profile = await request.get(`${api}/v1/app/nutrition/profile`, { headers: bearer(a.token) });
  const body = await profile.json() as { activity: string | null };
  expect(body.activity).toBeNull();

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await page.getByTestId('data-others').locator('summary').click();
  await page.getByTestId('settings-activity').click();
  const levels = page.getByRole('listbox').getByRole('option');
  await expect(levels).toHaveCount(5);
  await expect(levels.filter({ hasText: 'Não informado' })).toHaveCount(1);
  await expect(levels.filter({ hasText: 'Sedentário' })).toHaveCount(1);
  await expect(levels.filter({ hasText: 'Moderado' })).toHaveCount(1);
  await expect(levels.filter({ hasText: 'Ativo' })).toHaveCount(1);
  await expect(levels.filter({ hasText: 'Atleta' })).toHaveCount(1);
  await page.keyboard.press('Escape');

  const before = await request.get(`${api}/v1/app/nutrition/settings`, { headers: bearer(a.token) });
  const settings = await before.json() as { factor: number };
  await page.getByTestId('target-fine').locator('summary').click();
  await page.getByTestId('settings-factor').fill('0');
  await page.getByTestId('target-save').click();
  const afterZero = await request.get(`${api}/v1/app/nutrition/settings`, { headers: bearer(a.token) });
  expect((await afterZero.json() as { factor: number }).factor).toBe(settings.factor);
  await page.getByTestId('settings-factor').fill('3');
  await page.getByTestId('target-save').click();
  const afterThree = await request.get(`${api}/v1/app/nutrition/settings`, { headers: bearer(a.token) });
  expect((await afterThree.json() as { factor: number }).factor).toBe(settings.factor);
});

test('AC-007.1 lose-fat defaults compute 1636 kcal with macros 176.0/45.4/130.8', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await ac0051Male(request, 'losefat');
  expect(await patchSettings(request, a.token, { factor: 1.2 })).toBe(200);
  expect(await patchSettings(request, a.token, { goal: 'lose-fat' })).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  const macros = page.getByTestId('nutrition-target-macros');
  await expect(macros).toContainText('1.636 kcal por dia');
  await expect(macros).toContainText('Proteína 176,0 g');
  await expect(macros).toContainText('Gordura 45,4 g');
  await expect(macros).toContainText('Carboidrato 130,8 g');
  await expect(page.getByTestId('nutrition-inconsistent')).toHaveCount(0);
});

test('AC-007.2 a fat share that makes carbohydrate energy negative zeroes the carbohydrate', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await ac0051Male(request, 'fatshare');
  expect(await patchSettings(request, a.token, { factor: 1.2 })).toBe(200);
  expect(await patchSettings(request, a.token, { goal: 'lose-fat' })).toBe(200);
  expect(await patchSettings(request, a.token, { fatShare: 1 })).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  const macros = page.getByTestId('nutrition-target-macros');
  await expect(macros).toContainText('Carboidrato 0,0 g');
  await expect(page.getByTestId('nutrition-inconsistent')).toBeVisible();
});

test('AC-007.3 an edited adjustment remains while the goal is unchanged', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'adjust');
  expect(await patchSettings(request, a.token, { adjustmentKcal: -300 })).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(page.getByTestId('settings-adjustment')).toHaveValue('-300');
  const settings = await request.get(`${api}/v1/app/nutrition/settings`, { headers: bearer(a.token) });
  const body = await settings.json() as { adjustmentKcal: number; goal: string };
  expect(body.adjustmentKcal).toBe(-300);
});

test('AC-017.1 the target and the body fat screens label the numbers as calculations', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await ac0051Male(request, 'notice');
  const measured = await request.put(`${api}/v1/app/nutrition/measurements`, {
    headers: bearer(a.token),
    data: { values: { waistCm: 85, neckCm: 38 } },
  });
  expect(measured.status()).toBe(200);

  await signInMemberUi(page, a.email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(page.getByText('Calculado a partir das suas medidas e configurações')).toBeVisible();
  await expect(page.getByText(/cálculo informativo/u)).toBeVisible();
  await expect(page.getByText('Não é orientação médica.')).toBeVisible();
  // 029/FR-006 amends 008/FR-017: the target here is in force, so nothing waits to be accepted.
  await expect(page.getByText('Ainda não foi aceita')).toHaveCount(0);
  await expect(page.getByText(/diagnóst/iu)).toHaveCount(0);

  await page.goto('/nutricao/avaliacao?parte=medidas');
  await expect(page.getByText('Calculado a partir das suas medidas e configurações')).toBeVisible();
  await expect(page.getByText('Não é orientação médica.')).toBeVisible();
  await expect(page.getByTestId('body-fat-us-navy')).toBeVisible();
  await expect(page.getByTestId('body-fat-results')).not.toContainText(/diagnóst/iu);
  await expect(page.getByText(/diagnóst/iu)).toHaveCount(0);
});

// XNU-121 / 009/NFR-002: the member data translates every stored sex
// value to the interface label and says when it is absent; the stored enum
// and its API representation stay unchanged.
test('NFR-002 the member data translates the stored sex value', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'sexlabel');
  await setProfile(request, a.token, { biologicalSex: 'male' });
  await signInMemberUi(page, a.email);
  await openNutrition(page);

  const sexSummary = page.getByTestId('data-sex');
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(sexSummary).toHaveValue('Masculino');

  await setProfile(request, a.token, { biologicalSex: 'female' });
  await page.reload();
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(sexSummary).toHaveValue('Feminino');

  await setProfile(request, a.token, { biologicalSex: 'other' });
  await page.reload();
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(sexSummary).toHaveValue('Outro');

  await setProfile(request, a.token, { biologicalSex: null });
  await page.reload();
  await page.getByTestId('nutrition-nav-avaliacao').click();
  await expect(sexSummary).toHaveValue('Não informado');

  const stored = await request.get(`${api}/v1/app/nutrition/profile`, { headers: bearer(a.token) });
  const body = await stored.json() as { biologicalSex: string | null };
  expect(body.biologicalSex).toBeNull();
});
