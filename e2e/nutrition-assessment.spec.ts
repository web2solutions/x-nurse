import { expect, test } from '@playwright/test';
import {
  accountId, api, bearer, db, logWeight, member, readDay, resetAttempts, setProfile,
  shiftDay, signInMemberUi,
} from './nutrition-support';

// 014/T-018: Avaliação through the real screen, API, and Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const man = {
  biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 180, activity: 'moderate',
} as const;

test('AC-040.1 the record is saved, shown after a reload, and sealed in the database', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'record');
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  await page.getByRole('tab', { name: 'Ficha' }).click();
  // One question at a time; the first with no answer is open.
  await expect(page.getByTestId('assessment-reason')).toBeVisible();
  await page.getByTestId('assessment-open-history').click();
  await expect(page.getByTestId('assessment-reason')).toBeHidden();
  await page.getByTestId('assessment-history').fill('Gastrite tratada em 2024');
  await page.getByTestId('assessment-open-allergies').click();
  await page.getByRole('button', { name: 'Adicionar Amendoim em Alergias e intolerâncias' }).click();
  await page.getByTestId('assessment-open-routine').click();
  await page.getByTestId('assessment-routine').fill('Treino às 18h');
  await page.getByTestId('assessment-save').click();
  await expect(page.getByText('Ficha salva')).toBeVisible();

  await page.reload();
  await expect(page.getByTestId('assessment-history')).toHaveValue('Gastrite tratada em 2024');
  await expect(page.getByTestId('assessment-allergies')).toHaveValue('Amendoim');
  await expect(page.getByTestId('assessment-routine')).toHaveValue('Treino às 18h');
  await expect(page.getByTestId('assessment-record')).toContainText('Atualizada em');

  const client = await db();
  try {
    const { rows } = await client.query<{ answers_sealed: string }>(
      'SELECT answers_sealed FROM nutrition_assessments WHERE account_id = $1',
      [await accountId(client, a.email)],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.answers_sealed).toMatch(/^v1\./u);
    expect(rows[0]!.answers_sealed).not.toMatch(/Gastrite|Amendoim|Treino/u);
  } finally {
    await client.end();
  }
});

test('AC-040.2 another goal shows the new target beside the current one and stores nothing until saved', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'preview');
  await setProfile(request, a.token, man);
  await logWeight(request, a.token, 80);
  const goal = async () => {
    const answer = await request.get(`${api}/v1/app/nutrition/settings`, { headers: bearer(a.token) });
    return (await answer.json() as { goal: string }).goal;
  };
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  const current = await page.getByTestId('nutrition-target-macros').textContent();
  const energy = await page.getByTestId('goal-energy').textContent();
  await page.getByTestId('settings-goal-lose-fat').click();
  const comparison = page.getByTestId('target-comparison');
  await expect(comparison.getByRole('row', { name: /Energia/u })).toContainText('−500');
  await expect(comparison).toContainText('Proteína');
  // The stored energy stays beside the new one.
  await expect(comparison.getByRole('row', { name: /Energia/u }).getByRole('cell').first()).toHaveText(energy!);
  expect(await goal()).toBe('maintain');

  await page.getByTestId('target-discard').click();
  await expect(comparison).toHaveCount(0);
  await expect(page.getByTestId('nutrition-target-macros')).toHaveText(current!);
  await page.getByTestId('target-fine').locator('summary').click();
  await page.getByTestId('settings-protein-rate').fill('2.3');
  await page.getByTestId('settings-goal-lose-fat').click();
  // A number the member typed stays when the goal changes after it.
  await expect(page.getByTestId('settings-protein-rate')).toHaveValue('2.3');
  // The control writes in the same field, and the field takes a number between its steps.
  await page.getByTestId('goal-control').fill('-500');
  await expect(page.getByTestId('settings-adjustment')).toHaveValue('-500');
  await expect(comparison.getByRole('row', { name: /Energia/u })).toContainText('−500');
  await page.getByTestId('settings-adjustment').fill('-400');
  await expect(comparison.getByRole('row', { name: /Energia/u })).toContainText('−400');
  await page.getByTestId('target-save').click();
  await expect(page.getByText('Meta salva')).toBeVisible();
  await expect(page.getByTestId('nutrition-target-macros')).not.toHaveText(current!);
  expect(await goal()).toBe('lose-fat');
});

test('029/AC-060.1 the control moves the energy, the grams, the plate, and the pace, and stores nothing', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'control');
  await setProfile(request, a.token, man);
  await logWeight(request, a.token, 80);
  const stored = async () => (await request.get(`${api}/v1/app/nutrition/settings`, { headers: bearer(a.token) })).json();
  const before = await stored();
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  const energy = page.getByTestId('goal-energy');
  const pace = page.getByTestId('goal-pace');
  const plate = page.getByTestId('goal-plate').locator('svg');
  const start = { energy: await energy.textContent(), plate: await plate.innerHTML() };
  await expect(pace).toHaveText('Peso estável, pela conta.');
  const number = (text: string | null) => Number(text!.replace('.', ''));
  await page.getByTestId('goal-control').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(energy).toHaveText(new Intl.NumberFormat('pt-BR').format(number(start.energy) - 50));
  await page.getByTestId('goal-control').fill('-550');
  await expect(pace).toHaveText('Perde cerca de 0,50 kg por semana, pela conta.');
  await expect(page.getByTestId('target-comparison').getByRole('row', { name: /Carboidrato/u })).toContainText('−');
  await expect.poll(() => plate.innerHTML()).not.toBe(start.plate);
  expect(await stored()).toEqual(before);

  await page.getByTestId('target-save').click();
  await expect(page.getByText('Meta salva')).toBeVisible();
  expect(await stored()).toMatchObject({ goal: 'lose-fat', adjustmentKcal: -550 });
  // 029/FR-005: the whole earlier goal comes back.
  await page.getByRole('button', { name: 'Desfazer' }).last().click();
  await expect(energy).toHaveText(start.energy!);
  await expect.poll(stored).toEqual(before);
});

test('029/AC-061.1 the lowest end of the control is not below the basal rate', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'basalend');
  await setProfile(request, a.token, { ...man, biologicalSex: 'female', activity: 'sedentary' });
  await logWeight(request, a.token, 62);
  const target = await request.get(`${api}/v1/app/nutrition/target`, { headers: bearer(a.token) });
  const { basalRate } = await target.json() as { basalRate: number };
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  const energy = async () => Number((await page.getByTestId('goal-energy').textContent())!.replace('.', ''));
  await page.getByTestId('goal-control').focus();
  await page.keyboard.press('Home');
  expect(await energy()).toBeGreaterThanOrEqual(basalRate);
  expect(await energy()).toBeLessThan(basalRate + 26);
  // The usual step of losing fat would pass that end, so it stops there too.
  await page.keyboard.press('End');
  await page.getByTestId('settings-goal-lose-fat').click();
  expect(await energy()).toBeGreaterThanOrEqual(basalRate);
  // An exact value still goes below, and the screen says so.
  await page.getByTestId('target-fine').locator('summary').click();
  await page.getByTestId('settings-adjustment').fill('-600');
  await expect(page.getByTestId('goal-below-basal')).toBeVisible();
});

test('029/AC-062.1 only the missing height is asked, with its reason', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'onlyheight');
  await setProfile(request, a.token, { ...man, heightCm: null });
  await logWeight(request, a.token, 80);
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  const main = page.getByTestId('assessment-data');
  await expect(main.getByRole('spinbutton')).toHaveCount(1);
  await expect(page.locator('form').getByRole('spinbutton')).toHaveCount(1);
  await expect(page.locator('form').getByRole('slider')).toHaveCount(0);
  await expect(main).toContainText('gasto em repouso');
  await page.getByTestId('data-height').fill('180');
  await page.getByTestId('data-save').click();
  await expect(page.getByTestId('goal-energy')).toBeVisible();
});

test('029/AC-063.1 a goal saved today leaves the target of yesterday', async ({ page, request }) => {
  test.setTimeout(150_000);
  const a = await member(request, 'goalday');
  await setProfile(request, a.token, man);
  await logWeight(request, a.token, 80);
  const { today, target } = await readDay(request, a.token);
  const yesterday = shiftDay(today, -1);
  const client = await db();
  try {
    await client.query(
      'UPDATE recorded_targets SET effective_day = $2 WHERE account_id = $1',
      [await accountId(client, a.email), yesterday],
    );
  } finally {
    await client.end();
  }
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  await page.getByTestId('goal-control').fill('-300');
  await page.getByTestId('target-save').click();
  await expect(page.getByText('Meta salva')).toBeVisible();
  const kcal = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);
  await page.goto(`/nutricao?dia=${yesterday}&parte=dia`);
  await expect(page.getByTestId('nutrition-totals')).toContainText(`de ${kcal(target!.calories)} kcal`);
  await page.goto('/nutricao?parte=dia');
  await expect(page.getByTestId('nutrition-totals')).toContainText(`de ${kcal(target!.calories - 300)} kcal`);
});

test('AC-040.3 the same screen asks for the missing birth date, height, and weight, and then shows the target', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'missing');
  await setProfile(request, a.token, { biologicalSex: 'male' });
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao');
  await expect(page.getByTestId('nutrition-missing')).toContainText('data de nascimento, altura, peso');
  await expect(page.getByTestId('nutrition-basal')).toHaveCount(0);
  await page.getByTestId('data-birth').fill('1990-05-10');
  await page.getByTestId('data-height').fill('180');
  await page.getByTestId('data-weight').fill('80.5');
  await page.getByTestId('data-save').click();
  await expect(page.getByTestId('nutrition-basal')).toContainText('kcal');
  await expect(page.getByTestId('nutrition-missing')).toHaveCount(0);
  await expect(page.getByTestId('nutrition-weight-source')).toContainText('80,5 kg');
  // The profile holds the same data (decision 0012).
  await page.goto('/perfil');
  await expect(page.locator('#altura input')).toHaveValue('180');
});

test('AC-040.4 a measurement saved while the history still loads appears in it', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'early');
  await setProfile(request, a.token, man);
  await signInMemberUi(page, a.email);
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let first = true;
  await page.route(/\/v1\/app\/nutrition\/evolution/u, async (route) => {
    if (!first) {
      await route.continue();
      return;
    }
    first = false;
    const answer = await route.fetch();
    await held;
    // The screen may have given up on this answer already, which is the point.
    await route.fulfill({ response: answer }).catch(() => undefined);
  });
  await page.goto('/nutricao/avaliacao?parte=medidas');
  await page.getByTestId('measurement-waistCm').fill('85');
  await page.getByTestId('measurement-save').click();
  await expect.poll(async () => {
    const answer = await request.get(`${api}/v1/app/nutrition/evolution?days=7`, { headers: bearer(a.token) });
    return (await answer.json() as { measurements: unknown[] }).measurements.length;
  }).toBe(1);
  release();
  await expect(page.getByTestId(/^measurement-history-\d/u)).toContainText('Cintura 85,0 cm');
});

test('AC-040.4 the U.S. Navy method asks a man only for waist and neck, then shows its result and the history', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'tape');
  await setProfile(request, a.token, man);
  await logWeight(request, a.token, 80);
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao?parte=medidas');
  const guide = page.getByTestId('measurement-guide');
  await expect(guide.getByRole('spinbutton')).toHaveCount(2);
  await expect(page.getByTestId('measurement-hipCm')).toHaveCount(0);
  await page.getByTestId('measurement-waistCm').fill('85');
  await page.getByTestId('measurement-neckCm').fill('38');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByTestId('body-fat-us-navy')).toContainText('massa magra');
  const row = page.getByTestId(/^measurement-history-\d/u);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Cintura 85,0 cm · Pescoço 38,0 cm');
  await expect(row).toContainText('Marinha dos EUA');
  // 029/FR-005: the measurements of the save come back to what they were.
  await page.getByRole('button', { name: 'Desfazer' }).last().click();
  await expect(page.getByTestId('body-fat-us-navy')).toHaveCount(0);
  await expect(page.getByTestId('measurement-waistCm')).toHaveValue('');
  await page.getByTestId('measurement-waistCm').fill('85');
  await page.getByTestId('measurement-neckCm').fill('38');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByTestId('body-fat-us-navy')).toContainText('massa magra');

  // The other methods change the fields, and a saved value can be cleared.
  await guide.getByText('Dobras, 3 pontos').click();
  await expect(guide.getByRole('spinbutton')).toHaveCount(3);
  await guide.getByText('Percentual pronto').click();
  await page.getByTestId('measurement-manual').fill('18');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByTestId('body-fat-manual')).toContainText('18,0%');
  await page.getByTestId('measurement-manual').fill('');
  await page.getByTestId('measurement-save').click();
  await expect(page.getByTestId('body-fat-manual')).toHaveCount(0);
  await expect(page.getByTestId('body-fat-us-navy')).toBeVisible();
});

test('AC-040.4 a method that depends on the sex asks for it instead of guessing', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'nosex');
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/avaliacao?parte=medidas');
  await expect(page.getByTestId('measurement-guide')).toContainText('Informe o sexo biológico');
  await page.getByText('Só circunferências').click();
  await expect(page.getByTestId('measurement-hipCm')).toBeVisible();
});

test('AC-040.5 the older addresses open the matching part', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'oldlinks');
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao/meta');
  await expect(page).toHaveURL(/\/nutricao\/avaliacao$/u);
  await expect(page.getByTestId('target-form')).toBeVisible();
  await page.goto('/nutricao/ajustes');
  await expect(page.getByTestId('target-form')).toBeVisible();
  await page.goto('/nutricao/medidas');
  await expect(page).toHaveURL(/parte=medidas$/u);
  await expect(page.getByTestId('measurement-guide')).toBeVisible();
});

test.describe('phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('NFR-002 every part of Minha meta, and Medidas, fits a phone', async ({ page, request }) => {
    test.setTimeout(120_000);
    const a = await member(request, 'fitphone');
    await setProfile(request, a.token, man);
    await logWeight(request, a.token, 80);
    await signInMemberUi(page, a.email);
    await ['', '?parte=medidas', '?parte=ficha'].reduce(async (previous, part) => {
      await previous;
      await page.goto(`/nutricao/avaliacao${part}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(part === '?parte=medidas' ? 'Medidas' : 'Minha meta');
      await expect(page.locator('form').first()).toBeVisible();
      const wider = await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth));
      expect(wider).toBe(0);
    }, Promise.resolve());
  });
});
