import { expect, test } from '@playwright/test';
import {
  db, resetAttempts, seedFood, site,
} from './nutrition-support';

// 008/T-115: the public food page — indexing, confirmed values only, no catalog links,
// conflicts labeled, and no source leak. Real site, real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function setLaunch(launched: boolean): Promise<void> {
  const client = await db();
  try {
    await client.query('UPDATE product_launch SET launched = $1', [launched]);
  } finally {
    await client.end();
  }
}

// The launch switch is shared state: leave it off, as every other suite expects to find it.
test.afterAll(async () => {
  await setLaunch(false);
});

test('AC-014.1 launch off: the page is noindex, the sitemap omits it, the portion says default', async ({ request }) => {
  test.setTimeout(120_000);
  await setLaunch(false);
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

test('AC-014.2 launch on: an unconfirmed calorie is absent from the page', async ({ request }) => {
  test.setTimeout(120_000);
  await setLaunch(true);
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
  expect(html).not.toContain('4321');
  expect(html).not.toContain('Calorias');
});

test('AC-014.3 a Suplementos food page links to no catalog product or compound', async ({ request }) => {
  test.setTimeout(120_000);
  await setLaunch(true);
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

test('AC-014.4 launch off with a conflict: shown, both values labeled, noindex', async ({ request }) => {
  test.setTimeout(120_000);
  await setLaunch(false);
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

test('AC-014.5 the page and its headers carry no source key, host, or raw page', async ({ request }) => {
  test.setTimeout(120_000);
  await setLaunch(true);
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
