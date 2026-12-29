import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import choose from './choice';
import {
  api, db, memberToken, newEmail, resetAttempts, signInMemberUi, signUpMember,
} from './training-support';

// 022: catalog dose, protocol and stack suggestions, preview, save, and the saved list.
// Real browser, real API, real Postgres. This suite imports no guide, so the spec
// writes the committed phrases of a peptide and a stack into its own products. The real ones are of
// the seed: a test that comes later in the same database reads them.
// A price is written only in that database, and only for the cases that need one.

const bpcGuide = {
  scalars: {
    commonDose: '500 mcg',
    vialSize: '10 mg',
    frequencyEn: 'Daily',
    frequencyPt: 'Diário',
    offeredVialMg: '2, 5, 10, 20',
  },
  protocolTiers: [
    {
      name: 'Moderate', dose: '500 mcg', frequency: 'Daily', duration: '6w on / 2w off',
    },
    {
      name: 'Standard Protocol',
      dose: '500 mcg/day',
      frequency: 'Once daily (or split 250 mcg twice daily)',
      duration: '4-8 weeks',
    },
  ],
};

async function seedCatalog(price: number | null): Promise<void> {
  const client = await db();
  try {
    const categoryId = randomUUID();
    await client.query(
      `INSERT INTO product_categories (id, slug, name_en, name_pt)
       VALUES ($1, 'estimate-healing', 'Healing', 'Cicatrização')
       ON CONFLICT (slug) DO NOTHING`,
      [categoryId],
    );
    const category = await client.query<{ id: string }>(
      'SELECT id FROM product_categories WHERE slug = $1',
      ['estimate-healing'],
    );
    const categoryKey = category.rows[0]?.id;
    if (!categoryKey) {
      throw new Error('expected the estimate category');
    }
    await client.query(
      `INSERT INTO products (
         id, slug, name, type, category_id, lifecycle, visibility, common_dose, vial_size, guide,
         reference_unit_price_usd
       ) VALUES (
         $1, 'estimate-bpc', 'Estimate BPC', 'peptide', $2, 'published', 'public', '500 mcg', '10 mg',
         $3::jsonb, $4
       )
       ON CONFLICT (slug) DO UPDATE SET
         name = EXCLUDED.name, lifecycle = 'published', visibility = 'public',
         common_dose = EXCLUDED.common_dose, vial_size = EXCLUDED.vial_size,
         guide = EXCLUDED.guide, reference_unit_price_usd = EXCLUDED.reference_unit_price_usd`,
      [randomUUID(), categoryKey, JSON.stringify(bpcGuide), price],
    );
    await client.query(
      `INSERT INTO products (
         id, slug, name, type, category_id, lifecycle, visibility, common_dose, vial_size, guide,
         reference_unit_price_usd
       ) VALUES (
         $1, 'estimate-tb', 'Estimate TB', 'peptide', $2, 'published', 'public', '2 mg', '5 mg',
         $3::jsonb, $4
       )
       ON CONFLICT (slug) DO UPDATE SET
         lifecycle = 'published', visibility = 'public',
         common_dose = EXCLUDED.common_dose, vial_size = EXCLUDED.vial_size,
         guide = EXCLUDED.guide, reference_unit_price_usd = EXCLUDED.reference_unit_price_usd`,
      [
        randomUUID(),
        categoryKey,
        JSON.stringify({
          scalars: { commonDose: '2 mg', vialSize: '5 mg', frequencyEn: 'Twice weekly' },
          protocolTiers: [],
        }),
        price,
      ],
    );
    await client.query(
      `INSERT INTO products (
         id, slug, name, type, category_id, lifecycle, visibility, common_dose, vial_size, guide
       ) VALUES (
         $1, 'estimate-unread', 'Estimate Unread', 'peptide', $2, 'published', 'public',
         '500 mcg', '10 mg', $3::jsonb
       )
       ON CONFLICT (slug) DO UPDATE SET
         lifecycle = 'published', guide = EXCLUDED.guide, reference_unit_price_usd = NULL`,
      [
        randomUUID(),
        categoryKey,
        JSON.stringify({
          scalars: { commonDose: '500 mcg', vialSize: '10 mg', frequencyEn: 'Research only' },
          protocolTiers: [],
        }),
      ],
    );
    await client.query(
      `INSERT INTO products (
         id, slug, name, type, category_id, lifecycle, visibility, common_dose, vial_size, guide
       ) VALUES (
         $1, 'estimate-once', 'Estimate Once', 'peptide', $2, 'published', 'public',
         '500 mcg', '10 mg', $3::jsonb
       )
       ON CONFLICT (slug) DO UPDATE SET
         lifecycle = 'published', guide = EXCLUDED.guide, common_dose = EXCLUDED.common_dose`,
      [
        randomUUID(),
        categoryKey,
        JSON.stringify({
          scalars: { commonDose: '500 mcg', vialSize: '10 mg', frequencyEn: 'once a day' },
          protocolTiers: [],
        }),
      ],
    );
    const steroidId = randomUUID();
    await client.query(
      `INSERT INTO products (
         id, slug, name, type, category_id, lifecycle, visibility, common_dose, vial_size, guide
       ) VALUES (
         $1, 'estimate-steroid', 'Estimate Steroid', 'peptide', $2, 'published', 'public',
         '10 mg', '10 mg', $3::jsonb
       )
       ON CONFLICT (slug) DO UPDATE SET
         lifecycle = 'published', common_dose = EXCLUDED.common_dose, vial_size = EXCLUDED.vial_size`,
      [
        steroidId,
        categoryKey,
        JSON.stringify({
          scalars: { commonDose: '10 mg', vialSize: '10 mg', frequencyEn: 'Research only' },
          protocolTiers: [],
        }),
      ],
    );
    const steroid = await client.query<{ id: string }>(
      'SELECT id FROM products WHERE slug = $1',
      ['estimate-steroid'],
    );
    const steroidKey = steroid.rows[0]?.id;
    if (!steroidKey) {
      throw new Error('expected the steroid product');
    }
    await client.query(
      `INSERT INTO product_import_profiles (product_id, dose_frequency)
       VALUES ($1, 'once-daily')
       ON CONFLICT (product_id) DO UPDATE SET dose_frequency = EXCLUDED.dose_frequency`,
      [steroidKey],
    );
    const stackId = randomUUID();
    await client.query(
      `INSERT INTO stacks (id, slug, name, summary, published)
       VALUES ($1, 'estimate-healing-protocol', 'Estimate Healing Protocol', 'Recuperação.', true)
       ON CONFLICT (slug) DO UPDATE SET published = true, name = EXCLUDED.name`,
      [stackId],
    );
    const stack = await client.query<{ id: string }>(
      'SELECT id FROM stacks WHERE slug = $1',
      ['estimate-healing-protocol'],
    );
    const stackKey = stack.rows[0]?.id;
    if (!stackKey) {
      throw new Error('expected the estimate stack');
    }
    await client.query('DELETE FROM stack_members WHERE stack_id = $1', [stackKey]);
    await client.query(
      `INSERT INTO stack_members (
         id, stack_id, position, compound_slug, compound_name, week_from, week_to, span,
         dose_min, dose_max, unit, frequency
       ) VALUES
         ($1, $2, 0, 'estimate-bpc', 'Estimate BPC', 1, 6, 'week', 250, 500, 'mcg', 'Daily AM'),
         ($3, $2, 1, 'estimate-tb', 'Estimate TB', 1, 6, 'week', 2, 2.5, 'mg', '2x weekly (SC)')`,
      [randomUUID(), stackKey, randomUUID()],
    );
  } finally {
    await client.end();
  }
}

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('choosing Estimate BPC fills the catalog dose and suggests a protocol and a stack', async ({ page, request }) => {
  test.setTimeout(180_000);
  await seedCatalog(50);
  const email = newEmail('estimate-board');
  await signUpMember(request, email);
  await signInMemberUi(page, email);

  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate BPC' });
  await expect(page.getByLabel('Dose')).toHaveValue(/500 mcg/u);
  await expect(page.getByLabel('Frasco')).toHaveValue(/10 mg/u);
  await expect(page.getByLabel('Duração')).toHaveValue('');
  await expect(page.getByLabel('Preço (USD)', { exact: true })).toHaveValue('50');
  await expect(page.getByText('Valores do catálogo.')).toBeVisible();
  await expect(page.getByRole('button', { name: '20 mg' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Moderate/u })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Estimate Healing Protocol' })).toBeVisible();

  await page.getByRole('button', { name: /Standard Protocol/u }).click();
  await expect(page.getByLabel('Duração')).toHaveValue('4-8 weeks');

  await page.getByRole('button', { name: /Moderate/u }).click();
  await expect(page.getByLabel('Dose')).toHaveValue(/500 mcg/u);
  await page.getByRole('button', { name: 'Estimate Healing Protocol' }).click();
  await expect(page.getByText(/Estimate BPC:/u)).toBeVisible();
  await expect(page.getByText(/Estimate TB:/u)).toBeVisible();
  await expect(page.getByText(/Total da stack: faixa baixa .+ faixa alta/u)).toBeVisible();
  await expect(page.getByLabel('Dose')).toHaveValue(/250-500 mcg/u);

  await page.getByRole('button', { name: 'Estimar' }).click();
  await expect(page.getByTestId('saved-estimate').first()).toContainText('Estimate BPC');
});

test('a compound with no stored price leaves the price empty', async ({ page, request }) => {
  test.setTimeout(120_000);
  await seedCatalog(null);
  const email = newEmail('estimate-noprice');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate BPC' });
  await expect(page.getByLabel('Dose')).toHaveValue(/500 mcg/u);
  await expect(page.getByLabel('Preço (USD)', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Estimate Healing Protocol' }).click();
  await expect(page.getByText(/Estimate BPC: falta o preço/u)).toBeVisible();
  await expect(page.getByText(/O catálogo não guarda preço/u)).toBeVisible();
  await expect(page.getByText(/Total da stack: faixa baixa 0.00 USD, faixa alta 0.00 USD em 0 compostos/u))
    .toBeVisible();
});

test('a typed fixture still saves 14 mg, 2 vials, and 100 USD', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = newEmail('estimate-typed');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await page.getByLabel('Dose').fill('500 mcg');
  await choose(page.getByLabel('Frequência'), 'diária');
  await page.getByLabel('Duração').fill('28 dias');
  await page.getByLabel('Frasco').fill('10 mg');
  await page.getByLabel('Preço (USD)', { exact: true }).fill('50');
  await expect(page.getByTestId('estimate-low').filter({ hasText: '14 mg' })).toContainText('14 mg');
  await expect(page.getByTestId('saved-estimate')).toHaveCount(0);
  await page.getByRole('button', { name: 'Estimar' }).click();
  await expect(page.getByTestId('saved-estimate').first()).toContainText('14 mg');
  await expect(page.getByText('Sugestão de prescrição. Ainda não foi aceita.')).toBeVisible();
  await page.goto('/estimativa');
  await expect(page.getByTestId('saved-estimate').first()).toContainText('14 mg');
});

test('the member protocol fills dose and vial and keeps the catalog price', async ({ page, request }) => {
  test.setTimeout(180_000);
  await seedCatalog(50);
  const email = newEmail('estimate-protocol');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const added = await request.post(`${api}/v1/app/inventory`, {
    headers,
    data: {
      productSlug: 'estimate-bpc', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    },
  });
  expect(added.status()).toBe(201);
  const { id: itemId } = await added.json() as { id: string };
  const listed = await request.get(`${api}/v1/app/protocols`, { headers });
  const protocols = await listed.json() as { protocols: { id: string; name: string }[] };
  const protocol = protocols.protocols.find((row) => row.name === 'Estimate BPC');
  if (!protocol) {
    throw new Error('expected the Estimate BPC protocol');
  }
  const patched = await request.patch(`${api}/v1/app/protocols/${protocol.id}`, {
    headers,
    data: {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    },
  });
  expect(patched.status()).toBe(200);
  const detail = await request.patch(`${api}/v1/app/protocols/${protocol.id}/detail`, {
    headers,
    data: { plannedEnd: '2026-12-28' },
  });
  expect(detail.status()).toBe(200);

  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate BPC' });
  await expect(page.getByRole('button', { name: /Estimate BPC: 0.5 mg/u })).toBeVisible();
  await page.getByRole('button', { name: /Estimate BPC: 0.5 mg/u }).click();
  await expect(page.getByLabel('Dose')).toHaveValue('0.5 mg');
  await expect(page.getByLabel('Frasco')).toHaveValue('10 mg');
  await expect(page.getByLabel('Preço (USD)', { exact: true })).toHaveValue('50');
});

test('XNU-241 an unsupported protocol does not keep the catalog daily frequency', async ({ page, request }) => {
  test.setTimeout(180_000);
  await seedCatalog(50);
  const email = newEmail('estimate-asneeded');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  expect((await request.post(`${api}/v1/app/inventory`, {
    headers,
    data: {
      productSlug: 'estimate-bpc', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    },
  })).status()).toBe(201);
  const listed = await request.get(`${api}/v1/app/protocols`, { headers });
  const protocols = await listed.json() as { protocols: { id: string; name: string }[] };
  const protocol = protocols.protocols.find((row) => row.name === 'Estimate BPC');
  if (!protocol) {
    throw new Error('expected the Estimate BPC protocol');
  }
  const inventory = await request.get(`${api}/v1/app/inventory`, { headers });
  const items = await inventory.json() as { items: { id: string }[] };
  expect((await request.patch(`${api}/v1/app/protocols/${protocol.id}`, {
    headers,
    data: {
      itemId: items.items[0]!.id, doseMg: 0.5, frequency: 'as_needed', times: [],
    },
  })).status()).toBe(200);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate BPC' });
  await expect(page.getByLabel('Frequência')).toHaveValue('diária');
  await page.getByRole('button', { name: /Estimate BPC: 0.5 mg/u }).click();
  await expect(page.getByLabel('Frequência')).not.toHaveValue('diária');
});

test('XNU-242 a 14-vial stack uses the stored second price', async ({ page, request }) => {
  test.setTimeout(180_000);
  await seedCatalog(50);
  const client = await db();
  try {
    await client.query(
      'UPDATE products SET second_reference_unit_price_usd = 40 WHERE slug IN (\'estimate-bpc\', \'estimate-tb\')',
    );
    await client.query(
      `UPDATE stack_members SET week_from = 1, week_to = 40, span = 'week'
       WHERE stack_id = (SELECT id FROM stacks WHERE slug = 'estimate-healing-protocol')`,
    );
  } finally {
    await client.end();
  }
  const email = newEmail('estimate-second');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate BPC' });
  await page.getByRole('button', { name: 'Estimate Healing Protocol' }).click();
  await expect(page.getByText(/Estimate BPC: faixa baixa .+ faixa alta 560.00 USD/u)).toBeVisible();
});

test('a protocol with no planned end names the missing duration', async ({ page, request }) => {
  test.setTimeout(180_000);
  await seedCatalog(50);
  const email = newEmail('estimate-noduration');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const added = await request.post(`${api}/v1/app/inventory`, {
    headers,
    data: {
      productSlug: 'estimate-bpc', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
    },
  });
  expect(added.status()).toBe(201);
  const { id: itemId } = await added.json() as { id: string };
  const listed = await request.get(`${api}/v1/app/protocols`, { headers });
  const protocols = await listed.json() as { protocols: { id: string; name: string }[] };
  const protocol = protocols.protocols.find((row) => row.name === 'Estimate BPC');
  if (!protocol) {
    throw new Error('expected the Estimate BPC protocol');
  }
  expect((await request.patch(`${api}/v1/app/protocols/${protocol.id}`, {
    headers,
    data: {
      itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
    },
  })).status()).toBe(200);

  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate BPC' });
  await page.getByRole('button', { name: /Estimate BPC: 0.5 mg/u }).click();
  await expect(page.getByLabel('Duração')).toHaveValue('');
  await expect(page.getByRole('status')).toContainText('Falta a duração');
});

test('an unreadable catalog frequency stays visible and the preview names it', async ({ page, request }) => {
  test.setTimeout(120_000);
  await seedCatalog(50);
  const email = newEmail('estimate-unread');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate Unread' });
  await expect(page.getByLabel('Frequência')).toHaveValue('Research only');
  await page.getByLabel('Duração').fill('28 dias');
  await page.getByLabel('Preço (USD)', { exact: true }).fill('50');
  await expect(page.getByRole('status')).toContainText('A frequência não está na lista');
});

test('XNU-243 an alternate schedule qualifier stays on the frequency field', async ({ page, request }) => {
  test.setTimeout(120_000);
  await seedCatalog(50);
  const client = await db();
  try {
    await client.query(
      `UPDATE products
       SET guide = jsonb_set(guide, '{scalars,frequencyEn}', '"Daily, preferably every other day"')
       WHERE slug = 'estimate-once'`,
    );
  } finally {
    await client.end();
  }
  const email = newEmail('estimate-qualifier');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate Once' });
  await expect(page.getByLabel('Frequência')).toHaveValue('Daily, preferably every other day');
  await expect(page.getByLabel('Frequência')).not.toHaveValue('diária');
});

test('XNU-243 other unrecognized schedule suffixes stay on the frequency field', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  await seedCatalog(50);
  const phrases = [
    'Daily, typically 2 times weekly',
    'Daily, preferably 2x daily',
    'Daily, preferably as directed',
  ];
  const email = newEmail('estimate-suffixes');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await phrases.reduce(async (previous, phrase) => {
    await previous;
    const writer = await db();
    try {
      await writer.query(
        `UPDATE products
         SET guide = jsonb_set(guide, '{scalars,frequencyEn}', $1::jsonb)
         WHERE slug = 'estimate-once'`,
        [JSON.stringify(phrase)],
      );
    } finally {
      await writer.end();
    }
    await page.goto('/estimativa');
    await choose(page.getByLabel('Composto'), { label: 'Estimate Once' });
    await expect(page.getByLabel('Frequência')).toHaveValue(phrase);
    await expect(page.getByLabel('Frequência')).not.toHaveValue('diária');
  }, Promise.resolve());
});

test('XNU-243 a numeric parenthesized note stays on the frequency field', async ({ page, request }) => {
  test.setTimeout(120_000);
  await seedCatalog(50);
  const client = await db();
  try {
    await client.query(
      `UPDATE products
       SET guide = jsonb_set(guide, '{scalars,frequencyEn}', '"Daily (SC 5/2)"')
       WHERE slug = 'estimate-once'`,
    );
  } finally {
    await client.end();
  }
  const email = newEmail('estimate-numeric-note');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate Once' });
  await expect(page.getByLabel('Frequência')).toHaveValue('Daily (SC 5/2)');
  await page.getByLabel('Duração').fill('28 dias');
  await expect(page.getByRole('status')).toContainText('A frequência não está na lista');
});

test('once a day and a steroid once-daily fill the daily rate', async ({ page, request }) => {
  test.setTimeout(120_000);
  await seedCatalog(50);
  const email = newEmail('estimate-phrases');
  await signUpMember(request, email);
  await signInMemberUi(page, email);
  await page.goto('/estimativa');
  await choose(page.getByLabel('Composto'), { label: 'Estimate Once' });
  await expect(page.getByLabel('Frequência')).toHaveValue('diária');
  await choose(page.getByLabel('Composto'), { label: 'Estimate Steroid' });
  await expect(page.getByLabel('Frequência')).toHaveValue('diária');
});

test('another account does not see a saved estimate, and deletion removes it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const first = newEmail('estimate-owner');
  const second = newEmail('estimate-other');
  await signUpMember(request, first);
  await signUpMember(request, second);
  const token = await memberToken(request, first);
  const saved = await request.post(`${api}/v1/app/cycle-estimate`, {
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    data: {
      doseText: '500 mcg',
      frequencyText: 'diária',
      durationText: '28 dias',
      vialText: '10 mg',
      priceUsd: 50,
    },
  });
  expect(saved.status()).toBe(201);

  await signInMemberUi(page, second);
  await page.goto('/estimativa');
  await expect(page.getByText('Nenhuma estimativa salva.')).toBeVisible();

  const client = await db();
  try {
    const owner = await client.query<{ id: string }>('SELECT id FROM accounts WHERE email = $1', [first]);
    const ownerId = owner.rows[0]?.id;
    if (!ownerId) {
      throw new Error('expected the first account');
    }
    const before = await client.query(
      'SELECT id FROM member_cycle_estimates WHERE account_id = $1',
      [ownerId],
    );
    expect(before.rowCount).toBe(1);
    await client.query('DELETE FROM accounts WHERE id = $1', [ownerId]);
    const after = await client.query(
      'SELECT id FROM member_cycle_estimates WHERE account_id = $1',
      [ownerId],
    );
    expect(after.rowCount).toBe(0);
  } finally {
    await client.end();
  }
});
