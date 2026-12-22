import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import {
  accountId, api, bearer, db, member, newEmail, signInMemberUi, site,
} from './nutrition-support';
import { createOperator, lastLink, operatorPassword } from './support';
import { totp, withLaunchState } from './training-support';

const { backoffice } = origins;

/** Support must enroll the second factor before a session token exists (003/FR-002). */
async function enrolledSupport(
  request: APIRequestContext,
): Promise<{ authorization: string }> {
  const first = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: createOperator('support'), password: operatorPassword },
  });
  const enroll = await first.json() as { status: string; ticket: string; secret: string };
  expect(enroll.status).toBe('enroll');
  const enrolled = await request.post(`${api}/v1/admin/auth/enroll`, {
    data: { ticket: enroll.ticket, code: totp(enroll.secret) },
  });
  expect(enrolled.status(), await enrolled.text()).toBe(200);
  const { token } = await enrolled.json() as { token: string };
  return { authorization: `Bearer ${token}` };
}

async function signInSupport(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' }))
    .toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test('023 patient deletes a recording and the professional cannot', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const patient = await member(request, 'pac');
  const accounts = await db();
  let patientId = '';
  try {
    patientId = await accountId(accounts, patient.email);
  } finally {
    await accounts.end();
  }
  const support = await enrolledSupport(request);
  const office = await request.post(`${api}/v1/admin/attendances`, {
    headers: {
      ...support,
      'content-type': 'application/json',
    },
    data: { patientAccountId: patientId, purpose: 'test' },
  });
  expect(office.status(), await office.text()).toBe(201);
  const attendance = await office.json() as { id: string };
  expect((await request.post(
    `${api}/v1/admin/attendances/${attendance.id}/consent`,
    { headers: support },
  )).ok()).toBe(true);
  expect((await request.post(
    `${api}/v1/app/attendances/${attendance.id}/consent`,
    { headers: bearer(patient.token) },
  )).ok()).toBe(true);
  expect((await request.post(
    `${api}/v1/app/attendances/${attendance.id}/recording`,
    {
      headers: { ...bearer(patient.token), 'content-type': 'application/json' },
      data: { recording: 'dGVzdGU=' },
    },
  )).ok()).toBe(true);

  const refused = await request.delete(
    `${api}/v1/admin/attendances/${attendance.id}/recording`,
    { headers: support },
  );
  expect(refused.status()).toBe(403);

  await signInMemberUi(page, patient.email);
  await page.goto(`/atendimento/${attendance.id}`);
  await page.getByRole('button', { name: 'Apagar gravação' }).click();
  await expect(page.getByRole('button', { name: 'Apagar gravação' })).toHaveCount(0);
  const gone = await request.get(`${api}/v1/app/attendances/${attendance.id}`, {
    headers: bearer(patient.token),
  });
  expect((await gone.json() as { recordingStored: boolean }).recordingStored).toBe(false);
});

test('023 operator starts a kyc session the customer can open', async ({
  browser, page, request,
}) => {
  test.setTimeout(180_000);
  const patient = await member(request, 'kyc');
  const office = await (await browser.newContext()).newPage();
  await signInSupport(office, createOperator('support'));
  await office.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(patient.email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await office.getByRole('row', { name: new RegExp(patient.email, 'u') }).click();
  await office.getByRole('button', { name: 'Iniciar KYC' }).click();
  await expect(office.getByRole('heading', { name: 'Atendimento' })).toBeVisible();
  const attendanceId = office.url().split('/').pop() ?? '';
  await signInMemberUi(page, patient.email);
  await page.goto(`/atendimento/${attendanceId}`);
  await expect(page.getByRole('heading', { name: 'Atendimento' })).toBeVisible();
  await office.close();
});

test('023 prepared food shows no invented dish name', async ({ page, request }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO foods
         (id, name_pt, name_en, category, retired, flags, serving_unit, serving_size_grams,
          serving_marked_default)
       VALUES (gen_random_uuid(), 'Pão da sessão', 'Session bread', 'Grãos', false, '{}',
               'g', 100, true)
       RETURNING id`,
    );
    foodId = inserted.rows[0]?.id ?? '';
    await client.query(
      `INSERT INTO food_ingredient_scientific_names
         (food_id, ingredient, scientific_name, source)
       VALUES ($1, 'Wheat, hard red winter', 'Triticum aestivum L.',
               'USDA FoodData Central, SR Legacy, April 2018, FDC 168890')`,
      [foodId],
    );
  } finally {
    await client.end();
  }
  try {
    const apiPage = await request.get(`${api}/v1/public/alimentos/${foodId}`);
    expect(apiPage.status(), await apiPage.text()).toBe(200);
    expect(await apiPage.json()).toMatchObject({
      scientificName: null,
      ingredientScientificNames: ['Triticum aestivum L.'],
    });
    await page.goto(`${site}/alimentos/${foodId}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Pão da sessão');
    await expect(page.getByTestId('food-ingredient-names')).toContainText('Triticum aestivum L.');
    await expect(page.locator('p.italic')).toHaveCount(0);
    const html = await page.content();
    expect(html).not.toContain('168890');
    expect(html).not.toContain('USDA');
  } finally {
    const cleanup = await db();
    try {
      await cleanup.query('DELETE FROM foods WHERE id = $1', [foodId]);
    } finally {
      await cleanup.end();
    }
  }
});

function runCommittedSeed(): void {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const foods = join(mkdtempSync(join(tmpdir(), 'xn-023-seed-')), 'foods.json');
  writeFileSync(foods, JSON.stringify([{
    sourceId: 'seed-skip-food',
    namePt: 'Alimento do seed',
    nameEn: null,
    category: 'Grãos',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 100, protein: 3 },
  }]));
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [
      join(root, 'tools/seed/data/compounds.json'),
      foods,
    ]),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

test('023 supplement seed leaves an operator-edited product unchanged', async ({ page }) => {
  test.setTimeout(120_000);
  const existing = await db();
  let present = false;
  try {
    const found = await existing.query<{ slug: string }>(
      'SELECT slug FROM products WHERE slug = $1',
      ['vitamin-c'],
    );
    present = found.rows[0]?.slug === 'vitamin-c';
  } finally {
    await existing.end();
  }
  if (!present) runCommittedSeed();
  const client = await db();
  try {
    await client.query(
      `UPDATE products
       SET scientific_name = 'Edited vitamin C', last_operator_edit_at = now()
       WHERE slug = 'vitamin-c'`,
    );
  } finally {
    await client.end();
  }
  runCommittedSeed();
  try {
    await withLaunchState(true, async () => {
      await page.goto(`${site}/suplementos/vitamin-c`);
      await expect(page.getByText('Edited vitamin C', { exact: true })).toBeVisible();
    });
  } finally {
    const restore = await db();
    try {
      await restore.query(
        `UPDATE products
         SET scientific_name = 'L-Ascorbic Acid', last_operator_edit_at = NULL
         WHERE slug = 'vitamin-c'`,
      );
    } finally {
      await restore.end();
    }
  }
});

const professionalPassword = 'outra frase longa e segura';

test('023 operator starts a test session the customer can open', async ({
  browser, page, request,
}) => {
  test.setTimeout(180_000);
  const patient = await member(request, 'tst');
  const office = await (await browser.newContext()).newPage();
  await signInSupport(office, createOperator('support'));
  await office.getByRole('link', { name: 'Contas', exact: true }).click();
  await office.getByLabel('Buscar contas').fill(patient.email);
  await office.getByRole('button', { name: 'Buscar' }).click();
  await office.getByRole('row', { name: new RegExp(patient.email, 'u') }).click();
  await office.getByRole('button', { name: 'Iniciar teste' }).click();
  await expect(office.getByRole('heading', { name: 'Atendimento' })).toBeVisible();
  const attendanceId = office.url().split('/').pop() ?? '';
  await signInMemberUi(page, patient.email);
  await page.goto(`/atendimento/${attendanceId}`);
  await expect(page.getByRole('heading', { name: 'Atendimento' })).toBeVisible();
  await office.close();
});

test('023 unchecked professional registration cannot open attendance', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const email = newEmail('pend');
  await page.goto('/profissional/cadastro');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Full name').fill('Clara Lima');
  await page.getByLabel('Professional council').fill('CRN');
  await page.getByLabel('Region').fill('3');
  await page.getByLabel('Registration number').fill('12345');
  await page.getByRole('button', { name: 'Submit registration' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await page.goto(await lastLink(request, email, 'profissional/senha'));
  await page.getByLabel('Password', { exact: true }).fill(professionalPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Password saved')).toBeVisible();
  await page.goto('/profissional/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(professionalPassword);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', {
    name: 'Set up two-step verification',
  })).toBeVisible();
  const secretNode = page.getByTestId('totp-secret');
  const secret = ((await secretNode.textContent()) ?? '').trim();
  await page.getByLabel('6-digit code').fill(totp(secret));
  const answer = page.waitForResponse(
    (one) => one.url().endsWith('/v1/professional/auth/enroll'),
  );
  await page.getByRole('button', { name: 'Verify' }).click();
  const { token } = await (await answer).json() as { token: string };
  const refused = await request.post(`${api}/v1/professional/attendances`, {
    headers: { ...bearer(token), 'content-type': 'application/json' },
    data: { grantId: '55555555-5555-4555-8555-555555555555' },
  });
  expect(refused.status()).toBe(404);
});

test('023 failed direct connection ends the call and uses no relay', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const patient = await member(request, 'ice');
  const accounts = await db();
  let patientId = '';
  try {
    patientId = await accountId(accounts, patient.email);
  } finally {
    await accounts.end();
  }
  const support = await enrolledSupport(request);
  const office = await request.post(`${api}/v1/admin/attendances`, {
    headers: { ...support, 'content-type': 'application/json' },
    data: { patientAccountId: patientId, purpose: 'test' },
  });
  expect(office.status(), await office.text()).toBe(201);
  const attendance = await office.json() as { id: string };
  await page.addInitScript(() => {
    const configs: Array<RTCConfiguration | undefined> = [];
    const closed: boolean[] = [];
    (window as unknown as { rtcConfigs: typeof configs; rtcClosed: boolean[] }).rtcConfigs = (
      configs
    );
    (window as unknown as { rtcClosed: boolean[] }).rtcClosed = closed;
    const Original = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Original {
      constructor(configuration?: RTCConfiguration) {
        configs.push(configuration);
        super(configuration);
        const self = this;
        const close = self.close.bind(self);
        self.close = () => {
          closed.push(true);
          close();
        };
        window.setTimeout(() => {
          Object.defineProperty(self, 'iceConnectionState', {
            configurable: true,
            get: () => 'failed',
          });
          self.dispatchEvent(new Event('iceconnectionstatechange'));
        }, 30);
      }
    };
  });
  await signInMemberUi(page, patient.email);
  await page.goto(`/atendimento/${attendance.id}`);
  await expect(page.getByText('A conexão direta não abriu.')).toBeVisible();
  const proof = await page.evaluate(() => {
    const state = window as unknown as {
      rtcConfigs: Array<RTCConfiguration | undefined>;
      rtcClosed: boolean[];
    };
    return {
      relays: state.rtcConfigs.filter((config) => (config?.iceServers?.length ?? 0) > 0),
      closed: state.rtcClosed.length,
    };
  });
  expect(proof.relays).toEqual([]);
  expect(proof.closed).toBeGreaterThan(0);
});
