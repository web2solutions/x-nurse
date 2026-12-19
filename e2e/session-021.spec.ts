import { expect, test } from '@playwright/test';
import { origins } from './origins';
import {
  accountId, api, db, member, seedFood, site,
} from './nutrition-support';

const glance = { width: 1280, height: 800 };

test('021 food list, harm control, notice, and consented recording', async ({ page, request }) => {
  test.setTimeout(180_000);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Grão da sessão',
      category: 'Grãos',
      nutrients: {
        calories: 120, protein: 8, carbohydrate: 22, fat: 2,
      },
    });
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
    await page.getByRole('link', { name: 'Mais proteína' }).click();
    const cards = page.locator('[data-design="food-card"]');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThan(0);
    await expect(cards.first().getByText('Grãos')).toBeVisible();
    const categories = await cards.locator('p').allTextContents();
    expect(categories.filter((text) => text === 'Grãos')).toHaveLength(count);
    await expect(page.getByText('Baixo índice glicêmico')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    const opening = page.locator('[data-list-opening="food"]');
    const header = page.locator('header[data-design="public-shell"]');
    const headerBox = await header.boundingBox();
    const openingBox = await opening.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(openingBox).not.toBeNull();
    expect(openingBox!.y).toBeGreaterThanOrEqual((headerBox!.y + headerBox!.height) - 1);
    expect(openingBox!.y + openingBox!.height).toBeLessThanOrEqual(glance.height + 1);

    await page.goto(`${site}/`);
    await expect(page.getByRole('navigation', { name: 'Principal' })).not.toContainText('Insumos');
    await expect(page.getByText('Conteúdo informativo.')).toHaveCount(0);

    const redirected = await page.goto(`${site}/insumos`);
    expect(redirected?.url()).toContain('/controle-de-danos');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Controle de danos');
    await expect(page.getByRole('link', { name: 'Atendimento' })).toHaveCount(0);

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
    expect(origins.site).toBe(site);
  } finally {
    const cleanup = await db();
    try {
      await cleanup.query('DELETE FROM foods WHERE id = $1', [foodId]);
    } finally {
      await cleanup.end();
    }
  }
});
