import { expect, test, type Page } from '@playwright/test';
import {
  api, bearer, db, member, resetAttempts, signInMemberUi,
} from './nutrition-support';
import choose from './choice';

// 014/T-024 and T-025: how each day went and the reminders, through the real screen, API, and
// Postgres. The push itself is proven in device-alerts.spec.ts.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

const shift = (day: string, days: number): string => (
  new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
);

const card = (page: Page) => page.getByTestId('check-in');

const answer = async (page: Page, scale: string, level: string) => {
  // The input is visually hidden inside its label, so the label takes the pointer.
  await page.getByTestId(`check-in-${scale}`).locator('label', { has: page.getByRole('radio', { name: level, exact: true }) }).click();
};

test('AC-060.1 AC-060.3 a day is recorded, kept sealed, and emptied', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'checkin');
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao?parte=dia');
  await page.getByTestId('check-in-open').click();
  await answer(page, 'hunger', 'Bastante');
  await answer(page, 'energy', 'Baixa');
  // The arrow keys walk the scale, as in any group of radios.
  await page.getByTestId('check-in-energy').getByRole('radio', { name: 'Baixa' }).press('ArrowRight');
  await answer(page, 'digestion', 'Boa');
  await page.getByTestId('check-in-sleep').fill('7.5');
  await page.getByTestId('check-in-note').fill('Viagem de trabalho');
  await page.getByTestId('check-in-save').click();
  await expect(card(page)).toContainText('Viagem de trabalho');

  await page.reload();
  await expect(card(page)).toContainText('Bastante (4 de 5)');
  await expect(card(page)).toContainText('Normal (3 de 5)');
  await expect(card(page)).toContainText('Boa (4 de 5)');
  await expect(card(page)).toContainText('7,5 h');
  await expect(card(page)).toContainText('Viagem de trabalho');

  const client = await db();
  const rows = async () => (await client.query<{ answers_sealed: string }>(
    `SELECT answers_sealed FROM day_check_ins
      WHERE account_id = (SELECT id FROM accounts WHERE email = $1)`,
    [a.email],
  )).rows;
  try {
    const stored = await rows();
    expect(stored).toHaveLength(1);
    expect(stored[0]!.answers_sealed).not.toContain('Viagem');

    await page.getByTestId('check-in-open').click();
    await page.getByRole('button', { name: 'Limpar Fome' }).click();
    await page.getByRole('button', { name: 'Limpar Disposição' }).click();
    await page.getByRole('button', { name: 'Limpar Digestão' }).click();
    await page.getByTestId('check-in-sleep').fill('');
    await page.getByTestId('check-in-note').fill('');
    await page.getByTestId('check-in-save').click();
    await expect(page.getByTestId('check-in-open')).toHaveText('Responder');
    expect(await rows()).toHaveLength(0);
  } finally {
    await client.end();
  }
});

test('AC-060.2 AC-060.4 a past day is recorded alone and shown in Evolução', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'checkin-past');
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao?parte=dia');
  const today = await page.getByTestId('day-pick').getAttribute('max') ?? '';
  const yesterday = shift(today, -1);
  await page.getByTestId('day-previous').click();
  await expect(page).toHaveURL(new RegExp(`dia=${yesterday}`, 'u'));
  await expect(page.getByTestId('day-pick')).toHaveValue(`${yesterday.slice(8, 10)}/${yesterday.slice(5, 7)}/${yesterday.slice(0, 4)}`);
  await page.getByTestId('check-in-open').click();
  await answer(page, 'hunger', 'Pouca');
  await page.getByTestId('check-in-note').fill('Dormi no ônibus');
  await page.getByTestId('check-in-save').click();
  await expect(card(page)).toContainText('Pouca (2 de 5)');
  await page.getByTestId('day-today').click();
  await expect(page.getByTestId('check-in-open')).toHaveText('Responder');

  const future = await request.put(`${api}/v1/app/nutrition/check-ins`, {
    headers: bearer(a.token),
    data: {
      localDay: shift(today, 1), hunger: 3, energy: null, digestion: null, sleepHours: null, note: '',
    },
  });
  expect(future.status()).toBe(400);

  await page.goto(`/nutricao/evolucao?dias=7&dia=${yesterday}`);
  const chosen = page.getByTestId('evolution-check-in');
  await expect(chosen).toContainText('Pouca (2 de 5)');
  await expect(chosen).toContainText('Dormi no ônibus');
  await page.getByRole('button', { name: 'Próximo dia na linha do tempo' }).click();
  await expect(chosen).toContainText('Sem resposta neste dia.');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByTestId('evolution-report')).toContainText('Dormi no ônibus');
});

test('AC-061.1 AC-062.1 reminders start off, are kept, exported, and deleted', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'reminders-ui');
  await signInMemberUi(page, a.email);
  await page.goto('/nutricao?parte=dia');
  await page.getByTestId('reminders-link').click();
  await expect(page).toHaveURL(/\/alertas#refeicoes-e-agua$/u);
  await expect(page.getByTestId('reminders-meals')).not.toBeChecked();
  await expect(page.getByTestId('reminders-water')).not.toBeChecked();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  await page.getByTestId('reminders-meals').check();
  await page.getByTestId('reminder-breakfast').fill('');
  await page.getByTestId('reminder-lunch').fill('');
  await page.getByTestId('reminder-dinner').fill('');
  await page.getByTestId('reminders-save').click();
  await expect(page.getByText('Escolha o horário de pelo menos uma refeição.')).toBeVisible();
  await page.getByTestId('reminder-lunch').fill('12:15');
  await page.getByTestId('reminders-water').check();
  await page.getByTestId('reminder-water-start').fill('20:00');
  await page.getByTestId('reminders-save').click();
  await expect(page.getByText('O fim da água precisa ser depois do início, no mesmo dia.')).toBeVisible();
  await page.getByTestId('reminder-water-start').fill('08:00');
  await choose(page.getByTestId('reminder-water-every'), '90');
  await page.getByTestId('reminders-save').click();
  await expect(page.getByTestId('reminders-notice')).toHaveText('Lembretes salvos.');

  await page.reload();
  await expect(page.getByTestId('reminders-meals')).toBeChecked();
  await expect(page.getByTestId('reminder-lunch')).toHaveValue('12:15');
  await expect(page.getByTestId('reminder-breakfast')).toHaveValue('');
  await expect(page.getByTestId('reminder-water-start')).toHaveValue('08:00');
  await expect(page.getByTestId('reminder-water-every')).toHaveValue('1 h 30');
  // The dose alerts have their own switch.
  await expect(page.getByTestId('alerts-enabled')).not.toBeChecked();

  const headers = bearer(a.token);
  const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const saved = await request.put(`${api}/v1/app/nutrition/check-ins`, {
    headers,
    data: {
      localDay: day, hunger: 3, energy: 4, digestion: null, sleepHours: 8, note: 'Tudo certo',
    },
  });
  expect(saved.status()).toBe(204);
  const read = async () => (await request.get(`${api}/v1/app/nutrition/export`, { headers })).json();
  expect(await read()).toMatchObject({
    checkIns: [{ localDay: day, note: 'Tudo certo' }],
    reminders: { meals: { enabled: true }, water: { everyMinutes: 90 } },
  });
  expect((await request.delete(`${api}/v1/app/nutrition/data`, { headers })).status()).toBe(204);
  expect(await read()).toMatchObject({ checkIns: [], reminders: null });
});
