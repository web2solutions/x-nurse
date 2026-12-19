import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  localDayIn, member, seedFood,
} from './nutrition-support';
import {
  api, bearer, db, jobSecret,
} from './training-support';
import { pushOrigin, pushSubscription, startPushStub } from './push-support';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// XNU-62: the group feed (001/FR-025, AC-025.1) and the device alerts (001/FR-047, AC-047.1;
// 002/FR-011). Real screens, real API, real Postgres; the push endpoint is a real HTTPS server
// in this process, with the self-signed certificate the API trusts through NODE_EXTRA_CA_CERTS
// (playwright.config.ts), so the web-push round-trip — VAPID signature, payload encryption,
// TLS — is real end to end. The payload never names substance, dose, or member.

const zone = 'America/Sao_Paulo';

const timeIn = (timeZone: string, at: Date): string => new Intl.DateTimeFormat('en-GB', {
  timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(at);

const shiftTime = (hhmm: string, minutes: number): string => {
  const [hours = 0, mins = 0] = hhmm.split(':').map(Number);
  const total = (hours * 60 + mins + minutes + 1440) % 1440;
  const clock = String(Math.floor(total / 60)).padStart(2, '0');
  return `${clock}:${String(total % 60).padStart(2, '0')}`;
};

test('AC-025.1 the feed lists the day facts of the group', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 60,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Lote').fill('L-62');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await row.getByRole('button', { name: 'Reconstituir' }).click();
  await page.getByLabel('Volume do diluente (ml)').fill('2');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
  await page.getByLabel('Data da reconstituição').fill(today);
  await page.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} reconstituído.`);

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('1');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const dose = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(dose.getByText('Pendente')).toBeVisible();
  await dose.getByRole('button', { name: /^Confirmar/u }).click();
  await page.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(dose.getByText('Feita')).toBeVisible();

  await page.getByRole('link', { name: 'Feed' }).first().click();
  await expect(page).toHaveURL(/\/feed$/u);
  await expect(page.getByTestId('feed-fact-protocol_started')).toBeVisible();
  await expect(page.getByTestId('feed-fact-item_reconstituted')).toBeVisible();
  await expect(page.getByTestId('feed-fact-dose_confirmed')).toBeVisible();
  await expect(page.getByTestId('feed-list').getByRole('listitem')).toHaveCount(3);
});

test('AC-047.1 the account turns alerts on and off on the alerts screen', async ({ page, request }) => {
  test.setTimeout(120_000);
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Alertas' }).first().click();
  await expect(page).toHaveURL(/\/alertas$/u);
  await expect(page.getByTestId('devices-empty')).toBeVisible();
  await expect(page.getByTestId('alerts-enabled')).not.toBeChecked();

  await page.getByTestId('alerts-enabled').check();
  await page.getByTestId('alerts-save').click();
  await expect(page.getByRole('status')).toHaveText('Preferências salvas.');
  await page.reload();
  await expect(page.getByTestId('alerts-enabled')).toBeChecked();
});

test('AC-047.1 002/FR-011 the job pushes the reminder, retires a refused device, and never repeats', async ({ request }) => {
  test.setTimeout(120_000);
  const { posts, stop } = await startPushStub();

  try {
    // The shared local database keeps earlier runs; the tallies below are exact, so the alert
    // tables start empty (002/FR-021 clears auth_attempts for the same reason).
    const client = await db();
    try {
      await client.query('DELETE FROM device_alert_sends');
      await client.query('DELETE FROM device_registrations');
      await client.query('DELETE FROM alert_preferences');
    } finally {
      await client.end();
    }

    const account = await member(request, 'alerts');
    const product = await publishProduct(request, {
      sealedShelfDays: 365, reconstitutedShelfDays: 60,
    });
    const owner = await db();
    let groupId = '';
    let productId = '';
    try {
      const group = await owner.query<{ group_id: string }>(
        'SELECT group_id FROM accounts WHERE email = $1',
        [account.email],
      );
      const found = await owner.query<{ id: string }>(
        'SELECT id FROM products WHERE slug = $1',
        [product.slug],
      );
      groupId = group.rows[0]!.group_id;
      productId = found.rows[0]!.id;
    } finally {
      await owner.end();
    }

    // One open protocol of the product (FR-013 allows only one) with a dose due now.
    const protocol = randomUUID();
    const nowTime = timeIn(zone, new Date());
    const addDose = async (dueTime: string) => {
      const inserter = await db();
      try {
        await inserter.query(
          `INSERT INTO scheduled_doses
             (id, group_id, protocol_id, state, due_on, due_time, dose_mg)
           VALUES ($1, $2, $3, 'pending', $4, $5, 1)`,
          [randomUUID(), groupId, protocol, localDayIn(zone), dueTime],
        );
      } finally {
        await inserter.end();
      }
    };
    const writer = await db();
    try {
      await writer.query(
        `INSERT INTO protocols
           (id, group_id, kind, product_id, name, dose_mg, frequency, first_time, state,
            started_on)
         VALUES ($1, $2, 'peptide', $3, 'E2E alertas', 1, 'daily', $4, 'active', $5)`,
        [protocol, groupId, productId, nowTime, localDayIn(zone)],
      );
    } finally {
      await writer.end();
    }
    await addDose(nowTime);

    const register = async (endpoint: string) => {
      const res = await request.post(`${api}/v1/devices`, {
        headers: bearer(account.token),
        data: { endpoint, keys: pushSubscription().keys, platform: 'web' },
      });
      expect(res.status(), await res.text()).toBe(201);
    };
    await register(`${pushOrigin}/live`);
    await register(`${pushOrigin}/gone`);

    const savePreference = (data: Record<string, unknown>) => request.put(
      `${api}/v1/alerts/preference`,
      { headers: bearer(account.token), data },
    );
    const enabled = await savePreference({
      enabled: true, windowStart: '00:00', windowEnd: '23:59', leadMinutes: 15,
    });
    expect(enabled.status(), await enabled.text()).toBe(200);
    const refusedLead = await savePreference({
      enabled: true, windowStart: '08:00', windowEnd: '22:00', leadMinutes: 0,
    });
    expect(refusedLead.status()).toBe(400);

    const runJob = async () => {
      const res = await request.post(`${api}/v1/jobs/device-alerts`, {
        headers: { authorization: `Bearer ${jobSecret}` },
      });
      expect(res.status(), await res.text()).toBe(200);
      return res.json() as Promise<Record<string, number>>;
    };
    const anonymous = await request.post(`${api}/v1/jobs/device-alerts`);
    expect(anonymous.status()).toBe(401);

    const first = await runJob();
    expect(first).toMatchObject({
      affected: 1, invalid: 1, failures: 0,
    });
    expect(posts.some(({ url }) => url.includes('/live'))).toBe(true);
    expect(posts.some(({ url }) => url.includes('/gone'))).toBe(true);
    expect(posts).toHaveLength(2);

    // 002/FR-011: the refused address is marked invalid and stops receiving.
    const reader = await db();
    try {
      const { rows } = await reader.query<{ endpoint: string; invalid_at: string | null }>(
        'SELECT endpoint, invalid_at FROM device_registrations',
      );
      const gone = rows.find((row) => row.endpoint.includes('/gone'));
      const live = rows.find((row) => row.endpoint.includes('/live'));
      expect(gone?.invalid_at).not.toBeNull();
      expect(live?.invalid_at ?? null).toBeNull();
    } finally {
      await reader.end();
    }

    // The recorded dose is never sent again.
    const second = await runJob();
    expect(second).toMatchObject({ affected: 0, invalid: 0, failures: 0 });
    expect(posts).toHaveLength(2);

    // Alerts off: the device receives nothing, even with a dose due now.
    const disabled = await savePreference({
      enabled: false, windowStart: '00:00', windowEnd: '23:59', leadMinutes: 15,
    });
    expect(disabled.status(), await disabled.text()).toBe(200);
    await addDose(shiftTime(nowTime, 1));
    const off = await runJob();
    expect(off).toMatchObject({ affected: 0, invalid: 0, failures: 0 });
    expect(posts).toHaveLength(2);

    // Outside the window the account is skipped and nothing is delivered.
    const outside = await savePreference({
      enabled: true,
      windowStart: shiftTime(nowTime, 120),
      windowEnd: shiftTime(nowTime, 180),
      leadMinutes: 15,
    });
    expect(outside.status(), await outside.text()).toBe(200);
    const blocked = await runJob();
    expect(blocked.affected).toBe(0);
    expect(blocked.skipped).toBeGreaterThanOrEqual(1);
    expect(posts).toHaveLength(2);
  } finally {
    await stop();
  }
});

test('AC-061.2 AC-061.3 AC-061.4 meal and water reminders reach the device once and name no food', async ({ request }) => {
  test.setTimeout(120_000);
  const { posts, stop } = await startPushStub();
  const client = await db();
  try {
    const account = await member(request, 'reminders');
    // The group lives where it is about noon now, so no step depends on the hour of the run.
    const offset = new Date().getUTCHours() - 12;
    const noonZone = `Etc/GMT${offset < 0 ? '' : '+'}${offset}`;
    await client.query(
      'UPDATE groups SET time_zone = $1 WHERE id = (SELECT group_id FROM accounts WHERE email = $2)',
      [noonZone, account.email],
    );
    const device = pushSubscription();
    const path = `/reminder-${randomUUID()}`;
    const registered = await request.post(`${api}/v1/devices`, {
      headers: bearer(account.token),
      data: { endpoint: `${pushOrigin}${path}`, keys: device.keys, platform: 'web' },
    });
    expect(registered.status(), await registered.text()).toBe(201);

    const ago = (minutes: number) => timeIn(noonZone, new Date(Date.now() - minutes * 60_000));
    const times = {
      breakfast: null, 'morning-snack': null, lunch: null, 'afternoon-snack': null, dinner: null, supper: null,
    };
    const off = {
      enabled: false, start: '09:00', end: '19:00', everyMinutes: 120,
    };
    const saveReminders = async (meals: object, water: object) => {
      const saved = await request.put(`${api}/v1/app/nutrition/reminders`, {
        headers: bearer(account.token), data: { meals, water },
      });
      expect(saved.status(), await saved.text()).toBe(200);
    };
    const runJob = async () => {
      const res = await request.post(`${api}/v1/jobs/device-alerts`, {
        headers: { authorization: `Bearer ${jobSecret}` },
      });
      expect(res.status(), await res.text()).toBe(200);
    };
    // The job is shared with the other tests of the database; only this device counts here.
    const received = () => posts.filter(({ url }) => url === path)
      .map(({ body }) => device.read(body));

    await saveReminders({ enabled: true, times: { ...times, lunch: ago(1) } }, off);
    await runJob();
    await runJob();
    const meal = { title: 'Hora da refeição', body: 'Abra o diário e registre.', topic: 'meal' };
    expect(received()).toEqual([meal]);

    // A dinner already in the diary sends nothing when its time comes.
    const foodId = await seedFood(client, {
      namePt: 'Arroz do lembrete',
      nutrients: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
    });
    const logged = await request.post(`${api}/v1/app/nutrition/diary/meals`, {
      headers: bearer(account.token),
      data: {
        localDay: localDayIn(noonZone),
        mealSlot: 'dinner',
        eatenAt: null,
        items: [{
          foodId, ownFoodId: null, quantity: 100, unit: 'g',
        }],
      },
    });
    expect(logged.status(), await logged.text()).toBe(201);
    await saveReminders({ enabled: true, times: { ...times, dinner: ago(1) } }, off);
    await runJob();
    expect(received()).toEqual([meal]);

    // Every two hours: the second one came five minutes ago. After the end there is none.
    const none = { enabled: false, times };
    await saveReminders(none, {
      ...off, enabled: true, start: ago(125), end: ago(-60),
    });
    await runJob();
    const water = { title: 'Hora da água', body: 'Abra o dia e some o que beber.', topic: 'water' };
    expect(received()).toEqual([meal, water]);
    await saveReminders(none, {
      enabled: true, start: ago(185), end: ago(60), everyMinutes: 60,
    });
    await runJob();
    expect(received()).toEqual([meal, water]);
  } finally {
    await client.end();
    await stop();
  }
});
