import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { api, publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 001/FR-038 (XNU-177): the routine windows group the doses of the day, a whole window is
// confirmed or rejected at once, and assume mode closes a dose at the window end instead of
// the end of the day. Real screens, real API, real Postgres.

const addLiquid = async (page: Page, productName: string, batch: string) => {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: productName });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill(batch);
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
};

const openItem = async (page: Page, productName: string) => {
  const item = page.getByTestId('inventory-row').filter({ hasText: productName });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();
};

const setTimes = async (
  page: Page,
  productName: string,
  first: string,
  second: string | null = null,
) => {
  const protocol = page.getByTestId('protocol-row').filter({ hasText: productName });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill(first);
  if (second !== null) {
    await editor.getByLabel('Segundo horário').fill(second);
  }
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
};

test('AC-038.1 the doses group under their window and one click confirms the whole window', async ({ page, request }) => {
  test.setTimeout(180_000);
  const first = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const second = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, first.name, 'L-1');
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  await openItem(page, first.name);
  await addLiquid(page, second.name, 'L-2');
  await openItem(page, second.name);

  // Three morning doses: two of one protocol, one of another (08:00, 09:00, 10:00).
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await setTimes(page, first.name, '08:00', '09:00');
  await setTimes(page, second.name, '10:00');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const morning = page.getByTestId('window-section').filter({ hasText: 'Manhã' });
  await expect(morning.getByRole('heading', { name: 'Manhã' })).toBeVisible();
  await expect(morning).toContainText('00:00–12:00');
  await expect(morning.getByTestId('dose-row')).toHaveCount(3);

  await morning.getByRole('button', { name: 'Confirmar janela Manhã' }).click();
  await expect(page.getByRole('status')).toHaveText('Janela Manhã: 3 doses confirmadas.');
  await expect(morning.getByText('Feita')).toHaveCount(3);
  // Nothing pending in the window: the batch buttons leave.
  await expect(morning.getByRole('button', { name: 'Confirmar janela Manhã' })).toHaveCount(0);
  await page.reload();
  await expect(morning.getByText('Feita')).toHaveCount(3);
});

// AC-038.2 determinism: the close compares the window end with the group's local time as
// HH:MM text, so a test that rolls the window end to "one minute ago" breaks when the local
// day flips between the SQL edit and the read ("23:58" <= "00:00" is false). Pinning the
// group to a zone whose local time is mid-day right now makes a day flip impossible for the
// next hours, whatever the wall clock says. Fixed-offset zones without DST, one per offset.
const MIDDAY_ZONES: Record<number, string> = {
  '-11': 'Pacific/Pago_Pago',
  '-10': 'Pacific/Honolulu',
  '-9': 'Pacific/Gambier',
  '-8': 'Pacific/Pitcairn',
  '-7': 'America/Phoenix',
  '-6': 'America/Belize',
  '-5': 'America/Panama',
  '-4': 'America/Caracas',
  '-3': 'America/Sao_Paulo',
  '-2': 'America/Noronha',
  '-1': 'Atlantic/Cape_Verde',
  0: 'Africa/Abidjan',
  1: 'Africa/Lagos',
  2: 'Africa/Johannesburg',
  3: 'Asia/Riyadh',
  4: 'Asia/Dubai',
  5: 'Asia/Karachi',
  6: 'Asia/Dhaka',
  7: 'Asia/Bangkok',
  8: 'Asia/Shanghai',
  9: 'Asia/Tokyo',
  10: 'Pacific/Guam',
  11: 'Pacific/Noumea',
  12: 'Pacific/Tarawa',
  13: 'Pacific/Tongatapu',
  14: 'Pacific/Kiritimati',
};

const middayZone = (): string => {
  let offset = (12 - new Date().getUTCHours() + 24) % 24;
  if (offset > 14) offset -= 24;
  return MIDDAY_ZONES[offset] as string;
};

test('AC-038.2 assume mode closes the dose at the window end, not at the end of the day', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const email = await signUpCustomer(page, request);

  const zone = middayZone();
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await page.getByRole('radio', { name: /Assumir como feita/u }).check();
  await choose(page.getByLabel('Fuso horário'), zone);
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name, 'L-1');
  await openItem(page, product.name);
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await setTimes(page, product.name, '08:00', '23:59');

  // The morning dose is moved to two minutes ago and its window ends one minute ago, so it is
  // due and its window has already ended; the night dose stays in a window that ends 24:00.
  // Times are written in the group's zone (see middayZone): the group reads mid-day, so its
  // local day cannot flip between the edit and the read.
  const local = (deltaMinutes: number) => new Date(Date.now() + deltaMinutes * 60_000)
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone });
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `UPDATE protocols SET first_time = $1
       WHERE group_id = (SELECT group_id FROM accounts WHERE email = $2)`,
      [local(-2), email],
    );
    await owner.query(
      `UPDATE routine_windows SET ends_at = $1
       WHERE name = 'Manhã'
         AND group_id = (SELECT group_id FROM accounts WHERE email = $2)`,
      [local(-1), email],
    );
  } finally {
    await owner.end();
  }

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const morning = page.getByTestId('window-section').filter({ hasText: 'Manhã' });
  // Assume mode closed the dose at the end of its window (AC-038.2): it reads as assumed,
  // and undo remains possible.
  await expect(morning.getByText('Assumida')).toBeVisible();
  const night = page.getByTestId('window-section').filter({ hasText: 'Noite' });
  await expect(night.getByText('Pendente')).toBeVisible();
});

test('AC-038.3 a member window override regroups the doses of Today', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const email = await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name, 'L-1');
  await openItem(page, product.name);
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await setTimes(page, product.name, '08:00');

  // The member saves their own window set through the real API (AC-038.3): it replaces the
  // group's windows for that member, and Today regroups by it.
  const signed = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password: 'uma frase longa e segura' },
  });
  const { accessToken } = await signed.json() as { accessToken: string };
  const saved = await request.put(`${api}/v1/app/windows`, {
    headers: { authorization: `Bearer ${accessToken}` },
    data: { windows: [{ name: 'Cedinho', startsAt: '06:00', endsAt: '11:00' }] },
  });
  expect(saved.status()).toBe(200);

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const own = page.getByTestId('window-section').filter({ hasText: 'Cedinho' });
  await expect(own.getByRole('heading', { name: 'Cedinho' })).toBeVisible();
  await expect(own).toContainText('06:00–11:00');
  await expect(own.getByTestId('dose-row')).toHaveCount(1);
  await expect(page.getByTestId('window-section').filter({ hasText: 'Manhã' })).toHaveCount(0);
});
