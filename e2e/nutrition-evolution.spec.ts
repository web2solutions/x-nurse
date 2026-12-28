import { readFile } from 'node:fs/promises';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  accountId, api, bearer, db, logInto, member, openNutrition, readDay, resetAttempts, seedFoods,
  setProfile, shiftDay, signInMemberUi, type Member,
} from './nutrition-support';

// Spec 014, delivery 1, Evolução. Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const profile = {
  biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 180, activity: 'moderate',
} as const;

const whole = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);

async function openEvolution(page: Page, email: string): Promise<void> {
  await signInMemberUi(page, email);
  await openNutrition(page);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await expect(page.getByTestId('chosen-day')).toBeVisible();
}

/** Runs the steps one after another: the writes of one member keep their order. */
const each = <T>(items: readonly T[], step: (item: T) => Promise<unknown>): Promise<unknown> => (
  items.reduce<Promise<unknown>>(async (previous, item) => {
    await previous;
    return step(item);
  }, Promise.resolve())
);

/** The books of 012 write by member id, which the list names. */
async function books(request: APIRequestContext, token: string) {
  const headers = bearer(token);
  const list = await request.get(`${api}/v1/app/progress`, { headers });
  const { memberId } = await list.json() as { memberId: string };
  return {
    weigh: async (day: string, weightKg: number) => {
      const res = await request.put(`${api}/v1/app/progress/${day}`, { headers, data: { memberId, weightKg, note: null } });
      expect(res.ok()).toBe(true);
    },
    photograph: async (day: string, angle: string) => {
      const dataBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
      const res = await request.post(`${api}/v1/app/progress/${day}/photos`, {
        headers, data: { memberId, angle, file: { contentType: 'image/png', dataBase64 } },
      });
      expect(res.ok()).toBe(true);
    },
    examine: async (
      collectedOn: string,
      values: readonly (readonly [string, string, string])[],
    ) => {
      const res = await request.post(`${api}/v1/app/exams`, {
        headers,
        data: {
          memberId,
          collectedOn,
          source: 'typed',
          values: values.map(([analyte, value, unit]) => ({ analyte, value, unit })),
        },
      });
      expect(res.ok()).toBe(true);
    },
  };
}

async function backdateTarget(a: Member, day: string): Promise<void> {
  const client = await db();
  try {
    await client.query(
      'UPDATE recorded_targets SET effective_day = $2 WHERE account_id = $1',
      [await accountId(client, a.email), day],
    );
  } finally {
    await client.end();
  }
}

test('AC-020.1 AC-028.1 AC-029.1 both means equal the logged days of each range', async ({ page, request }) => {
  test.setTimeout(180_000);
  const [foodId] = await seedFoods([{
    namePt: 'Arroz evo e2e',
    nutrients: {
      calories: 100, protein: 10, carbohydrate: 20, fat: 1,
    },
  }]);
  const a = await member(request, 'evo-mean');
  const { today } = await readDay(request, a.token);
  // Two finished days in the last 7, with gaps, today still open, and two in the 7 before.
  const logged = [[0, 1000], [2, 2000], [5, 1500], [8, 700], [12, 900]] as const;
  await each(logged, async ([back, grams]) => {
    expect(await logInto(request, a.token, shiftDay(today, -back), 'lunch', [{ foodId: foodId!, grams }])).toBe(201);
  });
  await openEvolution(page, a.email);
  await page.getByText('7 dias', { exact: true }).click();
  await page.getByTestId('compare').check();
  await expect(page.getByTestId('tile-energy')).toContainText('1.750 kcal');
  await expect(page.getByTestId('tile-energy')).toContainText('média de 2 de 6 dias');
  await expect(page.getByTestId('tile-energy-before')).toContainText('800 kcal');

  // A day with no entry is a gap in the numbers, not a zero.
  await page.getByRole('tab', { name: 'Meta' }).click();
  await page.getByTestId('intake-table').getByText('Ver em tabela').click();
  const rows = page.getByTestId('intake-table').locator('tbody tr');
  await expect(rows).toHaveCount(7);
  await expect(rows.filter({ hasText: 'sem registro' })).toHaveCount(4);

  const [file] = await Promise.all([
    page.waitForEvent('download'), page.getByTestId('evolution-csv').click(),
  ]);
  expect(file.suggestedFilename()).toBe(`evolucao-${shiftDay(today, -6)}-${today}.csv`);
  const lines = (await readFile(await file.path(), 'utf8')).replace('﻿', '').trim().split('\r\n');
  expect(lines).toEqual([
    'dia;energia_kcal;proteina_g;carboidrato_g;gordura_g;meta_kcal;agua_ml;peso_kg',
    `${shiftDay(today, -5)};1500;150;300;15;;;`,
    `${shiftDay(today, -2)};2000;200;400;20;;;`,
    `${today};1000;100;200;10;;;`,
  ]);

  // A chosen range survives a reload, and a range over a year says why it was not applied.
  await page.getByText('Datas', { exact: true }).click();
  await page.getByTestId('range-from').fill(shiftDay(today, -400));
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await expect(page.getByTestId('range-form').getByRole('alert')).toHaveText('Escolha até 365 dias.');
  await page.getByTestId('range-from').fill(shiftDay(today, -12));
  await page.getByTestId('range-to').fill(shiftDay(today, -8));
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await expect(page.getByTestId('tile-energy')).toContainText('média de 2 de 5 dias');
  await page.reload();
  await expect(page.getByTestId('tile-energy')).toContainText('média de 2 de 5 dias');
});

test('AC-021.1 AC-022.1 AC-025.1 one day runs through every part', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'evo-day');
  const { today } = await readDay(request, a.token);
  const book = await books(request, a.token);
  await each([[20, 82.4], [10, 81.1], [0, 80.2]] as const, ([back, kg]) => (
    book.weigh(shiftDay(today, -back), kg)
  ));
  await book.photograph(shiftDay(today, -20), 'front');
  await book.photograph(today, 'front');
  await book.examine(shiftDay(today, -15), [['Glicose', '95', 'mg/dL'], ['Glicose', '5,3', 'mmol/L']]);
  await book.examine(shiftDay(today, -1), [['glicose', '90', 'mg/dL'], ['PCR', '< 0,5', 'mg/L']]);

  await openEvolution(page, a.email);
  const photos = page.getByTestId('evolution-photos').locator('figure');
  await expect(photos).toHaveCount(2);
  await expect(photos.nth(0)).toContainText('82,4 kg');
  await expect(photos.nth(1)).toContainText('80,2 kg');

  // The keyboard moves the one chosen day, and each part follows it.
  const timeline = page.getByTestId('timeline');
  await timeline.focus();
  await page.keyboard.press('ArrowLeft');
  const yesterday = shiftDay(today, -1);
  await expect(page.getByTestId('chosen-day')).toHaveAttribute('data-day', yesterday);
  await expect(timeline).toHaveAttribute('aria-valuetext', /81,1 kg/u);
  await expect(photos).toHaveCount(1);
  const named = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
  }).format(new Date(`${yesterday}T00:00:00Z`));
  await each(['Corpo', 'Meta', 'Qualidade da dieta', 'Exames'], async (name) => {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByTestId('part-day').first()).toHaveText(named);
  });

  // Two units of one analyte are two series, and a text result keeps its text.
  const series = page.getByTestId('lab-series');
  await expect(series).toHaveCount(3);
  await expect(series.filter({ hasText: 'mg/dL' })).toContainText('90 mg/dL');
  await expect(series.filter({ hasText: 'mmol/L' })).toContainText('5,3 mmol/L');
  await expect(series.filter({ hasText: 'PCR' })).toContainText('< 0,5 mg/L');
  await timeline.focus();
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await expect(series.filter({ hasText: 'mg/dL' })).toContainText('95 mg/dL');

  // Home stops at the first day of the range.
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('chosen-day')).toHaveAttribute('data-day', shiftDay(today, -29));
  await page.getByTestId('open-day').click();
  await expect(page).toHaveURL(new RegExp(`/nutricao\\?dia=${shiftDay(today, -29)}$`, 'u'));
});

test('AC-023.1 AC-024.1 AC-027.1 target, coverage, and what the expenditure still needs', async ({ page, request }) => {
  test.setTimeout(180_000);
  const nutrients = {
    calories: 100, protein: 10, carbohydrate: 10, fat: 2,
  };
  const [withIron, without] = await seedFoods([
    { namePt: 'Com ferro e2e', category: 'Grãos', nutrients: { ...nutrients, iron: 1 } },
    { namePt: 'Sem ferro e2e', category: 'Frutas', nutrients: { ...nutrients, zinc: 1 } },
  ]);
  const a = await member(request, 'evo-target');
  await setProfile(request, a.token, profile);
  const { today } = await readDay(request, a.token);
  const book = await books(request, a.token);
  await book.weigh(shiftDay(today, -28), 81);
  await book.weigh(today, 80);
  const { target } = await readDay(request, a.token);
  await backdateTarget(a, shiftDay(today, -20));
  const grams = (share: number) => Math.round(target!.calories * share);
  // 95% and 130% of the target, then eight small entries: seven of ten foods have iron.
  expect(await logInto(request, a.token, shiftDay(today, -1), 'lunch', [{ foodId: withIron!, grams: grams(0.95) }])).toBe(201);
  expect(await logInto(request, a.token, shiftDay(today, -2), 'lunch', [{ foodId: withIron!, grams: grams(1.3) }])).toBe(201);
  await each([3, 4, 5, 6, 7], (back) => logInto(request, a.token, shiftDay(today, -back), 'dinner', [{ foodId: withIron!, grams: 50 }]));
  await each([8, 9, 10], (back) => logInto(request, a.token, shiftDay(today, -back), 'dinner', [{ foodId: without!, grams: 50 }]));

  await openEvolution(page, a.email);
  await expect(page.getByTestId('tile-inside')).toContainText('1 de 10');
  const spending = page.getByTestId('evolution-expenditure');
  await expect(spending).toContainText('Falta registrar 4 dias.');
  await expect(spending).not.toContainText('kcal por dia');

  await page.getByRole('tab', { name: 'Meta' }).click();
  await expect(page.getByTestId('days-inside')).toContainText('1');
  await expect(page.getByTestId('days-outside')).toContainText('9');
  await page.getByRole('tab', { name: 'Qualidade da dieta' }).click();
  const iron = page.getByTestId('nutrient-iron');
  await expect(iron).toContainText('7 de 10 alimentos com o dado');
  await expect(iron).toContainText('de 8,0 mg');
  await expect(page.getByTestId('evolution-nutrients')).toContainText('Health Canada');
  // Too few foods carry the value of zinc, so it has no comparison.
  const zinc = page.getByTestId('nutrient-zinc');
  await expect(zinc).toContainText('3 de 10 alimentos com o dado');
  await expect(zinc).toContainText('Poucos dados para comparar');
  await expect(zinc).not.toContainText('% da referência');
  await expect(page.getByTestId('evolution-variety')).toContainText('2 alimentos diferentes em 10 registros');

  // Day 14 completes the calculation.
  await each([11, 12, 13, 14], (back) => logInto(request, a.token, shiftDay(today, -back), 'dinner', [{ foodId: without!, grams: 50 }]));
  await page.reload();
  const mean = (grams(0.95) + grams(1.3) + 12 * 50) / 14;
  await expect(spending).toContainText(`${whole(Math.round(Math.round(mean) + 7700 / 28))} kcal por dia`);
});

test('029/AC-050.1 029/AC-050.2 the first sentence says the change and the distance, or what is missing', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'evo-answer');
  const { today } = await readDay(request, a.token);
  const book = await books(request, a.token);
  await openEvolution(page, a.email);
  const answer = page.getByTestId('result-answer');
  await expect(answer).toContainText('Nenhum peso neste período.');
  // Nothing recorded: no wall of empty numbers.
  await expect(page.getByTestId(/^tile-/u)).toHaveCount(0);
  await expect(page.getByTestId('evolution-body-empty')).toBeVisible();

  await book.weigh(shiftDay(today, -20), 65.6);
  await page.reload();
  await expect(answer).toContainText('Um peso neste período: 65,6 kg');
  await expect(answer).not.toContainText(/caiu|subiu|igual/u);
  await page.getByTestId('result-weight').fill('63.9');
  await page.getByTestId('result-weight-save').click();
  await expect(answer).toContainText('Seu peso caiu 1,7 kg em 20 dias.');
  await expect(answer).toContainText('Defina um peso-alvo');

  await page.getByTestId('weight-goal-open').click();
  await page.getByTestId('weight-goal').fill('62');
  await page.getByTestId('weight-goal-save').click();
  await expect(answer).toContainText('Faltam 1,9 kg para o peso-alvo de 62,0 kg.');
  await expect(page.getByTestId('result-way')).toBeVisible();
});

test('029/AC-051.1 a day chosen in the calendar is the day of the weight line and of every part', async ({ page, request }) => {
  test.setTimeout(180_000);
  const [foodId] = await seedFoods([{
    namePt: 'Aveia dia e2e',
    nutrients: {
      calories: 100, protein: 10, carbohydrate: 20, fat: 1,
    },
  }]);
  const a = await member(request, 'evo-calendar');
  const { today } = await readDay(request, a.token);
  const day = shiftDay(today, -3);
  const book = await books(request, a.token);
  await book.weigh(shiftDay(today, -9), 82);
  await book.weigh(day, 81);
  await book.weigh(today, 80);
  await logInto(request, a.token, day, 'lunch', [{ foodId: foodId!, grams: 640 }]);
  await openEvolution(page, a.email);
  await page.getByRole('tab', { name: 'Meta' }).click();
  await page.getByTestId(`calendar-${day}`).click();
  const chosen = page.getByTestId('chosen-day');
  await expect(chosen).toHaveAttribute('data-day', day);
  await expect(page.getByTestId('timeline')).toHaveAttribute('aria-valuetext', /81,0 kg, 640 kcal/u);
  await each(['Corpo', 'Meta', 'Qualidade da dieta', 'Exames'], async (name) => {
    await page.getByRole('tab', { name }).click();
    await expect(chosen).toContainText('81,0 kg');
    await expect(chosen).toContainText('640 kcal');
  });
});

test('029/AC-052.1 today, still open, is not part of the mean', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{
    namePt: 'Pão hoje e2e',
    nutrients: {
      calories: 100, protein: 10, carbohydrate: 20, fat: 1,
    },
  }]);
  const a = await member(request, 'evo-open');
  const { today } = await readDay(request, a.token);
  await logInto(request, a.token, shiftDay(today, -1), 'lunch', [{ foodId: foodId!, grams: 1800 }]);
  await logInto(request, a.token, today, 'breakfast', [{ foodId: foodId!, grams: 200 }]);
  await openEvolution(page, a.email);
  await expect(page.getByTestId('tile-energy')).toContainText('1.800 kcal');
  await expect(page.getByTestId('tile-energy')).toContainText('média de 1 de 29 dias');
  await expect(page.getByTestId('chosen-day')).toContainText('200 kcal');
  // Its meal is not in the usual pattern either.
  await page.getByRole('tab', { name: 'Meta' }).click();
  await expect(page.getByTestId('evolution-pattern')).toContainText('Almoço');
  await expect(page.getByTestId('evolution-pattern')).not.toContainText('Café da manhã');
});

test('029/AC-053.1 a measurement is chosen by keyboard or on the body, with its change', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'evo-measure');
  const { today } = await readDay(request, a.token);
  const client = await db();
  try {
    const save = async (values: Record<string, number>) => {
      const res = await request.put(`${api}/v1/app/nutrition/measurements`, { headers: bearer(a.token), data: { values } });
      expect(res.ok()).toBe(true);
    };
    await save({ waistCm: 86, neckCm: 38 });
    // The API writes today's row only, so the first record becomes one of ten days ago.
    const id = await accountId(client, a.email);
    await client.query('UPDATE measurements SET local_day = $2 WHERE account_id = $1', [id, shiftDay(today, -10)]);
    await save({ waistCm: 84, neckCm: 38.5 });
  } finally {
    await client.end();
  }
  await openEvolution(page, a.email);
  const chosen = page.getByTestId('measure-chosen');
  await page.getByTestId('measure-waistCm').focus();
  await page.keyboard.press('ArrowDown');
  await expect(chosen).not.toContainText('Cintura');
  await page.keyboard.press('ArrowUp');
  await expect(chosen).toContainText('Cintura');
  await expect(chosen).toContainText('84,0 cm');
  await expect(chosen).toContainText('−2,0 cm desde');
  await page.getByTestId('figure-neckCm').locator('text').click();
  await expect(chosen).toContainText('Pescoço');
  await expect(chosen).toContainText('+0,5 cm desde');
});

test('029/AC-054.1 each other part of Resultado is one step away', async ({ page, request }) => {
  test.setTimeout(120_000);
  const [foodId] = await seedFoods([{
    namePt: 'Milho passo e2e',
    nutrients: {
      calories: 100, protein: 10, carbohydrate: 20, fat: 1,
    },
  }]);
  const a = await member(request, 'evo-steps');
  const { today } = await readDay(request, a.token);
  await logInto(request, a.token, shiftDay(today, -1), 'lunch', [{ foodId: foodId!, grams: 100 }]);
  const book = await books(request, a.token);
  await book.weigh(today, 80);
  await book.photograph(today, 'front');
  await page.setViewportSize({ width: 375, height: 812 });
  await openEvolution(page, a.email);
  await expect(page.getByTestId('evolution-photos').locator('figure')).toHaveCount(1);
  await expect(page.getByTestId('evolution-print')).toBeEnabled();
  await expect(page.getByTestId('evolution-csv')).toBeEnabled();
  await page.getByRole('tab', { name: 'Qualidade da dieta' }).click();
  await expect(page.getByTestId('evolution-nutrients')).toBeVisible();
  await page.getByRole('tab', { name: 'Exames' }).click();
  await expect(page.getByText('sem interpretação')).toBeVisible();
  await page.getByRole('tab', { name: 'Marcas' }).click();
  await expect(page.getByTestId('evolution-marks').first()).toBeVisible();
});

test('AC-026.1 marks and the target weight are written, shown, and removed', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'evo-marks');
  const { today } = await readDay(request, a.token);
  const book = await books(request, a.token);
  await book.weigh(shiftDay(today, -9), 82);
  await book.weigh(today, 80);
  await openEvolution(page, a.email);
  await page.getByTestId('timeline').focus();
  await page.keyboard.press('ArrowLeft');
  await page.getByTestId('mark-text').fill('Viagem de trabalho');
  await page.getByTestId('mark-save').click();
  const note = page.getByTestId('mark-note');
  await expect(note).toContainText('Viagem de trabalho');
  await expect(page.getByTestId('chosen-day')).toContainText('Viagem de trabalho');

  await page.getByTestId('weight-goal-open').click();
  await page.getByTestId('weight-goal').fill('80');
  await page.getByTestId('weight-goal-save').click();
  await expect(page.getByTestId('weight-goal-value')).toHaveText('80,0 kg');
  await expect(page.getByTestId('mark-weight-goal')).toContainText('Peso-alvo atingido: 80,0 kg');

  await page.reload();
  await expect(note).toContainText('Viagem de trabalho');
  // The report carries the marks and leaves the controls out of the paper.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('evolution-report')).toBeVisible();
  await expect(page.getByTestId('evolution-report')).toContainText('Viagem de trabalho');
  await expect(page.getByTestId('timeline')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await page.getByRole('button', { name: 'Excluir marco Viagem de trabalho' }).click();
  await expect(note).toHaveCount(0);
  // 029/FR-005: a removed mark comes back, on its day.
  await page.getByRole('button', { name: 'Desfazer' }).last().click();
  await expect(note).toContainText('Viagem de trabalho');
  await page.getByRole('button', { name: 'Excluir marco Viagem de trabalho' }).click();
  await expect(note).toHaveCount(0);
  await page.getByTestId('weight-goal-clear').click();
  await expect(page.getByTestId('weight-goal-value')).toHaveCount(0);

  // Another account reads nothing of it.
  const other = await member(request, 'evo-other');
  const res = await request.get(`${api}/v1/app/nutrition/evolution?days=30`, { headers: bearer(other.token) });
  expect(await res.json()).toMatchObject({ marks: [], weights: [], weightGoal: null });
});

test('NFR-002 Evolução passes WCAG AA and fits a phone, empty or filled', async ({ page, request }) => {
  test.setTimeout(180_000);
  const a = await member(request, 'evo-a11y');
  const { today } = await readDay(request, a.token);
  const scan = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  };
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInMemberUi(page, a.email);
  await page.getByTestId('today-nutrition').getByRole('link', { name: 'Resultado' }).click();
  await expect(page.getByTestId('chosen-day')).toBeVisible();
  await expect(page.getByText('Nenhum peso neste período.')).toBeVisible();
  await scan();

  const book = await books(request, a.token);
  await book.weigh(shiftDay(today, -9), 82);
  await page.reload();
  // One weight is a weight, and the tile says what a second one brings.
  await expect(page.getByTestId('tile-weight')).toContainText('82,0 kg');
  await expect(page.getByTestId('tile-weight')).toContainText('Mais um peso mostra a mudança');
  await book.weigh(today, 80);
  await book.examine(today, [['Glicose', '95', 'mg/dL']]);
  await page.reload();
  await expect(page.getByTestId('tile-weight')).toContainText('80,0 kg');
  // 030/T-003 AC-005.1: the trend and its key share a distinct non-color cue.
  await page.getByRole('button', { name: /^(Appearance|Aparência)$/u }).click();
  await page.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u }).selectOption('light');
  await page.keyboard.press('Escape');
  const trend = page.getByTestId('timeline').locator('path[stroke-dasharray="8 3"]');
  await expect(trend).toHaveCount(1);
  const key = page.getByRole('listitem').filter({ hasText: 'Média de 7 dias' });
  await expect(key.locator('path[stroke-dasharray="8 3"]')).toHaveCount(1);
  await each(['Corpo', 'Meta', 'Qualidade da dieta', 'Exames'], async (name) => {
    await page.getByRole('tab', { name }).click();
    await scan();
    const beyond = await page.evaluate(() => (
      document.documentElement.scrollWidth - window.innerWidth
    ));
    expect(beyond).toBeLessThanOrEqual(0);
  });
});
