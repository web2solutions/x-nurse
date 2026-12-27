import { expect, test } from '@playwright/test';
import { NutrientReference, referencedNutrients } from '@x-nurse/domain';
import {
  api, db, resetAttempts, seedFood, site, ptSite,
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

    const page = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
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

    const page = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(page.status()).toBe(200);
    const html = await page.text();
    // The number alone, never inside an id or an asset hash: a random UUID such as
    // ...-b4321c3333a0 of another food on the page holds the same digits.
    expect(html).not.toMatch(/(?<![0-9A-Za-z-])4\.?321(?![0-9A-Za-z-])/u);
    expect(html).not.toContain('Calorias');
  });
});

test('AC-014.3 a Suplementos food page links to no catalog product or compound', async ({ request, page }) => {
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

    const response = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    const hrefs = [...html.matchAll(/href="([^"]+)"/gu)].map((match) => match[1]!);
    expect(hrefs.filter((href) => /\/(suplementos|peptideos|supplements|peptides)\//u.test(href))).toHaveLength(0);
    // 023/AC-012.1 also covers links added on the client after the server response.
    await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Suplemento e2e');
    await expect(page.locator([
      'main a[href*="/suplementos/"]',
      'main a[href*="/peptideos/"]',
      'main a[href*="/supplements/"]',
      'main a[href*="/peptides/"]',
    ].join(', '))).toHaveCount(0);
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

    const page = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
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

    const response = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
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

    await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`, { waitUntil: 'domcontentloaded' });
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

    const sheet = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(sheet.status()).toBe(200);
    const html = await sheet.text();
    expect(html).toContain('Sem confirmado e2e');
    expect(html).toContain('Test binomial e2e');
    expect(html).not.toMatch(/(?<![0-9A-Za-z-])4\.?321(?![0-9A-Za-z-])/u);
    expect(html).not.toContain('Calorias');

    await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent('Sem confirmado e2e')}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.locator('[data-design="food-card"]')).toHaveCount(0);

    const sitemap = await request.get(`${site}/sitemap.xml`);
    expect(await sitemap.text()).not.toContain(`/alimentos/${foodId}`);
  });
});

type PublicList = {
  foods: {
    id: string;
    namePt: string | null;
    macros: {
      calories: number; protein: number; carbohydrate: number; fat: number;
    } | null;
  }[];
};

const figureOf = (text: string): number => Number(text.replace(/\./gu, '').replace(',', '.'));

const referenceUnit: Record<string, string> = {
  vitaminA: 'µg',
  vitaminC: 'mg',
  vitaminD: 'µg',
  vitaminE: 'mg',
  vitaminK: 'µg',
  vitaminB1: 'mg',
  vitaminB2: 'mg',
  vitaminB3: 'mg',
  vitaminB5: 'mg',
  vitaminB6: 'mg',
  vitaminB9: 'µg',
  vitaminB12: 'µg',
  iron: 'mg',
  zinc: 'mg',
  manganese: 'mg',
  magnesium: 'mg',
  calcium: 'mg',
  phosphorus: 'mg',
  potassium: 'mg',
  sodium: 'mg',
  selenium: 'µg',
  copper: 'mg',
  fiber: 'g',
};

function recoveredReference(track: string, unit: string): { male: number; female: number } {
  const both = new RegExp(
    `Homem faltam ([\\d.,]+) ${unit} · Mulher faltam ([\\d.,]+) ${unit}`,
    'u',
  ).exec(track);
  if (both) {
    return { male: figureOf(both[1]!), female: figureOf(both[2]!) };
  }
  const same = new RegExp(`faltam ([\\d.,]+) ${unit}`, 'u').exec(track);
  if (!same) {
    throw new Error(`track does not recover a 19-to-30 reference: ${track}`);
  }
  const amount = figureOf(same[1]!);
  return { male: amount, female: amount };
}

test('AC-014.6 the public list returns the four macros, or none when one is missing, split, or unconfirmed', async ({ page, request }) => {
  test.setTimeout(180_000);
  const tag = `ac0146-${Date.now()}`;
  const complete = {
    calories: 120, protein: 20, carbohydrate: 10, fat: 4,
  };
  const client = await db();
  let completeId = '';
  let missingId = '';
  let splitId = '';
  let unconfirmedId = '';
  try {
    completeId = await seedFood(client, {
      namePt: `Completo ${tag}`,
      category: 'Carnes',
      nutrients: complete,
      confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
    });
    missingId = await seedFood(client, {
      namePt: `Sem gordura ${tag}`,
      category: 'Carnes',
      nutrients: { calories: 120, protein: 20, carbohydrate: 10 },
    });
    splitId = await seedFood(client, {
      namePt: `Duas versoes ${tag}`,
      category: 'Carnes',
      nutrients: complete,
      snapshot: { ...complete, protein: 9 },
    });
    unconfirmedId = await seedFood(client, {
      namePt: `Gordura aberta ${tag}`,
      category: 'Carnes',
      nutrients: complete,
      confirmedFields: ['calories', 'protein', 'carbohydrate'],
    });
  } finally {
    await client.end();
  }

  await withLaunchState(false, async () => {
    const listed = await request.get(`${api}/v1/public/alimentos?q=${encodeURIComponent(tag)}`);
    expect(listed.status()).toBe(200);
    const body = await listed.json() as PublicList;
    const byId = Object.fromEntries(body.foods.map((food) => [food.id, food]));
    expect(byId[completeId]?.macros).toEqual(complete);
    expect(byId[missingId]?.macros).toBeNull();
    expect(byId[splitId]?.macros).toBeNull();

    await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(tag)}`, { waitUntil: 'domcontentloaded' });
    const cards = page.locator('[data-design="food-card"]');
    const full = cards.filter({ hasText: `Completo ${tag}` });
    await expect(full.locator('[data-macro="calories"]')).toHaveText('120');
    await expect(full.locator('[data-macro="protein"]')).toHaveText('20 g');
    await expect(full.locator('[data-macro="carbohydrate"]')).toHaveText('10 g');
    await expect(full.locator('[data-macro="fat"]')).toHaveText('4 g');
    await expect(cards.filter({ hasText: `Sem gordura ${tag}` }).locator('[data-macro]')).toHaveCount(0);
    await expect(cards.filter({ hasText: `Duas versoes ${tag}` }).locator('[data-macro]')).toHaveCount(0);
  });

  await withLaunchState(true, async () => {
    const listed = await request.get(`${api}/v1/public/alimentos?q=${encodeURIComponent(tag)}`);
    expect(listed.status()).toBe(200);
    const body = await listed.json() as PublicList;
    const row = body.foods.find((food) => food.id === unconfirmedId);
    expect(row?.macros).toBeNull();

    await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(`Gordura aberta ${tag}`)}`, { waitUntil: 'domcontentloaded' });
    const card = page.locator('[data-design="food-card"]').filter({ hasText: `Gordura aberta ${tag}` });
    await expect(card).toBeVisible();
    await expect(card.locator('[data-macro]')).toHaveCount(0);
  });
});

test('AC-014.8 the public 19-to-30 table matches NutrientReference for every referenced nutrient', async ({ page }) => {
  test.setTimeout(180_000);
  const zeros = Object.fromEntries(referencedNutrients.map((key) => [key, 0]));
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: `Referencia e2e ${Date.now()}`,
      category: 'Outros',
      nutrients: {
        calories: 100, protein: 10, carbohydrate: 10, fat: 2, ...zeros,
      },
    });
  } finally {
    await client.end();
  }

  await withLaunchState(false, async () => {
    await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`, { waitUntil: 'domcontentloaded' });
    const charts = page.getByTestId('nutrient-compare');
    await expect(charts).toBeVisible();
    await referencedNutrients.reduce(async (previous, key) => {
      await previous;
      const male = NutrientReference.of(key, { sex: 'male', ageYears: 25 });
      const female = NutrientReference.of(key, { sex: 'female', ageYears: 25 });
      expect(male, key).not.toBeNull();
      expect(female, key).not.toBeNull();
      const unit = referenceUnit[key];
      if (unit === undefined) {
        throw new Error(`no unit for ${key}`);
      }
      const row = charts.getByTestId(`compare-${key}`);
      await expect(row).toBeVisible();
      const recovered = recoveredReference(await row.innerText(), unit);
      expect(recovered.male, `${key} male`).toBe(male!.amount);
      expect(recovered.female, `${key} female`).toBe(female!.amount);
      expect(male!.kind).toBe(female!.kind);
      if (male!.kind === 'ai') {
        await expect(row.getByText('IA', { exact: true })).toBeVisible();
      } else {
        await expect(row.getByText('IA', { exact: true })).toHaveCount(0);
      }
      expect(NutrientReference.of(key, { sex: 'male', ageYears: 19 })?.amount).toBe(male!.amount);
      expect(NutrientReference.of(key, { sex: 'female', ageYears: 30 })?.amount).toBe(female!.amount);
    }, Promise.resolve());
  });
});
