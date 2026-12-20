import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { origins } from './origins';
import {
  accountId, api, db, member, seedFood, signInMemberUi, site,
} from './nutrition-support';
import { publishProduct } from './support';

const glance = { width: 1280, height: 800 };

test('023 food list, harm control, notice, and consented recording', async ({ page, request }) => {
  test.setTimeout(180_000);
  const client = await db();
  let foodId = '';
  let steroid: Awaited<ReturnType<typeof publishProduct>> | null = null;
  const recipeId = randomUUID();
  try {
    foodId = await seedFood(client, {
      namePt: 'Grão da sessão',
      category: 'Grãos',
      nutrients: {
        calories: 120, protein: 8, carbohydrate: 22, fat: 2,
      },
      confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
    });
    await client.query(
      `INSERT INTO diet_pages (slug, name, summary, body, sort)
       VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem carne.', 6)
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
      `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, grams)
       VALUES ($1, 1, $2, 100)`,
      [recipeId, foodId],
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
    const header = page.locator('header[data-design="public-shell"]');
    const headerBox = await header.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThan(80);
    await page.getByRole('link', { name: 'Mais proteína' }).click();
    const cards = page.locator('[data-design="food-card"]');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(String(count));
    await expect(cards.first().locator('p').first()).toHaveText('Grãos');
    const categories = await cards.locator('p').allTextContents();
    expect(categories.filter((text) => text === 'Grãos')).toHaveLength(count);
    await expect(page.getByText('Baixo índice glicêmico')).toHaveCount(0);
    await page.goto(`${site}/alimentos?q=${encodeURIComponent('Grão da sessão')}`);
    await expect(page.locator('[data-design="food-card"]').getByText('Vegana')).toBeVisible();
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

    const redirected = await page.goto(`${site}/insumos`);
    expect(redirected?.url()).toContain('/controle-de-danos');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Controle de danos');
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
    expect(created.status(), await created.text()).toBe(201);
    const attendance = await created.json() as { id: string };
    const oneConsent = await request.post(
      `${api}/v1/app/attendances/${attendance.id}/consent`,
      { headers: { authorization: `Bearer ${professional.token}` } },
    );
    expect(oneConsent.status()).toBe(200);
    const refused = await request.post(
      `${api}/v1/app/attendances/${attendance.id}/recording`,
      {
        headers: {
          authorization: `Bearer ${professional.token}`,
          'content-type': 'application/json',
        },
        data: { recording: 'dGVzdGU=' },
      },
    );
    expect(refused.status()).toBe(409);
    await signInMemberUi(page, professional.email);
    await page.goto(`${origins.web}/atendimento/${attendance.id}`);
    await expect(page.getByRole('heading', { name: 'Atendimento' })).toBeVisible();
    await page.getByRole('button', { name: 'Gravar' }).click();
    await expect(page.getByText('A gravação espera o sim das duas partes.')).toBeVisible();
    expect(origins.site).toBe(site);
  } finally {
    if (steroid) await steroid.archive();
    const cleanup = await db();
    try {
      await cleanup.query('DELETE FROM catalog_recipes WHERE id = $1', [recipeId]);
      await cleanup.query('DELETE FROM foods WHERE id = $1', [foodId]);
    } finally {
      await cleanup.end();
    }
  }
});
