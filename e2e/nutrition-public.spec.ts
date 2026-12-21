import { expect, test } from '@playwright/test';
import {
  db, resetAttempts, seedFood, site,
} from './nutrition-support';
import { withLaunchState } from './training-support';

// 008/T-115: the public food page — indexing, confirmed values only, no catalog links,
// conflicts labeled, and no source leak. Real site, real API, real Postgres. Every test here
// depends on the launch switch, so each body runs inside withLaunchState: CI runs parallel
// workers and an unlocked flip from another spec can land in the middle of a page load.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-014.1 launch off: the page is noindex, the sitemap omits it, the portion says default', async ({ request }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Público e2e',
        category: 'Outros',
        servingUnit: 'g',
        servingSizeGrams: 100,
        servingMarkedDefault: true,
        nutrients: { calories: 100, protein: 10 },
        confirmedFields: ['calories', 'protein'],
      });
    } finally {
      await client.end();
    }

    const page = await request.get(`${site}/alimentos/${foodId}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html.toLowerCase()).toContain('noindex');
    expect(html).toContain('padrão');

    const sitemap = await request.get(`${site}/sitemap.xml`);
    expect(await sitemap.text()).not.toContain(`/alimentos/${foodId}`);
  });
});

test('AC-014.2 launch on: an unconfirmed calorie is absent from the page', async ({ request }) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Não confirmado e2e',
        category: 'Outros',
        nutrients: { calories: 4321, protein: 10 },
        confirmedFields: ['protein'],
      });
    } finally {
      await client.end();
    }

    const page = await request.get(`${site}/alimentos/${foodId}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    // The number alone, never inside an id or an asset hash: a random UUID such as
    // ...-b4321c3333a0 of another food on the page holds the same digits.
    expect(html).not.toMatch(/(?<![0-9A-Za-z-])4\.?321(?![0-9A-Za-z-])/u);
    expect(html).not.toContain('Calorias');
  });
});

test('AC-014.3 a Suplementos food page links to no catalog product or compound', async ({ request }) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Suplemento e2e',
        category: 'Suplementos',
        nutrients: { protein: 10 },
        confirmedFields: ['protein'],
      });
    } finally {
      await client.end();
    }

    const page = await request.get(`${site}/alimentos/${foodId}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    const hrefs = [...html.matchAll(/href="([^"]+)"/gu)].map((match) => match[1]!);
    expect(hrefs.filter((href) => /\/(suplementos|peptideos)\//u.test(href))).toHaveLength(0);
  });
});

test('AC-014.4 launch off with a conflict: shown, both values labeled, noindex', async ({ request }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Conflito público e2e',
        category: 'Outros',
        nutrients: { protein: 200 },
        snapshot: { protein: 100 },
      });
    } finally {
      await client.end();
    }

    const page = await request.get(`${site}/alimentos/${foodId}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    expect(html).toContain('valor de trabalho');
    expect(html).toContain('importado');
    expect(html.toLowerCase()).toContain('noindex');
  });
});

test('AC-014.5 the page and its headers carry no source key, host, or raw page', async ({ request }) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    const sourceId = `x-synth-secret-${Date.now()}`;
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Vazamento e2e',
        category: 'Outros',
        sourceId,
        nutrients: { protein: 10 },
        confirmedFields: ['protein'],
      });
    } finally {
      await client.end();
    }

    const response = await request.get(`${site}/alimentos/${foodId}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).not.toContain(sourceId);
    expect(html.toLowerCase()).not.toContain('x-synth');
    expect(html).not.toContain('sourceKey');
    const headerPairs = Object.entries(response.headers()).map(([name, value]) => `${name} ${value}`);
    headerPairs.forEach((line) => expect(line).not.toContain(sourceId));
  });
});

test('AC-014.7 launch off: the sheet reads 100 g against the daily reference', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Ficha ilustrada e2e',
        category: 'Outros',
        nutrients: {
          calories: 120,
          protein: 20,
          vitaminB12: 70,
          vitaminC: 27,
          vitaminA: 4968,
          fiber: 0,
          collagen: 5,
        },
        snapshot: {
          calories: 120,
          protein: 20,
          vitaminB12: 70,
          vitaminC: 27,
          vitaminA: 16000,
          fiber: 0,
          collagen: 5,
        },
      });
    } finally {
      await client.end();
    }

    await page.goto(`${site}/alimentos/${foodId}`);
    await expect(page.getByTestId('food-reading')).toBeVisible();
    const charts = page.getByTestId('nutrient-compare');
    await expect(charts).toBeVisible();
    await expect(charts.getByTestId('compare-vitaminB12')).toContainText('70');
    const conflict = charts.getByTestId('compare-vitaminA');
    await expect(conflict).toContainText('4.968');
    await expect(conflict).toContainText('16.000');
    await expect(conflict).toContainText('valor de trabalho');
    await expect(conflict).toContainText('importado');
    await expect(conflict.locator('[aria-hidden]').last()).toBeVisible();
    await expect(charts.getByTestId('compare-fiber')).toContainText('0');
    await expect(charts).not.toContainText('Colágeno');
    await expect(page.getByTestId('food-field-collagen')).toContainText('Colágeno');
    await expect(page.getByTestId('food-reading')).not.toContainText('Colágeno');
  });
});

test('after launch a food with no confirmed nutrient opens, stays unlisted, and keeps its stored name', async ({ page, request }) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    const client = await db();
    let foodId = '';
    try {
      foodId = await seedFood(client, {
        namePt: 'Sem confirmado e2e',
        category: 'Outros',
        nutrients: { calories: 4321, protein: 10 },
        confirmedFields: [],
      });
      await client.query(
        'UPDATE foods SET scientific_name = $1 WHERE id = $2',
        ['Test binomial e2e', foodId],
      );
    } finally {
      await client.end();
    }

    const sheet = await request.get(`${site}/alimentos/${foodId}`);
    expect(sheet.status()).toBe(200);
    const html = await sheet.text();
    expect(html).toContain('Sem confirmado e2e');
    expect(html).toContain('Test binomial e2e');
    expect(html).not.toMatch(/(?<![0-9A-Za-z-])4\.?321(?![0-9A-Za-z-])/u);
    expect(html).not.toContain('Calorias');

    await page.goto(`${site}/alimentos?q=${encodeURIComponent('Sem confirmado e2e')}`);
    await expect(page.locator('[data-design="food-card"]')).toHaveCount(0);

    const sitemap = await request.get(`${site}/sitemap.xml`);
    expect(await sitemap.text()).not.toContain(`/alimentos/${foodId}`);
  });
});
