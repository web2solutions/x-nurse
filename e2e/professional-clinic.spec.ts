import AxeBuilder from '@axe-core/playwright';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import {
  api, bearer, db, logInto, logWeight, member, newEmail, readDay, readyProfessional, resetAttempts,
  seedFoods, setProfile, shiftDay, signInMemberUi, signInProfessionalUi,
} from './nutrition-support';
import { memberPassword } from './training-support';

// Spec 033: professional clinic visuals and granted writes.

const tryAgain = /^(Try again|Tentar de novo)$/u;
const previousWeek = /^(Previous week|Semana anterior)$/u;

type RecordCheckIn = {
  localDay: string; hunger: number; sleepHours: number; note: string;
};

type AssessmentSnapshot = {
  allergies: string; reason: string; history: string;
};

const recordTodayCheckIn = async (
  request: APIRequestContext,
  token: string,
  grantId: string,
  localDay: string,
) => {
  const view = await (await request.get(
    `${api}/v1/professional/people/${grantId}/record`,
    { headers: bearer(token) },
  )).json() as {
    content: { section: 'record'; checkIns: RecordCheckIn[] };
  };
  return view.content.checkIns.find((one) => one.localDay === localDay);
};

const assessmentAnswers = async (
  request: APIRequestContext,
  token: string,
  grantId: string,
) => {
  const view = await (await request.get(
    `${api}/v1/professional/people/${grantId}/assessment`,
    { headers: bearer(token) },
  )).json() as {
    content: { section: 'assessment'; assessment: AssessmentSnapshot | null };
  };
  return view.content.assessment;
};

const grantsPath = `${api}/v1/app/nutrition/professionals`;

async function sql(text: string, values: unknown[]): Promise<void> {
  const client = await db();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

async function namedMember(request: APIRequestContext, tag: string, name: string) {
  const owner = await member(request, tag);
  await sql(
    'UPDATE members SET name = $1 WHERE account_id = (SELECT id FROM accounts WHERE email = $2)',
    [name, owner.email],
  );
  return owner;
}

async function inviteGrant(
  request: APIRequestContext,
  ownerToken: string,
  sections: string[],
) {
  return (await request.post(grantsPath, {
    headers: bearer(ownerToken),
    data: { sections, periodDays: 90 },
  })).json() as Promise<{ token: string; grant: { id: string } }>;
}

async function confirmGrant(
  request: APIRequestContext,
  ownerToken: string,
  professionalToken: string,
  sections: string[],
) {
  const invited = await inviteGrant(request, ownerToken, sections);
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(professionalToken), data: { token: invited.token },
  })).status()).toBe(204);
  expect((await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(ownerToken), data: {},
  })).ok()).toBe(true);
  return invited.grant.id;
}

async function scan(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((animation) => (
      animation.finished.catch(() => undefined)
    )));
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  expect(await page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ))).toBeLessThanOrEqual(0);
}

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('021/AC-020.1 registration deletion uses the customer password despite legacy credentials', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('clinic-legacy-credentials');
  await readyProfessional(request, email, 'Customer-session professional');
  const legacyPassword = 'obsolete professional password 123';
  await sql(
    `UPDATE professional_accounts SET password_hash = $1, totp_secret_sealed = 'obsolete-secret'
     WHERE email = $2`,
    [await Bun.password.hash(legacyPassword, { algorithm: 'argon2id' }), email],
  );
  await ['auth/sign-in', 'auth/enroll', 'password', 'password-link'].reduce(async (previous, endpoint) => {
    await previous;
    const response = await request.post(`${api}/v1/professional/${endpoint}`, {
      data: { email, password: legacyPassword },
    });
    expect(response.status()).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'customer_sign_in' });
  }, Promise.resolve());
  await signInProfessionalUi(page, email);
  await page.goto('/pacientes');
  await page.getByRole('button', { name: /^(Excluir conta profissional|Delete professional account)$/u }).click();
  const password = page.locator('input[autocomplete="current-password"]');
  await password.fill(legacyPassword);
  await page.getByRole('button', { name: /^(Excluir conta|Delete account)$/u, exact: true }).click();
  await expect(page.getByRole('alert')).toContainText(/Senha incorreta|Wrong password/u);
  await password.fill(memberPassword);
  await page.getByRole('button', { name: /^(Excluir conta|Delete account)$/u, exact: true }).click();
  await expect(password).toBeHidden();
  const client = await db();
  try {
    expect((await client.query('SELECT id FROM professional_accounts WHERE email = $1', [email])).rowCount).toBe(0);
    expect((await client.query('SELECT id FROM accounts WHERE email = $1', [email])).rowCount).toBe(1);
  } finally {
    await client.end();
  }
});

test('AC-009.1 AC-010.1 the professional logs food on a granted diary and the member sees it', async ({ page, request }) => {
  test.setTimeout(90_000);
  const owner = await member(request, 'clinic-owner');
  const proName = `Clinic Pro ${Date.now()}`;
  const proEmail = newEmail('clinic-pro');
  const proToken = await readyProfessional(request, proEmail, proName);
  const [foodId] = await seedFoods([{
    namePt: 'Arroz clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
  }]);
  await setProfile(request, owner.token, {
    biologicalSex: 'female', birthDay: '1990-01-01', heightCm: 165, activity: 'moderate',
  });
  const grantId = await confirmGrant(request, owner.token, proToken, ['diary']);

  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await expect(page.getByTestId('granted-diary-write')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('professional-diary-food-id').fill(foodId!);
  await page.getByTestId('professional-diary-grams').fill('120');
  await page.getByTestId('professional-diary-save').click();
  await expect.poll(async () => (
    (await readDay(request, owner.token)).entries.some((entry) => entry.foodName?.includes('Arroz clinic'))
  )).toBe(true);

  await signInMemberUi(page, owner.email);
  await page.goto('/nutricao?parte=refeicoes');
  await expect(page.getByText('Arroz clinic').first()).toBeVisible();
  await page.goto('/nutricao/acessos?parte=leituras');
  await expect(page.getByTestId('grant-history')).not.toContainText(/Opening the history/u);
  await expect(page.getByTestId('grant-history')).toContainText(proName, { timeout: 15_000 });
  await expect(page.getByTestId('grant-history')).toContainText(/diary|diário/iu);
  await expect(page.getByTestId('grant-history').locator('time').first()).toHaveAttribute('datetime', /.+/u);
});

test('AC-015.1 dashboard copy follows the shell language', async ({ browser, request }) => {
  const page = await (await browser.newContext()).newPage();
  const email = newEmail('clinic-lang');
  await readyProfessional(request, email, 'Lang Pro');
  await signInProfessionalUi(page, email);
  await page.goto('/profissional');
  await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
  await page.getByTestId('language-selector').getByRole('button', { name: 'PT' }).click();
  await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
});

test('AC-004.1 granted diary shows the nutrition plate', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-ui');
  const proEmail = newEmail('clinic-ui-pro');
  const proToken = await readyProfessional(request, proEmail, 'UI Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Feijão clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 76, protein: 4.8, carbohydrate: 13.6, fat: 0.5,
    },
  }]);
  const { today } = await readDay(request, owner.token);
  expect(await logInto(request, owner.token, today, 'lunch', [{ foodId: foodId!, grams: 100 }])).toBe(201);
  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['diary'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  });
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });
  const diary = await request.get(
    `${api}/v1/professional/people/${invited.grant.id}/diary`,
    { headers: bearer(proToken) },
  );
  expect(diary.status(), await diary.text()).toBe(200);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${invited.grant.id}`);
  await expect(page.getByTestId('granted-diary')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('nutrition-plate')).toBeVisible();
  await expect(page.getByTestId(`granted-${today}`)).toContainText('Feijão clinic');
  await expect(page.getByTestId(`granted-${today}`)).toContainText(/kcal/u);
  await expect(page.getByTestId('nutrition-macro-protein')).toBeVisible();
  await expect(page.getByTestId('nutrition-macro-carbohydrate')).toBeVisible();
  await expect(page.getByTestId('nutrition-macro-fat')).toBeVisible();
});

test('AC-009.4 AC-010.1 the professional writes plan and assessment on the chart and the member sees them', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-write');
  const proEmail = newEmail('clinic-write-pro');
  const proToken = await readyProfessional(request, proEmail, 'Write Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Lentilha clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 116, protein: 9, carbohydrate: 20, fat: 0.4,
    },
  }]);
  await setProfile(request, owner.token, {
    biologicalSex: 'female', birthDay: '1990-01-01', heightCm: 165, activity: 'moderate',
  });
  const { today } = await readDay(request, owner.token);
  const planDay = shiftDay(today, 1);
  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['plan', 'assessment'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  });
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${invited.grant.id}`);
  await expect(page.getByRole('tab', { name: /plan|plano/iu })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: /plan|plano/iu }).click();
  await expect(page.getByTestId('professional-plan-food-id')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('professional-plan-food-id').fill(foodId!);
  await page.getByTestId('professional-plan-grams').fill('150');
  const planPut = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/plan`),
  );
  await page.getByTestId('professional-plan-save').click();
  expect((await planPut).status()).toBe(204);
  await expect.poll(async () => {
    const plan = await request.get(`${api}/v1/app/nutrition/plan?day=${planDay}`, {
      headers: bearer(owner.token),
    });
    if (plan.status() !== 200) {
      return false;
    }
    const planBody = await plan.json() as {
      days: { localDay: string; meals: { items: { foodName: string }[] }[] }[];
    };
    const day = planBody.days.find((one) => one.localDay === planDay);
    return day?.meals.some((meal) => meal.items.some((item) => item.foodName.includes('Lentilha'))) === true;
  }, { timeout: 20_000 }).toBe(true);

  await page.getByRole('tab', { name: /Assessment|Avaliação/u }).click();
  await expect(page.getByTestId('professional-assessment-reason')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('professional-assessment-reason').fill('Clinic plan assessment');
  const assessmentPut = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/assessment`),
  );
  await page.getByTestId('professional-assessment-save').click();
  expect((await assessmentPut).status()).toBe(204);
  await expect.poll(async () => {
    const view = await request.get(`${api}/v1/app/nutrition/assessment`, {
      headers: bearer(owner.token),
    });
    if (view.status() !== 200) {
      return '';
    }
    return ((await view.json()) as { reason?: string }).reason ?? '';
  }, { timeout: 20_000 }).toBe('Clinic plan assessment');

  await signInMemberUi(page, owner.email);
  await page.goto('/nutricao/acessos?parte=leituras');
  await expect(page.getByTestId('grant-history')).toContainText('Write Pro', { timeout: 15_000 });
  await expect(page.getByTestId('grant-history')).toContainText(/plan|plano/iu);
  await expect(page.getByTestId('grant-history')).toContainText(/assessment|avaliação/iu);
});

test('033 granted record write keeps existing sleep and note when only hunger changes', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-record-merge');
  const proEmail = newEmail('clinic-record-merge-pro');
  const proToken = await readyProfessional(request, proEmail, 'Record Merge Pro');
  const { today } = await readDay(request, owner.token);
  const note = 'Stored note for merge';
  expect((await request.put(`${api}/v1/app/nutrition/check-ins`, {
    headers: bearer(owner.token),
    data: {
      localDay: today, hunger: 2, energy: 3, digestion: 3, sleepHours: 8, note,
    },
  })).ok()).toBe(true);

  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['record'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  });
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${invited.grant.id}`);
  await page.getByRole('tab', { name: /Daily check-in|Check-in diário/u }).click();
  await expect(page.getByTestId('granted-record-write')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('professional-record-sleep')).toHaveValue('8');
  await expect(page.getByTestId('professional-record-note')).toHaveValue(note);
  await page.getByTestId('professional-record-hunger').fill('4');
  const save = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/record`),
  );
  await page.getByTestId('professional-record-save').click();
  expect((await save).status()).toBe(204);

  expect(await recordTodayCheckIn(request, proToken, invited.grant.id, today))
    .toMatchObject({ hunger: 4, sleepHours: 8, note });
});

test('033 record today hydration failure offers retry', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-record-hydration');
  const proEmail = newEmail('clinic-record-hydration-pro');
  const proToken = await readyProfessional(request, proEmail, 'Record Hydration Pro');
  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['record'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  });
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });

  const page = await (await browser.newContext()).newPage();
  let failRecordOpen = true;
  await page.route('**/v1/professional/people/**/record**', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue();
      return;
    }
    const url = new URL(route.request().url());
    if (failRecordOpen && !url.searchParams.has('from')) {
      failRecordOpen = false;
      await route.abort('failed');
      return;
    }
    await route.continue();
  });
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${invited.grant.id}`);
  await page.getByRole('tab', { name: /Daily check-in|Check-in diário/u }).click();
  await expect(page.getByRole('button', { name: tryAgain })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: tryAgain }).click();
  await expect(page.getByTestId('granted-record-write')).toBeVisible({ timeout: 20_000 });
});

test('033 record write remounts on a past week without wiping today', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-record-week');
  const proEmail = newEmail('clinic-record-week-pro');
  const proToken = await readyProfessional(request, proEmail, 'Record Week Pro');
  const { today } = await readDay(request, owner.token);
  const note = 'Note survives past week';
  const pastFrom = shiftDay(today, -13);
  expect((await request.put(`${api}/v1/app/nutrition/check-ins`, {
    headers: bearer(owner.token),
    data: {
      localDay: today, hunger: 2, energy: 3, digestion: 3, sleepHours: 7.5, note,
    },
  })).ok()).toBe(true);

  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['record'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  });
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });

  const page = await (await browser.newContext()).newPage();
  let failPastWeekRead = true;
  await page.route(`**/v1/professional/people/**/record?from=${pastFrom}`, async (route) => {
    if (failPastWeekRead && route.request().method() === 'GET') {
      failPastWeekRead = false;
      await route.abort('failed');
      return;
    }
    await route.continue();
  });
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${invited.grant.id}`);
  await page.getByRole('tab', { name: /Daily check-in|Check-in diário/u }).click();
  await expect(page.getByTestId('granted-record-write')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: previousWeek }).click();
  await expect(page.getByRole('button', { name: tryAgain })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: tryAgain }).click();
  await expect(page.getByTestId('granted-record-write')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('professional-record-sleep')).toHaveValue('7.5');
  await expect(page.getByTestId('professional-record-note')).toHaveValue(note);
  await expect(page.getByTestId('professional-record-hunger')).toHaveValue('2');
  await page.getByTestId('professional-record-hunger').fill('5');
  await expect(page.getByTestId('professional-record-hunger')).toHaveValue('5');
  const save = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/record`),
  );
  await page.getByTestId('professional-record-save').click();
  expect((await save).status()).toBe(204);

  expect(await recordTodayCheckIn(request, proToken, invited.grant.id, today))
    .toMatchObject({ hunger: 5, sleepHours: 7.5, note });
});

test('033 granted assessment write keeps existing allergies when only reason changes', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-assessment-merge');
  const proEmail = newEmail('clinic-assessment-merge-pro');
  const proToken = await readyProfessional(request, proEmail, 'Assessment Merge Pro');
  const allergies = 'Peanut';
  expect((await request.put(`${api}/v1/app/nutrition/assessment`, {
    headers: bearer(owner.token),
    data: {
      reason: '', history: 'Prior history', allergies, restrictions: '', routine: '',
    },
  })).ok()).toBe(true);

  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['assessment'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  });
  await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  });

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${invited.grant.id}`);
  await page.getByRole('tab', { name: /Assessment|Avaliação/u }).click();
  await expect(page.getByTestId('granted-assessment-write')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('professional-assessment-allergies')).toHaveValue(allergies);
  await page.getByTestId('professional-assessment-reason').fill('New reason only');
  const save = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/assessment`),
  );
  await page.getByTestId('professional-assessment-save').click();
  expect((await save).status()).toBe(204);

  expect(await assessmentAnswers(request, proToken, invited.grant.id))
    .toMatchObject({ allergies, reason: 'New reason only', history: 'Prior history' });
});

test('AC-001.1 dashboard shows patients in force and a waiting person without health data', async ({ browser, request }) => {
  const tag = Date.now();
  const ana = await namedMember(request, 'clinic-dash-ana', `Ana ${tag}`);
  const bruno = await namedMember(request, 'clinic-dash-bruno', `Bruno ${tag}`);
  const carla = await namedMember(request, 'clinic-dash-carla', `Carla ${tag}`);
  const proEmail = newEmail('clinic-dash-pro');
  const proToken = await readyProfessional(request, proEmail, `Dash Pro ${tag}`);
  const anaGrant = await confirmGrant(request, ana.token, proToken, ['diary']);
  const brunoGrant = await confirmGrant(request, bruno.token, proToken, ['plan']);
  const waiting = await inviteGrant(request, carla.token, ['assessment']);
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: waiting.token },
  })).status()).toBe(204);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto('/profissional');
  await expect(page.getByTestId(`dashboard-person-${anaGrant}`)).toContainText(`Ana ${tag}`, { timeout: 20_000 });
  await expect(page.getByTestId(`dashboard-person-${anaGrant}`)).toContainText(/Until|Até/u);
  await expect(page.getByTestId(`dashboard-person-${anaGrant}`)).toContainText(/Diary|Diário/u);
  await expect(page.getByTestId(`dashboard-person-${brunoGrant}`)).toContainText(`Bruno ${tag}`);
  await expect(page.getByTestId(`dashboard-person-${brunoGrant}`)).toContainText(/Plan|Plano/u);
  const waitingCard = page.getByTestId(`dashboard-waiting-${waiting.grant.id}`);
  await expect(waitingCard).toContainText(`Carla ${tag}`);
  await expect(waitingCard).not.toContainText(/Diary|Diário|Plan|Plano|Assessment|Avaliação|kcal/u);
});

test('AC-001.2 an approved professional with no patient sees the illustrated empty state', async ({ browser, request }) => {
  const page = await (await browser.newContext()).newPage();
  const email = newEmail('clinic-empty');
  await readyProfessional(request, email, 'Empty Pro');
  await signInProfessionalUi(page, email);
  await page.goto('/profissional');
  await expect(page.getByTestId('dashboard-empty-patients')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('dashboard-empty-patients').locator('svg')).toBeVisible();
});

test('AC-002.1 the patient list keeps only the name that matches the typed part', async ({ browser, request }) => {
  const tag = Date.now();
  const ana = await namedMember(request, 'clinic-search-ana', `Ana Search ${tag}`);
  const bruno = await namedMember(request, 'clinic-search-bruno', `Bruno Search ${tag}`);
  const proEmail = newEmail('clinic-search-pro');
  const proToken = await readyProfessional(request, proEmail, `Search Pro ${tag}`);
  const anaGrant = await confirmGrant(request, ana.token, proToken, ['diary']);
  const brunoGrant = await confirmGrant(request, bruno.token, proToken, ['diary']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto('/pacientes');
  await expect(page.getByTestId(`person-${anaGrant}`)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId(`person-${brunoGrant}`)).toBeVisible();
  await page.getByTestId('patient-search').fill(`Ana Search ${tag}`);
  await expect(page.getByTestId(`person-${anaGrant}`)).toBeVisible();
  await expect(page.getByTestId(`person-${brunoGrant}`)).toHaveCount(0);
});

test('AC-003.1 a diary-only grant opens the diary and hides the assessment', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-diary-only');
  const proEmail = newEmail('clinic-diary-only-pro');
  const proToken = await readyProfessional(request, proEmail, 'Diary Only Pro');
  const grantId = await confirmGrant(request, owner.token, proToken, ['diary']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await expect(page.getByRole('tab', { name: /Diary|Diário/u })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('granted-diary')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Assessment|Avaliação/u })).toHaveCount(0);
});

test('AC-005.1 AC-014.1 granted body shows the weight series, the figure, and the measurements as text', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-body');
  const proEmail = newEmail('clinic-body-pro');
  const proToken = await readyProfessional(request, proEmail, 'Body Pro');
  await setProfile(request, owner.token, {
    biologicalSex: 'female', birthDay: '1990-01-01', heightCm: 165, activity: 'moderate',
  });
  await logWeight(request, owner.token, 61.4);
  expect((await request.put(`${api}/v1/app/nutrition/measurements`, {
    headers: bearer(owner.token),
    data: { values: { waistCm: 72, neckCm: 32 } },
  })).ok()).toBe(true);
  const grantId = await confirmGrant(request, owner.token, proToken, ['body']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await page.getByRole('tab', { name: /Weight and measurements|Peso e medidas/u }).click();
  await expect(page.getByTestId('granted-body')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('granted-weight-chart')).toBeVisible();
  await expect(page.getByTestId('granted-weight')).toContainText(/61[,.]4/u);
  await expect(page.getByTestId('body-figure')).toBeVisible();
  await expect(page.getByTestId('granted-body')).toContainText(/Waist|Cintura/u);
  await expect(page.getByTestId('granted-body')).toContainText(/72/u);
  await expect(page.getByTestId('granted-body')).toContainText('cm');
});

test('AC-006.1 a stored planned meal and its foods are visible on the chart', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-plan-view');
  const proEmail = newEmail('clinic-plan-view-pro');
  const proToken = await readyProfessional(request, proEmail, 'Plan View Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Grão clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 120, protein: 8, carbohydrate: 20, fat: 0.5,
    },
  }]);
  const { today } = await readDay(request, owner.token);
  expect((await request.put(`${api}/v1/app/nutrition/plan/meals`, {
    headers: bearer(owner.token),
    data: {
      localDay: today, mealSlot: 'lunch', items: [{ foodId, ownFoodId: null, grams: 90 }],
    },
  })).ok()).toBe(true);
  const grantId = await confirmGrant(request, owner.token, proToken, ['plan']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await page.getByRole('tab', { name: /Plan|Plano/u }).click();
  await expect(page.getByText('Grão clinic')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/90/u).first()).toBeVisible();
});

test('AC-007.1 a stored check-in shows hunger, energy, digestion, and sleep on the member scales', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-record-view');
  const proEmail = newEmail('clinic-record-view-pro');
  const proToken = await readyProfessional(request, proEmail, 'Record View Pro');
  const { today } = await readDay(request, owner.token);
  expect((await request.put(`${api}/v1/app/nutrition/check-ins`, {
    headers: bearer(owner.token),
    data: {
      localDay: today, hunger: 4, energy: 2, digestion: 3, sleepHours: 7.5, note: 'Clinic scales',
    },
  })).ok()).toBe(true);
  const grantId = await confirmGrant(request, owner.token, proToken, ['record']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await page.getByRole('tab', { name: /Daily check-in|Check-in diário/u }).click();
  const card = page.getByTestId(`check-in-${today}`);
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card).toContainText(/Fome|Hunger/u);
  await expect(card).toContainText(/Disposição|Energy/u);
  await expect(card).toContainText(/Digestão|Digestion/u);
  await expect(card).toContainText(/Sono|Sleep/u);
  await expect(card).toContainText(/7[,.]5/u);
});

test('AC-008.1 stored assessment answers are visible in the assessment fields', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-assessment-view');
  const proEmail = newEmail('clinic-assessment-view-pro');
  const proToken = await readyProfessional(request, proEmail, 'Assessment View Pro');
  expect((await request.put(`${api}/v1/app/nutrition/assessment`, {
    headers: bearer(owner.token),
    data: {
      reason: 'Clinic goal',
      history: 'Clinic history',
      allergies: 'Clinic peanut',
      restrictions: '',
      routine: '',
    },
  })).ok()).toBe(true);
  const grantId = await confirmGrant(request, owner.token, proToken, ['assessment']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await page.getByRole('tab', { name: /Assessment|Avaliação/u }).click();
  await expect(page.getByTestId('professional-assessment-reason')).toHaveValue('Clinic goal', { timeout: 20_000 });
  await expect(page.getByTestId('professional-assessment-history')).toHaveValue('Clinic history');
  await expect(page.getByTestId('professional-assessment-allergies')).toHaveValue('Clinic peanut');
});

test('AC-009.2 a grant without the diary refuses the diary write and leaves the diary unchanged', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-no-diary');
  const proEmail = newEmail('clinic-no-diary-pro');
  const proToken = await readyProfessional(request, proEmail, 'No Diary Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Recusa clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 80, protein: 3, carbohydrate: 14, fat: 0.4,
    },
  }]);
  const { today } = await readDay(request, owner.token);
  const before = (await readDay(request, owner.token)).entries;
  const grantId = await confirmGrant(request, owner.token, proToken, ['plan']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await expect(page.getByRole('tab', { name: /Plan|Plano/u })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('tab', { name: /Diary|Diário/u })).toHaveCount(0);
  await expect(page.getByTestId('granted-diary-write')).toHaveCount(0);
  expect((await request.put(`${api}/v1/professional/people/${grantId}/diary`, {
    headers: bearer(proToken),
    data: {
      localDay: today,
      mealSlot: 'lunch',
      eatenAt: null,
      items: [{
        foodId, ownFoodId: null, quantity: 80, unit: 'g',
      }],
    },
  })).status()).toBe(404);
  expect((await readDay(request, owner.token)).entries).toEqual(before);
});

test('AC-009.3 waiting, ended, and expired grants refuse a section write', async ({ browser, request }) => {
  const waitingOwner = await member(request, 'clinic-wait-write');
  const endedOwner = await member(request, 'clinic-end-write');
  const expiredOwner = await member(request, 'clinic-expire-write');
  const proEmail = newEmail('clinic-refuse-pro');
  const proToken = await readyProfessional(request, proEmail, 'Refuse Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Bloqueio clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 90, protein: 4, carbohydrate: 15, fat: 0.3,
    },
  }]);
  const waiting = await inviteGrant(request, waitingOwner.token, ['diary']);
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: waiting.token },
  })).status()).toBe(204);
  const endedId = await confirmGrant(request, endedOwner.token, proToken, ['diary']);
  const expiredId = await confirmGrant(request, expiredOwner.token, proToken, ['diary']);
  expect((await request.delete(`${grantsPath}/${endedId}`, {
    headers: bearer(endedOwner.token),
  })).status()).toBe(204);
  await sql("UPDATE nutrition_grants SET expires_at = now() - interval '1 minute' WHERE id = $1", [expiredId]);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${waiting.grant.id}`);
  await expect(page.getByTestId('access-gone')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('granted-diary-write')).toHaveCount(0);
  await page.goto(`/pacientes/${endedId}`);
  await expect(page.getByTestId('access-gone')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('granted-diary-write')).toHaveCount(0);
  await page.goto(`/pacientes/${expiredId}`);
  await expect(page.getByTestId('access-gone')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('granted-diary-write')).toHaveCount(0);

  const write = async (grantId: string, token: string, dayToken: string) => {
    const { today } = await readDay(request, dayToken);
    return request.put(`${api}/v1/professional/people/${grantId}/diary`, {
      headers: bearer(token),
      data: {
        localDay: today,
        mealSlot: 'lunch',
        eatenAt: null,
        items: [{
          foodId, ownFoodId: null, quantity: 50, unit: 'g',
        }],
      },
    });
  };
  expect((await write(waiting.grant.id, proToken, waitingOwner.token)).status()).toBe(404);
  expect((await write(endedId, proToken, endedOwner.token)).status()).toBe(404);
  expect((await write(expiredId, proToken, expiredOwner.token)).status()).toBe(404);
  expect((await readDay(request, waitingOwner.token)).entries).toEqual([]);
  expect((await readDay(request, endedOwner.token)).entries).toEqual([]);
  expect((await readDay(request, expiredOwner.token)).entries).toEqual([]);
});

test('AC-011.1 AC-011.2 the suggestion form shows dose, unit, and that the member decides; an unaccepted suggestion leaves the protocol', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-suggest');
  const proEmail = newEmail('clinic-suggest-pro');
  const proToken = await readyProfessional(request, proEmail, 'Suggest Pro');
  const grantId = await confirmGrant(request, owner.token, proToken, ['diary']);
  const before = await (await request.get(`${api}/v1/app/protocols`, {
    headers: bearer(owner.token),
  })).json();

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await expect(page.getByTestId('professional-suggest')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('professional-suggest-dose')).toBeVisible();
  await expect(page.getByTestId('professional-suggest-unit')).toHaveValue('mg');
  await expect(page.getByTestId('professional-suggest')).toContainText(/member decides|membro decide/iu);
  await page.getByTestId('professional-suggest').getByLabel(/Substance|Substância/u).fill('Clinic peptide');
  await page.getByTestId('professional-suggest-dose').fill('0.5');
  await page.getByRole('button', { name: /Send suggestion|Enviar sugestão/u }).click();
  await expect(page.getByTestId('professional-suggest')).toContainText(/has not been accepted|não foi aceita/iu);

  await signInMemberUi(page, owner.email);
  await page.goto('/hoje');
  const suggestion = page.getByTestId('prescription-suggestion').filter({ hasText: 'Clinic peptide' });
  await expect(suggestion).toBeVisible({ timeout: 20_000 });
  await expect(suggestion).toContainText(/Ainda não foi aceita|not been accepted/iu);
  await expect(suggestion).toContainText('Suggest Pro');
  expect(await (await request.get(`${api}/v1/app/protocols`, {
    headers: bearer(owner.token),
  })).json()).toEqual(before);
});

test('AC-012.1 attendance opens in the language of the shell', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-attend');
  const proEmail = newEmail('clinic-attend-pro');
  const proToken = await readyProfessional(request, proEmail, 'Attend Pro');
  const grantId = await confirmGrant(request, owner.token, proToken, ['diary']);

  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: /Start attendance|Iniciar atendimento/u }).click();
  await expect(page).toHaveURL(/\/pacientes\/atendimento\//u, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Attendance', exact: true })).toBeVisible({ timeout: 20_000 });
});

test('AC-013.1 a failed diary write shows the failure and does not claim the new food', async ({ browser, request }) => {
  const owner = await member(request, 'clinic-diary-fail');
  const proEmail = newEmail('clinic-diary-fail-pro');
  const proToken = await readyProfessional(request, proEmail, 'Diary Fail Pro');
  const [foodId] = await seedFoods([{
    namePt: 'Falha clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 70, protein: 2, carbohydrate: 12, fat: 0.2,
    },
  }]);
  const grantId = await confirmGrant(request, owner.token, proToken, ['diary']);

  const page = await (await browser.newContext()).newPage();
  await page.route(`**/v1/professional/people/${grantId}/diary`, async (route) => {
    if (route.request().method() === 'PUT') {
      await route.abort('failed');
      return;
    }
    await route.continue();
  });
  await signInProfessionalUi(page, proEmail);
  await page.goto(`/pacientes/${grantId}`);
  await expect(page.getByTestId('granted-diary-write')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('professional-diary-food-id').fill(foodId!);
  await page.getByTestId('professional-diary-save').click();
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('granted-diary')).not.toContainText('Falha clinic');
  expect((await readDay(request, owner.token)).entries.some((entry) => (
    entry.foodName?.includes('Falha clinic')
  ))).toBe(false);
});

test('NFR-003 clinic screens pass axe, keyboard, and 375 px', async ({ browser, request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'clinic-a11y');
  const proEmail = newEmail('clinic-a11y-pro');
  const proToken = await readyProfessional(request, proEmail, 'A11y Pro');
  const grantId = await confirmGrant(request, owner.token, proToken, ['diary', 'body']);
  const page = await (await browser.newContext()).newPage();
  await signInProfessionalUi(page, proEmail);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/profissional');
  await expect(page.getByRole('heading', { name: /Painel|Dashboard/u })).toBeVisible();
  await scan(page);

  await page.goto('/pacientes');
  await expect(page.getByTestId('patient-search')).toBeVisible();
  await page.getByTestId('patient-search').focus();
  await expect(page.getByTestId('patient-search')).toBeFocused();
  await scan(page);
  await page.getByTestId(`person-${grantId}`).press('Enter');
  await expect(page).toHaveURL(new RegExp(`/pacientes/${grantId}`, 'u'));
  await expect(page.getByTestId('confidential')).toBeVisible();
  await scan(page);

  await page.getByRole('button', { name: /Start attendance|Iniciar atendimento/u }).press('Enter');
  await expect(page.getByRole('heading', { name: /Attendance|Atendimento/u })).toBeVisible();
  await scan(page);
});
