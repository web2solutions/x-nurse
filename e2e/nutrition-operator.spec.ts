import { expect, test, type APIRequestContext } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { totp, withLaunchState } from './training-support';
import {
  api, bearer, createOperator, db, foodSnapshotFile, importFoods, member, operatorToken,
  resetAttempts, seedFood, signInCatalogEditorUi, site, ptSite,
} from './nutrition-support';

// 008/T-114: operator estimates, confirmations, and food creation on the backoffice.
// Real screens, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-012.1 a folate estimate inside the bounds waits apart until the operator accepts it', async ({ page }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Folato e2e',
      category: 'Vegetais',
      // Macro energy 40+40+90 = 170 kcal matches the declared calories, so the
      // vitamin estimate passes the calorie check of 008/FR-012.
      nutrients: {
        calories: 170, protein: 10, carbohydrate: 10, fat: 10, vitaminB9: null,
      },
    });
  } finally {
    await client.end();
  }
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId(`estimate-submit-${foodId}`)).toBeVisible();
  await page.getByTestId(`estimate-nutrient-${foodId}`).selectOption('vitaminB9');
  await page.getByTestId(`estimate-value-${foodId}`).fill('200');
  await page.getByTestId(`estimate-min-${foodId}`).fill('100');
  await page.getByTestId(`estimate-max-${foodId}`).fill('300');
  await page.getByTestId(`estimate-submit-${foodId}`).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId('estimate-vitaminB9')).toContainText('pendente');
  // The working value stays null while the estimate is pending (008/FR-012).
  const pending = await db();
  try {
    const nutrient = await pending.query<{ working: string | null }>(
      "SELECT working::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'vitaminB9'",
      [foodId],
    );
    expect(nutrient.rows[0]!.working).toBeNull();
  } finally {
    await pending.end();
  }

  await page.getByTestId('estimate-accept-vitaminB9').click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId('prov-field-vitaminB9')).toContainText('200');
});

test('AC-012.2 an estimate outside the bounds, or failing the calorie check, is refused', async ({ page }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Estimativa e2e',
      category: 'Outros',
      // Macro energy 4*10 + 4*10 + 9*10 = 170 kcal; a 900 estimate fails the check.
      nutrients: {
        calories: null, protein: 10, carbohydrate: 10, fat: 10,
      },
    });
  } finally {
    await client.end();
  }
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId(`estimate-submit-${foodId}`)).toBeVisible();

  await page.getByTestId(`estimate-nutrient-${foodId}`).selectOption('vitaminB9');
  await page.getByTestId(`estimate-value-${foodId}`).fill('500');
  await page.getByTestId(`estimate-min-${foodId}`).fill('100');
  await page.getByTestId(`estimate-max-${foodId}`).fill('300');
  await page.getByTestId(`estimate-submit-${foodId}`).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId(`estimate-error-${foodId}`)).toContainText(
    'A estimativa está fora dos limites enviados.',
  );
  await expect(page.getByTestId('estimate-vitaminB9')).toHaveCount(0);

  await page.getByTestId(`estimate-nutrient-${foodId}`).selectOption('calories');
  await page.getByTestId(`estimate-value-${foodId}`).fill('900');
  await page.getByTestId(`estimate-min-${foodId}`).fill('800');
  await page.getByTestId(`estimate-max-${foodId}`).fill('1000');
  await page.getByTestId(`estimate-submit-${foodId}`).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId(`estimate-error-${foodId}`)).toContainText(
    'A estimativa não passa na checagem de calorias.',
  );
  await expect(page.getByTestId('estimate-calories')).toHaveCount(0);
});

test('AC-012.2 an estimate for a nutrient that already has a value is refused and explained', async ({ page }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Nutriente cheio e2e',
      category: 'Outros',
      // Macro energy matches the declared calories; the refusal comes from the
      // nutrient already having a working value, not from the bounds or the check.
      nutrients: {
        calories: 110, protein: 10, carbohydrate: 10, fat: 10,
      },
    });
  } finally {
    await client.end();
  }
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId(`estimate-submit-${foodId}`)).toBeVisible();
  await page.getByTestId(`estimate-nutrient-${foodId}`).selectOption('calories');
  await page.getByTestId(`estimate-value-${foodId}`).fill('110');
  await page.getByTestId(`estimate-min-${foodId}`).fill('90');
  await page.getByTestId(`estimate-max-${foodId}`).fill('130');
  await page.getByTestId(`estimate-submit-${foodId}`).click();
  await confirmOfficeWrite(page);
  // The refusal is explained next to the form: estimates are only for missing data (008/FR-012).
  await expect(page.getByTestId(`estimate-error-${foodId}`)).toContainText(
    'Estimativas servem apenas para dados ausentes.',
  );
  await expect(page.getByTestId('estimate-calories')).toHaveCount(0);
  // The working value is untouched by the refused estimate.
  await expect(page.getByTestId('prov-field-calories')).toContainText('110');
});

test('AC-013.1 a signed-in member cannot create a shared food', async ({ request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'nocreate');
  const attempt = await request.post(`${api}/v1/admin/nutrition/foods`, {
    headers: bearer(a.token),
    data: {
      namePt: 'Alimento do membro',
      nameEn: null,
      category: 'Outros',
      servingUnit: 'g',
      servingSizeGrams: 100,
      nutrients: { calories: 10 },
    },
  });
  expect(attempt.status()).toBeGreaterThanOrEqual(400);
  expect(attempt.status()).toBeLessThan(500);

  const client = await db();
  try {
    const { rows } = await client.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM foods WHERE name_pt = $1',
      ['Alimento do membro'],
    );
    expect(rows[0]!.n).toBe(0);
  } finally {
    await client.end();
  }
});

test('AC-016.1 both calorie values are visible; confirming keeps the value through an import', async ({ page }) => {
  test.setTimeout(120_000);
  const sourceId = `conflict-${Date.now()}`;
  const client = await db();
  let foodId = '';
  try {
    // An imported food whose working calories diverged from the snapshot (008/AC-016.1).
    foodId = await seedFood(client, {
      namePt: 'Conflito e2e',
      category: 'Outros',
      sourceId,
      nutrients: { calories: 200 },
      snapshot: { calories: 100 },
    });
  } finally {
    await client.end();
  }
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  await page.getByTestId(`provenance-${foodId}`).click();
  const row = page.getByTestId('prov-field-calories');
  await expect(row).toContainText('200');
  await expect(row).toContainText('100');
  await expect(row).toContainText('em conflito');

  await page.getByTestId(`confirm-field-${foodId}`).selectOption('calories');
  await page.getByTestId(`confirm-chosen-${foodId}`).selectOption('working');
  await page.getByTestId(`confirm-save-${foodId}`).click();
  await confirmOfficeWrite(page);
  // The list reload remounts the row (its key carries the confirmed fields), closing
  // the panel; reopen it and the badge is there (same remount as the XNU-127 test).
  await expect(page.getByTestId(`provenance-panel-${foodId}`)).toHaveCount(0);
  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId('prov-field-calories')).toContainText('confirmado');
  // XNU-172 (decision 0019 item 14): the screen names the confirmer, and the row plus the
  // audit event are in Postgres.
  await expect(page.getByTestId('prov-confirmer-calories')).toContainText(email);
  const proof = await db();
  try {
    const stored = await proof.query<{
      confirmed_by: string; confirmed_at: Date; email: string;
    }>(
      `SELECT c.confirmed_by::text, c.confirmed_at, o.email
       FROM food_confirmations c JOIN operators o ON o.id = c.confirmed_by
       WHERE c.food_id = $1 AND c.field = 'calories'`,
      [foodId],
    );
    expect(stored.rows[0]!.email).toBe(email);
    const audited = await proof.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_events a
       JOIN operators o ON o.id::text = a.operator_id
       WHERE a.action = 'catalog:write' AND a.target = $1 AND o.email = $2 AND a.result = 'allowed'`,
      [`food:${foodId}:confirm`, email],
    );
    expect(audited.rows[0]!.n).toBe(1);
  } finally {
    await proof.end();
  }

  // A later import with yet another snapshot value keeps the confirmed working value.
  expect(importFoods(foodSnapshotFile([{
    sourceId,
    namePt: 'Conflito e2e',
    nameEn: null,
    category: 'Outros',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 300 },
  }]))).toContain('"upserts":1');

  const check = await db();
  try {
    const nutrient = await check.query<{ snapshot: string; working: string }>(
      "SELECT snapshot::text, working::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'calories'",
      [foodId],
    );
    expect(Number(nutrient.rows[0]!.working)).toBe(200);
    expect(Number(nutrient.rows[0]!.snapshot)).toBe(300);
  } finally {
    await check.end();
  }
});

test('XNU-117 the operator accepts a calorie correction and the snapshot stays', async ({ page }) => {
  test.setTimeout(120_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Correção de caloria e2e',
      category: 'Outros',
      flags: ['calorie-mismatch'],
      nutrients: {
        calories: 10,
        protein: 20,
        carbohydrate: 0,
        fat: 0,
      },
      snapshot: {
        calories: 10,
        protein: 20,
        carbohydrate: 0,
        fat: 0,
      },
    });
  } finally {
    await client.end();
  }
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  await page.getByTestId(`provenance-${foodId}`).click();
  await page.getByTestId(`calorie-correction-value-${foodId}`).fill('80');
  const saved = page.waitForResponse((res) => {
    const post = res.request().method() === 'POST' && res.status() === 200;
    return post && res.url().includes('/calories');
  });
  await page.getByTestId(`calorie-correction-save-${foodId}`).click();
  await confirmOfficeWrite(page);
  await saved;
  await expect(page.getByTestId(`provenance-panel-${foodId}`)).toHaveCount(0);
  await page.getByTestId(`provenance-${foodId}`).click();
  const row = page.getByTestId('prov-field-calories');
  await expect(row).toContainText('80');
  await expect(row).toContainText('10');
  await expect(row).toContainText('confirmado');
  await expect(page.getByTestId(`calorie-correction-${foodId}`)).toHaveCount(0);
  await expect(page.getByTestId(`provenance-flags-${foodId}`)).toContainText('Calorias divergentes');

  const check = await db();
  try {
    const nutrient = await check.query<{ snapshot: string; working: string }>(
      "SELECT snapshot::text, working::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'calories'",
      [foodId],
    );
    expect(Number(nutrient.rows[0]!.working)).toBe(80);
    expect(Number(nutrient.rows[0]!.snapshot)).toBe(10);
    const flagged = await check.query<{ flags: string[] }>(
      'SELECT flags FROM foods WHERE id = $1',
      [foodId],
    );
    expect(flagged.rows[0]!.flags).toContain('calorie-mismatch');
  } finally {
    await check.end();
  }
});

// XNU-127 (003/FR-031, 008/FR-014): confirmation is not limited to conflicts.
test('XNU-127 a non-conflicted value confirms and publishes', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  // Create the food through the real editor UI, with nutrients and no conflict.
  const name = `Confirmação direta e2e ${Date.now()}`;
  await page.getByRole('button', { name: 'Novo alimento' }).click();
  await page.getByTestId('create-name-pt').fill(name);
  await page.getByTestId('create-category').selectOption('Outros');
  await page.getByTestId('create-serving-unit').selectOption('g');
  await page.getByTestId('create-serving-size').fill('100');
  await page.getByTestId('create-nutrient-calories').fill('170');
  await page.getByTestId('create-nutrient-protein').fill('10');
  const created = page.waitForResponse(
    (res) => res.url().includes('/admin/nutrition/foods')
      && res.request().method() === 'POST'
      && res.ok(),
  );
  await page.getByTestId('create-submit').click();
  await confirmOfficeWrite(page);
  await created;

  const client = await db();
  let foodId = '';
  try {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM foods WHERE name_pt = $1',
      [name],
    );
    expect(rows).toHaveLength(1);
    foodId = rows[0]!.id;
  } finally {
    await client.end();
  }

  await expect(page.getByTestId(`food-row-${foodId}`)).toBeVisible();
  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId('prov-field-protein')).toBeVisible();
  await expect(page.getByTestId('prov-field-protein')).not.toContainText('em conflito');
  // The non-conflicted field is offered for confirmation (was: only conflicts, XNU-127).
  await page.getByTestId(`confirm-field-${foodId}`).selectOption('protein');
  await page.getByTestId(`confirm-chosen-${foodId}`).selectOption('working');
  const confirmed = page.waitForResponse(
    (res) => res.url().includes('/confirm') && res.status() === 200,
  );
  await page.getByTestId(`confirm-save-${foodId}`).click();
  await confirmOfficeWrite(page);
  await confirmed;
  // The list reload remounts the row (its key carries the confirmed fields), closing the
  // panel; reopen it and the badge is there.
  await expect(page.getByTestId(`provenance-panel-${foodId}`)).toHaveCount(0);
  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId('prov-field-protein')).toContainText('confirmado');

  // Persistence in Postgres.
  const check = await db();
  try {
    const { rows } = await check.query<{ field: string }>(
      'SELECT field FROM food_confirmations WHERE food_id = $1',
      [foodId],
    );
    expect(rows.map((row) => row.field)).toContain('protein');
  } finally {
    await check.end();
  }

  // Publication rule (008/FR-014): with the launch switch on, the confirmed value shows and
  // the still unconfirmed calorie is omitted. The switch is shared across parallel workers,
  // so the read holds it through withLaunchState.
  await withLaunchState(true, async () => {
    const res = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain('Proteína');
    expect(html).not.toContain('Calorias');
  });
});

test('AC-016.2 a catalog editor is denied the member diary', async ({ request }) => {
  test.setTimeout(120_000);
  const email = createOperator('catalog editor');
  const token = await operatorToken(request, email);
  const denied = await request.get(`${api}/v1/app/nutrition/diary`, { headers: bearer(token) });
  expect(denied.status()).toBe(401);
  const body = await denied.text();
  expect(body).not.toContain('entries');
});

/** Signs in a role that must enroll the second factor at first sign-in (003/FR-002). */
async function enrolledToken(request: APIRequestContext, email: string): Promise<string> {
  const first = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email, password: 'operator long password' },
  });
  const enroll = await first.json() as { status: string; ticket: string; secret: string };
  expect(enroll.status).toBe('enroll');
  const enrolled = await request.post(`${api}/v1/admin/auth/enroll`, {
    data: { ticket: enroll.ticket, code: totp(enroll.secret) },
  });
  expect(enrolled.status()).toBe(200);
  return (await enrolled.json() as { token: string }).token;
}

// 003 section 6.1: catalog work belongs to the super admin and the catalog editor; support only
// reads the product catalog and never touches the shared food catalog.
test('XNU-67 the super admin works the food catalog and support is denied it', async ({ request }) => {
  test.setTimeout(120_000);
  const admin = await enrolledToken(request, createOperator('super admin'));
  const listed = await request.get(`${api}/v1/admin/nutrition/foods`, { headers: bearer(admin) });
  expect(listed.status()).toBe(200);
  expect(Array.isArray((await listed.json() as { foods: unknown[] }).foods)).toBe(true);

  const support = await enrolledToken(request, createOperator('support'));
  const denied = await request.get(`${api}/v1/admin/nutrition/foods`, { headers: bearer(support) });
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toEqual({ code: 'role_denied', fields: [] });
});

// XNU-123: the provenance screen differentiates manual creation from import with real
// evidence (food_source_ids), never inferring origin from snapshot existence.
test('XNU-123 a manually created food shows manual origin and no imported badge; an imported food shows real import evidence', async ({ page }) => {
  test.setTimeout(120_000);
  const name = `Proveniência manual ${Date.now()}`;
  const importedName = `Proveniência importada ${Date.now()}`;
  const sourceId = `prov-${Date.now()}`;
  const client = await db();
  let importedId = '';
  try {
    importedId = await seedFood(client, {
      namePt: importedName,
      category: 'Outros',
      sourceId,
      nutrients: { calories: 200 },
      snapshot: { calories: 100 },
    });
  } finally {
    await client.end();
  }
  const email = createOperator('catalog editor');
  await signInCatalogEditorUi(page, email);

  // Create a food by hand through the real backoffice form (008/FR-013).
  await page.getByRole('button', { name: 'Novo alimento' }).click();
  await page.getByTestId('create-name-pt').fill(name);
  await expect(page.getByTestId('create-category')).toHaveValue('');
  await expect(page.getByTestId('create-serving-unit')).toHaveValue('');
  await page.getByTestId('create-category').selectOption('Outros');
  await page.getByTestId('create-serving-unit').selectOption('g');
  await page.getByTestId('create-serving-size').fill('100');
  await page.getByTestId('create-nutrient-calories').fill('88');
  await page.getByTestId('create-nutrient-protein').fill('9');
  await page.getByTestId('create-nutrient-carbohydrate').fill('0');
  await page.getByTestId('create-nutrient-fat').fill('3');
  const created = page.waitForResponse(
    (res) => res.url().includes('/admin/nutrition/foods')
      && res.request().method() === 'POST'
      && res.ok(),
  );
  await page.getByTestId('create-submit').click();
  await confirmOfficeWrite(page);
  await created;

  const client2 = await db();
  let foodId = '';
  try {
    const { rows } = await client2.query<{ id: string }>(
      'SELECT id FROM foods WHERE name_pt = $1 ORDER BY created_at DESC LIMIT 1',
      [name],
    );
    foodId = rows[0]!.id;
    // Real Postgres evidence: no import ever touched this row (XNU-123).
    const source = await client2.query(
      'SELECT count(*)::int AS n FROM food_source_ids WHERE food_id = $1',
      [foodId],
    );
    expect(source.rows[0]!.n).toBe(0);
    const snapshot = await client2.query<{ snapshot: string | null }>(
      "SELECT snapshot::text FROM food_nutrients WHERE food_id = $1 AND nutrient = 'calories'",
      [foodId],
    );
    expect(snapshot.rows[0]!.snapshot).toBeNull();
  } finally {
    await client2.end();
  }

  await expect(page.getByTestId(`food-row-${foodId}`)).toBeVisible();
  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId(`provenance-origin-manual-${foodId}`))
    .toContainText('criado manualmente');
  await expect(page.getByTestId(`provenance-origin-imported-${foodId}`)).toHaveCount(0);
  const caloriesRow = page.getByTestId('prov-field-calories');
  await expect(caloriesRow).toContainText('88');
  await expect(caloriesRow).toContainText('valor de trabalho');
  await expect(caloriesRow).not.toContainText('importado');

  // The imported food carries the source id as real evidence and keeps the badge.
  await page.getByTestId(`provenance-${importedId}`).click();
  const importedPanel = page.getByTestId(`provenance-panel-${importedId}`);
  await expect(importedPanel.getByTestId(`provenance-origin-imported-${importedId}`))
    .toContainText('importado');
  await expect(importedPanel.getByTestId('prov-field-calories')).toContainText('importado');
});
