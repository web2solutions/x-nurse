import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Browser, type Page,
} from '@playwright/test';
import { origins } from './origins';
import {
  accountId, api, bearer, db, holdRecipeCatalog, inviteProfessional, member, newEmail,
  resetAttempts, seedFood, signInMemberUi, site,
} from './nutrition-support';
import { lastLink, publishProduct } from './support';
import { totp } from './training-support';

const glance = { width: 1280, height: 800 };

test('023 food list, harm control, notice, and consented recording', async ({ page, request }) => {
  // The wait for the suite of the diet catalog is part of this time.
  test.setTimeout(600_000);
  const releaseCatalog = await holdRecipeCatalog();
  const client = await db();
  let foodId = '';
  let meatId = '';
  const extraMeatIds: string[] = [];
  let steroid: Awaited<ReturnType<typeof publishProduct>> | null = null;
  let supply: Awaited<ReturnType<typeof publishProduct>> | null = null;
  const recipeId = randomUUID();
  const ketoRecipe = randomUUID();
  const tag = recipeId.slice(0, 8);
  const grainName = `Grão da sessão ${tag}`;
  const meatName = `Carne da sessão ${tag}`;
  try {
    await client.query(
      `DELETE FROM catalog_recipes
       WHERE slug LIKE 'sessao-%'`,
    );
    await client.query(
      `DELETE FROM diary_entries
       WHERE food_id IN (
         SELECT id FROM foods
         WHERE name_pt IN ('Grão da sessão', 'Carne da sessão')
            OR name_pt LIKE 'Grão da sessão %'
            OR name_pt LIKE 'Carne da sessão %'
       )`,
    );
    await client.query(
      `DELETE FROM foods
       WHERE name_pt IN ('Grão da sessão', 'Carne da sessão')
          OR name_pt LIKE 'Grão da sessão %'
          OR name_pt LIKE 'Carne da sessão %'`,
    );
    foodId = await seedFood(client, {
      namePt: grainName,
      category: 'Grãos',
      nutrients: {
        calories: 120, protein: 8, carbohydrate: 22, fat: 2,
      },
      confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
    });
    meatId = await seedFood(client, {
      namePt: meatName,
      category: 'Carnes',
      nutrients: {
        calories: 180, protein: 26, carbohydrate: 0, fat: 8,
      },
      confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
    });
    // The main e2e database is not the committed catalog seed. AC-002.2 needs a
    // Carnes cut with more than six foods so previous and next always page.
    await [0, 1, 2, 3, 4, 5].reduce(async (chain, index) => {
      await chain;
      extraMeatIds.push(await seedFood(client, {
        namePt: `Carne da sessão ${tag} extra ${index} com nome completo`,
        category: 'Carnes',
        nutrients: {
          calories: 180, protein: 26, carbohydrate: 0, fat: 8,
        },
        confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
      }));
    }, Promise.resolve());
    await client.query(
      `INSERT INTO diet_pages (slug, name, summary, body, sort)
       VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem carne.', 6)
       ON CONFLICT (slug) DO NOTHING`,
    );
    await client.query(
      `INSERT INTO diet_pages (slug, name, summary, body, sort)
       VALUES ('cetogenica', 'Cetogênica', 'Pouco carboidrato.', 'Pouca fruta.', 1)
       ON CONFLICT (slug) DO NOTHING`,
    );
    await client.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES ($1, $2, 'Grão da sessão', 'meal', 1, '["Cozinhe."]')`,
      [recipeId, `sessao-${recipeId}`],
    );
    await client.query(
      'INSERT INTO catalog_recipe_diets (recipe_id, diet_slug) VALUES ($1, $2)',
      [recipeId, 'vegana'],
    );
    await client.query(
      `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
       VALUES ($1, 1, $2, 'Grão', 100)`,
      [recipeId, foodId],
    );
    await client.query(
      `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
       VALUES ($1, $2, 'Carne da sessão', 'meal', 1, '["Grelhe."]')`,
      [ketoRecipe, `sessao-ceto-${ketoRecipe}`],
    );
    await client.query(
      'INSERT INTO catalog_recipe_diets (recipe_id, diet_slug) VALUES ($1, $2)',
      [ketoRecipe, 'cetogenica'],
    );
    await client.query(
      `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
       VALUES ($1, 1, $2, 'Carne', 100)`,
      [ketoRecipe, meatId],
    );
  } finally {
    await client.end();
  }
  try {
    await page.setViewportSize(glance);
    await page.goto(`${site}/alimentos?categoria=${encodeURIComponent('Grãos')}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[data-food-control="Grupo"]')).toBeVisible();
    const strip = page.locator('[data-food-control="Grupo"]');
    expect(await strip.evaluate((node) => getComputedStyle(node).overflowX)).not.toBe('auto');
    // 023/AC-002.1: replace the query so a missing group cannot pass as a filtered one.
    const group = strip.getByRole('textbox', { name: 'Grupo' });
    const options = strip.getByRole('link');
    await group.fill('carnes');
    await expect(options.filter({ hasText: /Carnes/u })).toBeVisible();
    await group.fill('graos');
    await expect(options.filter({ hasText: /Grãos/u })).toBeVisible();
    await expect(options.filter({ hasNotText: /grãos/iu })).toHaveCount(0);
    await group.clear();
    const header = page.locator('header[data-design="public-shell"]');
    const headerBox = await header.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThan(80);
    const nav = page.getByRole('navigation', { name: 'Principal' });
    const firstLink = await nav.getByRole('link').first().boundingBox();
    const lastNav = await nav.getByRole('link').last().boundingBox();
    expect(firstLink).not.toBeNull();
    expect(lastNav).not.toBeNull();
    expect(Math.abs(firstLink!.y - lastNav!.y)).toBeLessThan(4);
    await page.locator('[data-food-control="Dieta"] input').fill('Cetogenica');
    await expect(
      page.locator('[data-food-control="Dieta"]').getByRole('link', { name: /Cetogênica/ }),
    ).toBeVisible();
    await page.goto(`${site}/alimentos?categoria=${encodeURIComponent('Carnes')}`);
    const meatOnList = await page.locator('[data-design="food-card"] h3').first().textContent();
    expect(meatOnList).toBeTruthy();
    const items = page.locator('[data-food-strip="itens"]');
    await expect(items.getByRole('link', { name: meatOnList ?? '', exact: true })).toBeVisible();
    expect(await items.evaluate((node) => getComputedStyle(node).overflowX)).not.toBe('auto');
    expect(await items.locator('ul').evaluate((node) => getComputedStyle(node).overflowX))
      .not.toBe('auto');
    await page.setViewportSize({ width: 390, height: 844 });
    const shownLinks = items.getByRole('link');
    expect(await shownLinks.count()).toBeGreaterThan(0);
    const phone = page.viewportSize();
    const assertShownReadable = async () => {
      await items.scrollIntoViewIfNeeded();
      const boxes = await shownLinks.evaluateAll((nodes) => nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          left: rect.left,
          right: rect.right,
          width: rect.width,
          height: rect.height,
          label: node.textContent ?? '',
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
        };
      }));
      expect(boxes.length).toBeGreaterThan(0);
      boxes.forEach((box) => {
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual((phone?.width ?? 0) + 1);
        expect(box.label.length).toBeGreaterThan(0);
        expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
      });
    };
    await assertShownReadable();
    const nextItems = items.getByRole('button', { name: 'Próximo, itens' });
    await expect(nextItems).toBeEnabled();
    const firstShown = await shownLinks.first().textContent();
    await nextItems.click();
    await expect(shownLinks.first()).not.toHaveText(firstShown ?? '');
    await assertShownReadable();
    const previousItems = items.getByRole('button', { name: 'Anterior, itens' });
    await expect(previousItems).toBeEnabled();
    await previousItems.click();
    await expect(shownLinks.first()).toHaveText(firstShown ?? '');
    await assertShownReadable();
    await page.setViewportSize(glance);
    await page.goto(`${site}/alimentos?categoria=${encodeURIComponent('Grãos')}`);
    await page.getByRole('link', { name: 'Mais proteína' }).click();
    const cards = page.locator('[data-design="food-card"]');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(String(count));
    await expect(cards.first().locator('p').first()).toHaveText('Grãos');
    const categories = await cards.locator('p').allTextContents();
    expect(categories.filter((text) => text === 'Grãos')).toHaveLength(count);
    await expect(
      page.locator('[data-design="food-card"]')
        .filter({ hasText: grainName })
        .getByTestId('food-glycemic'),
    ).toHaveCount(0);
    await page.goto(`${site}/alimentos?q=${encodeURIComponent(grainName)}`);
    await expect(page.locator('[data-design="food-card"]')).toHaveCount(1);
    await expect(page.locator('[data-design="food-card"]').getByText('Vegana')).toBeVisible();
    await page.goto(`${site}/alimentos?dieta=cetogenica`);
    await expect(
      page.locator('[data-design="food-card"]').getByText(meatName, { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('[data-design="food-card"]').getByText(grainName),
    ).toHaveCount(0);
    await page.goto(`${site}/alimentos?categoria=${encodeURIComponent('Grãos')}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    const opening = page.locator('[data-list-opening="food"]');
    const openingBox = await opening.boundingBox();
    const headerAfter = await page.locator('header[data-design="public-shell"]').boundingBox();
    expect(headerAfter).not.toBeNull();
    expect(headerBox).not.toBeNull();
    expect(openingBox).not.toBeNull();
    expect(openingBox!.y).toBeGreaterThanOrEqual((headerAfter!.y + headerAfter!.height) - 1);
    expect(openingBox!.y + openingBox!.height).toBeLessThanOrEqual(glance.height + 1);

    await page.goto(`${site}/`);
    await expect(page.getByRole('navigation', { name: 'Principal' })).not.toContainText('Insumos');
    await expect(page.getByText('Conteúdo informativo.')).toHaveCount(0);

    // A catalog without a published item has no page (005/AC-002.4), so the test brings its own.
    supply = await publishProduct(request, {
      sealedShelfDays: null, reconstitutedShelfDays: null,
    }, 'supply');
    const redirected = await page.goto(`${site}/insumos`);
    expect(redirected?.url()).toContain('/controle-de-danos');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/controle de danos$/iu);
    const compared = await page.goto(`${site}/insumos/comparar/a-vs-b`);
    expect(compared?.url()).toContain('/controle-de-danos/comparar/a-vs-b');
    await page.goto(`${site}/controle-de-danos`);
    await expect(page.getByRole('link', { name: 'Atendimento' })).toHaveCount(0);

    steroid = await publishProduct(request, {
      sealedShelfDays: null, reconstitutedShelfDays: null,
    }, 'steroid');
    const marks = await db();
    try {
      await marks.query(
        `INSERT INTO product_import_profiles (product_id, pct_required)
         SELECT id, true FROM products WHERE slug = $1
         ON CONFLICT (product_id) DO UPDATE SET pct_required = true`,
        [steroid.slug],
      );
    } finally {
      await marks.end();
    }
    await page.goto(`${site}/controle-de-danos`);
    // 023/AC-007.1 (XNU-312): a marked steroid stays on its own list.
    await expect(page.locator('[data-list-opening="supply"]')).toBeVisible();
    await expect(page.getByRole('link', { name: steroid.name })).toHaveCount(0);
    await page.goto(`${site}/esteroides`);
    await expect(page.getByRole('link', { name: steroid.name })).toBeVisible();

    const professional = await member(request, 'prof');
    const patient = await member(request, 'pac');
    const accounts = await db();
    let professionalId = '';
    let patientId = '';
    try {
      professionalId = await accountId(accounts, professional.email);
      patientId = await accountId(accounts, patient.email);
      await accounts.query(
        'UPDATE accounts SET professional = true WHERE id = $1',
        [professionalId],
      );
    } finally {
      await accounts.end();
    }
    const created = await request.post(`${api}/v1/app/attendances`, {
      headers: {
        authorization: `Bearer ${professional.token}`,
        'content-type': 'application/json',
      },
      data: { patientAccountId: patientId },
    });
    expect(created.status(), await created.text()).toBe(403);
    expect(origins.site).toBe(site);
  } finally {
    if (steroid) await steroid.archive();
    if (supply) await supply.archive();
    const cleanup = await db();
    try {
      await cleanup.query(
        'DELETE FROM catalog_recipes WHERE id = ANY($1::uuid[])',
        [[recipeId, ketoRecipe]],
      );
      const gone = [foodId, meatId, ...extraMeatIds].filter(Boolean);
      await cleanup.query('DELETE FROM diary_entries WHERE food_id = ANY($1::uuid[])', [gone]);
      await cleanup.query(
        'DELETE FROM foods WHERE id = ANY($1::uuid[])',
        [gone],
      );
    } finally {
      await releaseCatalog();
      await cleanup.end();
    }
  }
});

const professionalPassword = 'outra frase longa e segura';

async function approvedProfessional(
  page: Page,
  request: APIRequestContext,
): Promise<{ token: string; email: string }> {
  const email = newEmail('pro');
  await test.step('Invite the professional', () => inviteProfessional(request, email, 'Clara Lima'));
  await page.goto(await lastLink(request, email, 'profissional/senha'));
  await page.getByLabel('Password', { exact: true }).fill(professionalPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Password saved')).toBeVisible();
  await test.step('Approve the invited professional', async () => {
    const client = await db();
    try {
      await resetAttempts(client);
      const approved = await client.query(
        "UPDATE professional_accounts SET status = 'approved' WHERE email = $1",
        [email],
      );
      expect(approved.rowCount).toBe(1);
    } finally {
      await client.end();
    }
  });
  await page.goto('/profissional/entrar');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(professionalPassword);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Set up two-step verification' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code').fill(totp(secret));
  const answer = page.waitForResponse((one) => one.url().endsWith('/v1/professional/auth/enroll'));
  await page.getByRole('button', { name: 'Verify' }).click();
  const { token } = await (await answer).json() as { token: string };
  await expect(page.getByTestId('professional-status')).toHaveText('Approved');
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    const texts = await Promise.all(messages.map(async (message) => {
      const body = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
      return (await body.json() as { Text: string }).Text;
    }));
    return texts.some((text) => text.includes('O segundo fator da sua conta x-nurse foi ativado'));
  }).toBe(true);
  return { token, email };
}

test('023 a spec 021 professional opens attendance from a grant', async ({
  browser, page, request,
}) => {
  test.setTimeout(240_000);
  const patient = await test.step('Sign in the patient', () => member(request, 'pac'));
  // 023/FR-014, AC-014.3, AC-015.1 (XNU-307). Chromium denies media in this
  // consent scenario. The call and recording share one status line. Let the
  // denial finish before testing what the Record button tells the professional.
  const professional = await browser.newContext({ permissions: [] });
  try {
    const professionalPage = await professional.newPage();
    const { token } = await test.step('Professional enrollment and second-factor setup', () => (
      approvedProfessional(professionalPage, request)
    ));
    const grantId = await test.step('Accept and confirm diary access', async () => {
      const invitation = await request.post(`${api}/v1/app/nutrition/professionals`, {
        headers: bearer(patient.token),
        data: { sections: ['diary'], periodDays: 90 },
      });
      expect(invitation.ok()).toBe(true);
      const made = await invitation.json() as { token: string; grant: { id: string } };
      expect((await request.post(`${api}/v1/professional/invitations`, {
        headers: bearer(token), data: { token: made.token },
      })).status()).toBe(204);
      expect((await request.put(
        `${api}/v1/app/nutrition/professionals/${made.grant.id}/confirmation`,
        { headers: bearer(patient.token), data: {} },
      )).ok()).toBe(true);
      return made.grant.id;
    });

    const attendanceId = await test.step('Start attendance from the confirmed grant', async () => {
      await professionalPage.getByRole('button', { name: 'Refresh list' }).click();
      await professionalPage.getByTestId(`person-${grantId}`).click();
      await professionalPage.getByRole('button', { name: 'Start attendance' }).click();
      await expect(professionalPage.getByRole('heading', { name: 'Attendance' })).toBeVisible();
      const id = professionalPage.url().split('/').pop() ?? '';
      expect(id).toMatch(/^[0-9a-f-]{36}$/u);
      await expect(professionalPage.getByText(`Patient address: /atendimento/${id}`)).toBeVisible();
      await expect(professionalPage.getByText('The direct connection did not open.')).toBeVisible();
      return id;
    });

    await test.step('Refuse recording without consent and protect the patient identity', async () => {
      await professionalPage.getByRole('button', { name: 'Record', exact: true }).click();
      await expect(professionalPage.getByText('Recording waits for both parties to agree.'))
        .toBeVisible();
      const refused = await request.post(
        `${api}/v1/professional/attendances/${attendanceId}/recording`,
        {
          headers: { ...bearer(token), 'content-type': 'application/json' },
          data: { recording: 'dGVzdGU=' },
        },
      );
      expect(refused.status()).toBe(409);
      const view = await request.get(`${api}/v1/professional/attendances/${attendanceId}`, {
        headers: bearer(token),
      });
      expect(view.status()).toBe(200);
      const body: unknown = await view.json();
      expect(body).not.toHaveProperty('patientAccountId');
      expect(body).toHaveProperty('recordReleased', false);
      expect(body).toHaveProperty('recordingStored', false);
    });

    await test.step('Release the record as patient and verify the professional screen', async () => {
      await signInMemberUi(page, patient.email);
      await page.goto('/atendimento');
      await page.getByRole('link', { name: 'Abrir atendimento' }).click();
      await expect(page.getByRole('heading', { name: 'Atendimento' })).toBeVisible();
      await expect(page).toHaveURL(`/atendimento/${attendanceId}`);
      const [release] = await Promise.all([
        page.waitForResponse((response) => (
          response.request().method() === 'POST'
          && response.url() === `${api}/v1/app/attendances/${attendanceId}/release`
        ), { timeout: 15_000 }),
        page.getByRole('button', { name: 'Liberar registro' }).click(),
        expect(professionalPage.getByText('The patient released the record.'))
          .toBeVisible({ timeout: 15_000 }),
      ]);
      expect(release.status()).toBe(200);
    });
  } finally {
    await professional.close();
  }
});

async function sealedRecording(attendanceId: string): Promise<string | null> {
  const client = await db();
  try {
    const found = await client.query(
      'SELECT recording_sealed FROM attendances WHERE id = $1',
      [attendanceId],
    );
    const row = found.rows[0] as { recording_sealed: string | null } | undefined;
    return row?.recording_sealed ?? null;
  } finally {
    await client.end();
  }
}

async function openProfessionalAttendance(
  browser: Browser,
  request: APIRequestContext,
): Promise<{
    professionalPage: Page;
    token: string;
    email: string;
    patientEmail: string;
    patientToken: string;
    attendanceId: string;
    grantId: string;
  }> {
  const patient = await member(request, 'pac');
  const professionalPage = await (await browser.newContext()).newPage();
  const { token, email } = await approvedProfessional(professionalPage, request);
  const made = await (await request.post(`${api}/v1/app/nutrition/professionals`, {
    headers: bearer(patient.token),
    data: { sections: ['diary'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(token), data: { token: made.token },
  })).status()).toBe(204);
  expect((await request.put(
    `${api}/v1/app/nutrition/professionals/${made.grant.id}/confirmation`,
    { headers: bearer(patient.token), data: {} },
  )).ok()).toBe(true);
  await professionalPage.getByRole('button', { name: 'Refresh list' }).click();
  await professionalPage.getByTestId(`person-${made.grant.id}`).click();
  await professionalPage.getByRole('button', { name: 'Start attendance' }).click();
  await expect(professionalPage.getByRole('heading', { name: 'Attendance' })).toBeVisible();
  const attendanceId = professionalPage.url().split('/').pop() ?? '';
  expect(attendanceId).toMatch(/^[0-9a-f-]{36}$/u);
  return {
    professionalPage,
    token,
    email,
    patientEmail: patient.email,
    patientToken: patient.token,
    attendanceId,
    grantId: made.grant.id,
  };
}

async function consentedAttendance(browser: Browser, request: APIRequestContext) {
  const opened = await openProfessionalAttendance(browser, request);
  const { attendanceId, token, patientToken } = opened;
  expect((await request.post(`${api}/v1/professional/attendances/${attendanceId}/consent`, {
    headers: bearer(token), data: {},
  })).ok()).toBe(true);
  expect((await request.post(`${api}/v1/app/attendances/${attendanceId}/consent`, {
    headers: bearer(patientToken), data: {},
  })).ok()).toBe(true);
  const stored = await request.post(
    `${api}/v1/professional/attendances/${attendanceId}/recording`,
    {
      headers: { ...bearer(token), 'content-type': 'application/json' },
      data: { recording: 'dGVzdGU=' },
    },
  );
  expect(stored.status()).toBe(200);
  return opened;
}

(['patient', 'professional'] as const).forEach((first) => {
  test(`023/AC-015.1 recording waits when only the ${first} consents`, async ({
    browser, page, request,
  }) => {
    test.setTimeout(240_000);
    const opened = await openProfessionalAttendance(browser, request);
    const { professionalPage, attendanceId } = opened;
    const professionalUrl = `${api}/v1/professional/attendances/${attendanceId}`;
    const patientUrl = `${api}/v1/app/attendances/${attendanceId}`;
    try {
      await signInMemberUi(page, opened.patientEmail);
      await page.goto(`/atendimento/${attendanceId}`);
      // The media denial shares the recording status line (XNU-307).
      await expect(page.getByText('A conexão direta não abriu.')).toBeVisible();
      await expect(professionalPage.getByText('The direct connection did not open.')).toBeVisible();
      const patientFirst = first === 'patient';
      const actingPage = patientFirst ? page : professionalPage;
      const url = patientFirst ? patientUrl : professionalUrl;
      const [consent] = await Promise.all([
        actingPage.waitForResponse((response) => (
          response.request().method() === 'POST' && response.url() === `${url}/consent`
        )),
        actingPage.getByRole('button', {
          name: patientFirst ? 'Consentir gravação' : 'Consent to recording',
        }).click(),
      ]);
      expect(consent.status()).toBe(200);
      expect(await consent.json()).toMatchObject({
        patientConsent: patientFirst, professionalConsent: !patientFirst, recordingStored: false,
      });
      await actingPage.getByRole('button', { name: patientFirst ? 'Gravar' : 'Record', exact: true }).click();
      await expect(actingPage.getByText(patientFirst
        ? 'A gravação espera o sim das duas partes.'
        : 'Recording waits for both parties to agree.')).toBeVisible();
      await Promise.all(([
        [professionalUrl, opened.token], [patientUrl, opened.patientToken],
      ] as const).map(async ([endpoint, token]) => {
        const refused = await request.post(`${endpoint}/recording`, {
          headers: bearer(token), data: { recording: 'dGVzdGU=' },
        });
        expect(refused.status()).toBe(409);
        expect(await refused.json()).toMatchObject({ code: 'consent_required' });
      }));
      expect(await sealedRecording(attendanceId)).toBeNull();
    } finally {
      await professionalPage.context().close();
    }
  });
});

test('023/AC-015.2 professional deletion preserves the recording until the patient deletes it', async ({
  browser, page, request,
}) => {
  test.setTimeout(240_000);
  const opened = await consentedAttendance(browser, request);
  const { attendanceId, professionalPage } = opened;
  const professionalUrl = `${api}/v1/professional/attendances/${attendanceId}`;
  const headers = bearer(opened.token);
  try {
    const kept = await sealedRecording(attendanceId);
    expect(kept).toBeTruthy();
    const refused = await request.delete(`${professionalUrl}/recording`, { headers });
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'patient_only' });
    expect(await sealedRecording(attendanceId) === kept).toBe(true);
    await signInMemberUi(page, opened.patientEmail);
    await page.goto(`/atendimento/${attendanceId}`);
    const remove = page.getByRole('button', { name: 'Apagar gravação' });
    const [deleted] = await Promise.all([
      page.waitForResponse((response) => (
        response.request().method() === 'DELETE'
        && response.url() === `${api}/v1/app/attendances/${attendanceId}/recording`
      )),
      remove.click(),
    ]);
    expect(deleted.status()).toBe(200);
    await expect(remove).toHaveCount(0);
    const remaining = await request.get(professionalUrl, { headers });
    expect(remaining.status()).toBe(200);
    expect(await remaining.json()).toMatchObject({ recordingStored: false });
    expect(await sealedRecording(attendanceId)).toBeNull();
  } finally {
    await professionalPage.context().close();
  }
});

test('021 suspension stops the next attendance read and recording (AC-021.2)', async ({
  browser, request,
}) => {
  test.setTimeout(240_000);
  const opened = await consentedAttendance(browser, request);
  const kept = await sealedRecording(opened.attendanceId);
  expect(kept).not.toBeNull();
  const client = await db();
  try {
    await client.query(
      "UPDATE professional_accounts SET status = 'suspended' WHERE email = $1",
      [opened.email],
    );
  } finally {
    await client.end();
  }
  await expect(opened.professionalPage.getByTestId('access-gone')).toBeVisible({ timeout: 15_000 });
  const refused = await request.post(
    `${api}/v1/professional/attendances/${opened.attendanceId}/recording`,
    {
      headers: { ...bearer(opened.token), 'content-type': 'application/json' },
      data: { recording: 'bmV3cmVj' },
    },
  );
  expect(refused.status()).toBe(404);
  expect((await request.get(`${api}/v1/professional/attendances/${opened.attendanceId}`, {
    headers: bearer(opened.token),
  })).status()).toBe(404);
  expect((await request.get(`${api}/v1/app/attendances/${opened.attendanceId}`, {
    headers: bearer(opened.patientToken),
  })).status()).toBe(200);
  expect(await sealedRecording(opened.attendanceId)).toBe(kept);
  await opened.professionalPage.close();
});

test('021 ended or expired access stops the next attendance read (AC-025.1, AC-025.2)', async ({
  browser, page, request,
}) => {
  test.setTimeout(240_000);
  const opened = await consentedAttendance(browser, request);
  const kept = await sealedRecording(opened.attendanceId);
  const client = await db();
  try {
    await client.query(
      "UPDATE nutrition_grants SET expires_at = now() - interval '1 minute' WHERE id = $1",
      [opened.grantId],
    );
  } finally {
    await client.end();
  }
  await expect(opened.professionalPage.getByTestId('access-gone')).toBeVisible({ timeout: 15_000 });
  expect((await request.post(
    `${api}/v1/professional/attendances/${opened.attendanceId}/recording`,
    {
      headers: { ...bearer(opened.token), 'content-type': 'application/json' },
      data: { recording: 'bmV3cmVj' },
    },
  )).status()).toBe(404);
  expect(await sealedRecording(opened.attendanceId)).toBe(kept);

  const restore = await db();
  try {
    await restore.query(
      "UPDATE nutrition_grants SET expires_at = now() + interval '30 day' WHERE id = $1",
      [opened.grantId],
    );
  } finally {
    await restore.end();
  }
  await expect(opened.professionalPage.getByTestId('access-gone')).toHaveCount(0);
  expect((await request.get(`${api}/v1/professional/attendances/${opened.attendanceId}`, {
    headers: bearer(opened.token),
  })).status()).toBe(200);

  await signInMemberUi(page, opened.patientEmail);
  await page.goto('/nutricao/acessos');
  const card = page.getByTestId(`grant-${opened.grantId}`);
  await card.getByRole('button', { name: 'Encerrar acesso' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Encerrar acesso' }).click();
  await expect(page.getByTestId('grant-notice')).toHaveText('Acesso encerrado.');
  await expect(opened.professionalPage.getByTestId('access-gone')).toBeVisible({ timeout: 15_000 });
  expect((await request.get(`${api}/v1/professional/attendances/${opened.attendanceId}`, {
    headers: bearer(opened.token),
  })).status()).toBe(404);
  expect((await request.post(
    `${api}/v1/professional/attendances/${opened.attendanceId}/recording`,
    {
      headers: { ...bearer(opened.token), 'content-type': 'application/json' },
      data: { recording: 'bmV3cmVj' },
    },
  )).status()).toBe(404);
  expect(await sealedRecording(opened.attendanceId)).toBe(kept);
  expect((await request.get(`${api}/v1/app/attendances/${opened.attendanceId}`, {
    headers: bearer(opened.patientToken),
  })).status()).toBe(200);
  await opened.professionalPage.close();
});

test('023/FR-014 a call outlives a failed poll and leaves none behind (XNU-437)', async ({
  browser, request,
}) => {
  test.setTimeout(240_000);
  const opened = await openProfessionalAttendance(browser, request);
  const { professionalPage } = opened;
  const errors: string[] = [];
  professionalPage.on('pageerror', (error) => errors.push(error.message));
  const home = professionalPage.getByRole('link', { name: 'Professional area home' });
  try {
    // A canvas stands in for the camera. The connection, the API and the database are real.
    await professionalPage.evaluate(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.resolve(
        document.createElement('canvas').captureStream(),
      );
    });
    await home.click();
    await professionalPage.getByTestId(`person-${opened.grantId}`).click();
    await professionalPage.getByRole('button', { name: 'Start attendance' }).click();
    await expect(professionalPage.getByText(/Patient address:/u)).toBeVisible();
    const attendanceId = professionalPage.url().split('/').pop() ?? '';
    const signals = `${api}/v1/professional/attendances/${attendanceId}/signals`;
    const patientSignals = `${api}/v1/app/attendances/${attendanceId}/signals`;
    await expect.poll(async () => {
      const sent = await request.get(patientSignals, { headers: bearer(opened.patientToken) });
      const body = await sent.json() as { signals: { kind: string }[] };
      return body.signals.some((signal) => signal.kind === 'offer');
    }).toBe(true);

    let lost = 0;
    await professionalPage.route(signals, async (route) => {
      if (route.request().method() !== 'GET' || lost >= 2) {
        await route.continue();
        return;
      }
      lost += 1;
      await route.abort('failed');
    });
    await expect.poll(() => lost).toBe(2);
    const recovered = await professionalPage.waitForResponse((response) => (
      response.url() === signals && response.request().method() === 'GET'
    ));
    expect(recovered.status()).toBe(200);
    await expect(professionalPage.getByText('The direct connection did not open.')).toHaveCount(0);
    expect(errors).toEqual([]);

    // Hold one poll, end the access, leave the page, and let the real 404 arrive.
    await professionalPage.unroute(signals);
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let held = 0;
    await professionalPage.route(signals, async (route) => {
      held += 1;
      await gate;
      await route.continue();
    });
    await expect.poll(() => held).toBe(1);
    await home.click();
    await expect(professionalPage.getByTestId(`person-${opened.grantId}`)).toBeVisible();
    const ended = await db();
    try {
      await ended.query(
        "UPDATE nutrition_grants SET expires_at = now() - interval '1 minute' WHERE id = $1",
        [opened.grantId],
      );
    } finally {
      await ended.end();
    }
    const late = professionalPage.waitForResponse(signals);
    release();
    expect((await late).status()).toBe(404);
    // One poll interval and a margin: a poll left behind would ask again in this time.
    await professionalPage.waitForTimeout(1_500);
    expect(held).toBe(1);
    expect(errors).toEqual([]);
  } finally {
    await professionalPage.context().close();
  }
});

test('023/FR-014 leaving during the opening of a call stops the camera and the opening (XNU-437)', async ({
  browser, request,
}) => {
  test.setTimeout(240_000);
  const opened = await openProfessionalAttendance(browser, request);
  const { professionalPage } = opened;
  const errors: string[] = [];
  professionalPage.on('pageerror', (error) => errors.push(error.message));
  const home = professionalPage.getByRole('link', { name: 'Professional area home' });
  const person = professionalPage.getByTestId(`person-${opened.grantId}`);
  const signalsOf = async (id: string) => {
    const sent = await request.get(`${api}/v1/app/attendances/${id}/signals`, {
      headers: bearer(opened.patientToken),
    });
    return (await sent.json() as { signals: unknown[] }).signals;
  };
  const start = async () => {
    await person.click();
    await professionalPage.getByRole('button', { name: 'Start attendance' }).click();
    await expect(professionalPage.getByText(/Patient address:/u)).toBeVisible();
    return professionalPage.url().split('/').pop() ?? '';
  };
  try {
    // A canvas stands in for the camera, and the test answers the prompts. The development
    // build of React opens each page twice, so one visit can ask more than once.
    await professionalPage.evaluate(() => {
      const stand = window as unknown as {
        prompts: (() => void)[]; tracks: MediaStreamTrack[];
      };
      stand.tracks = [];
      stand.prompts = [];
      navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => {
        stand.prompts.push(() => {
          const stream = document.createElement('canvas').captureStream();
          stand.tracks.push(...stream.getTracks());
          resolve(stream);
        });
      });
    });
    const prompts = () => professionalPage.evaluate(
      () => (window as unknown as { prompts: unknown[] }).prompts.length,
    );
    const answer = () => professionalPage.evaluate(
      () => (window as unknown as { prompts: (() => void)[] }).prompts.splice(0)
        .forEach((prompt) => prompt()),
    );
    const states = () => professionalPage.evaluate(() => [...new Set(
      (window as unknown as { tracks: MediaStreamTrack[] }).tracks
        .map((track) => track.readyState),
    )]);

    // Left during the camera prompt: the camera that arrives late is stopped.
    await home.click();
    const first = await start();
    await expect.poll(prompts).toBeGreaterThan(0);
    await home.click();
    await expect(person).toBeVisible();
    await answer();
    await expect.poll(states).toEqual(['ended']);

    // Left during the first read of the attendance: the opening sends no offer.
    let release = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let reads = 0;
    await professionalPage.route(/\/v1\/professional\/attendances\/[0-9a-f-]{36}$/u, async (route) => {
      reads += 1;
      await gate;
      await route.continue();
    });
    const second = await start();
    await expect.poll(prompts).toBeGreaterThan(0);
    const before = reads;
    await answer();
    await expect.poll(() => reads).toBeGreaterThan(before);
    expect(await states()).toContain('live');
    await home.click();
    await expect(person).toBeVisible();
    release();
    await expect.poll(states).toEqual(['ended']);
    // Time for an offer that a discarded opening would send.
    await professionalPage.waitForTimeout(1_500);
    expect(await signalsOf(first)).toEqual([]);
    expect(await signalsOf(second)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await professionalPage.context().close();
  }
});
