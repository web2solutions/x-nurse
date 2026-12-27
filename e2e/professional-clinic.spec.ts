import { expect, test } from '@playwright/test';
import {
  api, bearer, db, logInto, member, newEmail, readDay, readyProfessional, resetAttempts,
  seedFoods, setProfile, shiftDay, signInMemberUi, signInProfessionalUi, type DayBody,
} from './nutrition-support';

// Spec 033: professional clinic visuals and granted writes.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-009.1 AC-010.1 the professional logs food on a granted diary and the member sees it', async ({ page, request }) => {
  const owner = await member(request, 'clinic-owner');
  const proName = `Clinic Pro ${Date.now()}`;
  const proToken = await readyProfessional(request, newEmail('clinic-pro'), proName);
  const [foodId] = await seedFoods([{
    namePt: 'Arroz clinic',
    category: 'Leguminosas',
    nutrients: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
  }]);
  const grantsPath = `${api}/v1/app/nutrition/professionals`;
  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['diary'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(proToken), data: { token: invited.token },
  })).status()).toBe(204);
  expect((await request.put(`${grantsPath}/${invited.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  })).ok()).toBe(true);

  await setProfile(request, owner.token, {
    biologicalSex: 'female', birthDay: '1990-01-01', heightCm: 165, activity: 'moderate',
  });
  const { today } = await readDay(request, owner.token);

  const write = await request.put(`${api}/v1/professional/people/${invited.grant.id}/diary`, {
    headers: bearer(proToken),
    data: {
      localDay: today,
      mealSlot: 'lunch',
      eatenAt: '12:00',
      items: [{
        foodId, ownFoodId: null, quantity: 120, unit: 'g',
      }],
    },
  });
  expect(write.status(), await write.text()).toBe(201);

  const day = await readDay(request, owner.token);
  expect(day.entries.some((entry) => entry.foodName?.includes('Arroz clinic'))).toBe(true);

  await signInMemberUi(page, owner.email);
  await page.goto('/nutricao/acessos');
  await expect(page.getByTestId('grant-history')).not.toContainText(/Opening the history/u);
  await expect(page.getByTestId('grant-history')).toContainText(proName, { timeout: 15_000 });
  await expect(page.getByTestId('grant-history')).toContainText(/diary|diário/iu);
});

test('AC-015.1 dashboard copy follows the shell language', async ({ browser, request }) => {
  const page = await (await browser.newContext()).newPage();
  const email = newEmail('clinic-lang');
  await readyProfessional(request, email, 'Lang Pro');
  await signInProfessionalUi(page, email);
  await page.goto('/profissional');
  await expect(page.getByRole('heading', { name: /Painel|Dashboard/u })).toBeVisible();
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();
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
  const grantsPath = `${api}/v1/app/nutrition/professionals`;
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
});

test('AC-009.4 AC-010.1 the professional writes plan and body on the chart and the member sees them', async ({ browser, request }) => {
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
  const grantsPath = `${api}/v1/app/nutrition/professionals`;
  const invited = await (await request.post(grantsPath, {
    headers: bearer(owner.token),
    data: { sections: ['plan', 'body'], periodDays: 90 },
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

  await page.getByRole('tab', { name: /weight|peso|measurement|medição|body|corpo/iu }).click();
  await expect(page.getByTestId('professional-body-weight')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('professional-body-weight').fill('68.4');
  const bodyPut = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/body`),
  );
  await page.getByTestId('professional-body-save').click();
  expect((await bodyPut).status()).toBe(204);
  await expect.poll(async () => {
    const day = await readDay(request, owner.token, today) as DayBody & {
      weight?: { weightKg: number } | null;
    };
    return day.weight?.weightKg ?? null;
  }, { timeout: 20_000 }).toBe(68.4);

  await signInMemberUi(page, owner.email);
  await page.goto('/nutricao/acessos');
  await expect(page.getByTestId('grant-history')).toContainText('Write Pro', { timeout: 15_000 });
  await expect(page.getByTestId('grant-history')).toContainText(/plan|plano/iu);
  await expect(page.getByTestId('grant-history')).toContainText(/body|peso|weight/iu);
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

  const grantsPath = `${api}/v1/app/nutrition/professionals`;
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
  await page.getByRole('tab', { name: 'Daily check-in' }).click();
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

  const record = await (await request.get(
    `${api}/v1/professional/people/${invited.grant.id}/record`,
    { headers: bearer(proToken) },
  )).json() as { checkIns: { localDay: string; hunger: number; sleepHours: number; note: string }[] };
  const day = record.checkIns.find((one) => one.localDay === today);
  expect(day).toMatchObject({ hunger: 4, sleepHours: 8, note });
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

  const grantsPath = `${api}/v1/app/nutrition/professionals`;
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
  await page.getByRole('tab', { name: 'Assessment' }).click();
  await expect(page.getByTestId('granted-assessment-write')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('professional-assessment-allergies')).toHaveValue(allergies);
  await page.getByTestId('professional-assessment-reason').fill('New reason only');
  const save = page.waitForResponse(
    (res) => res.request().method() === 'PUT'
      && res.url().includes(`/v1/professional/people/${invited.grant.id}/assessment`),
  );
  await page.getByTestId('professional-assessment-save').click();
  expect((await save).status()).toBe(204);

  const assessment = await (await request.get(
    `${api}/v1/professional/people/${invited.grant.id}/assessment`,
    { headers: bearer(proToken) },
  )).json() as { allergies: string; reason: string; history: string };
  expect(assessment).toMatchObject({ allergies, reason: 'New reason only', history: 'Prior history' });
});
