import { expect, test } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from '../origins';
import { db } from '../training-support';

type StoredFact = {
  field: string;
  value: string;
  sourceTitle: string;
  sourceUrl: string;
};

// 023/FR-008, FR-017, AC-008.2: /controle-de-danos is read by collateral, from the committed
// records and sources. What a sheet publishes as its own side effect stays on that sheet.

test('023/FR-008, FR-017 the committed catalog is read by collateral, and side effects stay on their sheets', async ({
  page, request,
}) => {
  test.setTimeout(600_000);
  const product = await request.get(`${origins.api}/v1/public/catalog/products/retatrutide`);
  expect(product.status()).toBe(200);
  const body = await product.json() as {
    name: string;
    guide: { insights: { sideEffects: { name: string }[] } | null } | null;
  };
  expect(body.guide?.insights?.sideEffects.some((effect) => effect.name === 'Náusea')).toBe(true);

  await page.goto(`${ptSite(origins.site, '/peptideos')}/retatrutide`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await expect(page.getByTestId('safety-board').getByText('Náusea')).toBeVisible();

  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  const liver = page.locator('[data-collateral="figado"]');
  await expect(liver.getByRole('link', { name: 'TUDCA' })).toHaveAttribute('href', ptPublicPath('/suplementos/tudca'));
  await expect(liver).toContainText('Causado por');
  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}?faixa=figado`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await expect(page.getByLabel('Qual colateral?')).toHaveValue('figado', { timeout: 120_000 });
  await expect(liver.getByRole('link', { name: 'RAD-140' })).toBeVisible();
  await expect(liver.getByTestId('evidence').first()).toBeVisible();
  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}?faixa=eixo-hormonal`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await expect(page.getByLabel('Qual colateral?')).toHaveValue('eixo-hormonal', { timeout: 120_000 });
  await expect(page.locator('[data-collateral="eixo-hormonal"]').getByRole('link', { name: 'Triptorelin Peptídeo' }))
    .toHaveAttribute('href', ptPublicPath('/peptideos/triptorelin'));
  // 023/AC-008.2: an item of the domain also publishes side effects of its own.
  const own = await request.get(`${origins.api}/v1/public/catalog/products/triptorelin`);
  expect(own.status()).toBe(200);
  const effects = ((await own.json()) as typeof body).guide?.insights?.sideEffects ?? [];
  expect(effects).toHaveLength(8);
  const list = page.locator('#resultados');
  await expect(list).not.toContainText('Náusea');
  const html = await page.content();
  expect(html).not.toContain('sourceNotes');
});

test('005/AC-037.3, 023/AC-008.5, AC-017.3 the domains answer each other in the opening', async ({ page }) => {
  test.setTimeout(600_000);
  const items = page.getByTestId('signal-items');
  const board = page.getByTestId('signal-stage');
  const block = (key: string) => page.locator(`[data-collateral="${key}"]`);
  const at = async (path: string) => {
    await page.goto(`${ptSite(origins.site, '/controle-de-danos')}?${path}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await expect(page.getByLabel('Qual colateral?')).toHaveValue(new URLSearchParams(path).get('faixa')!, { timeout: 120_000 });
  };
  // What lowers DHT acts on virilization through it, and the plant leads to its own sheet.
  await at('faixa=virilizacao');
  await expect(items.getByRole('link', { name: 'Saw Palmetto' })).toHaveAttribute('href', ptPublicPath('/suplementos/serenoa'));
  await expect(items.getByRole('link', { name: 'Saw Palmetto' })).toContainText('age no DHT');
  await expect(board.locator('[data-pin]').filter({ hasText: 'DHT' })).toBeVisible({ timeout: 120_000 });
  // 023/AC-022.1, AC-022.2: DHT acts in other places in men than in women, and says so.
  await at('faixa=dht');
  const effects = page.getByTestId('signal-effects');
  await expect(effects).toContainText('A linha da testa recua');
  await expect(effects).toContainText('A próstata cresce');
  await effects.getByRole('button', { name: 'Mulher' }).click();
  await expect(effects).toContainText('O cabelo fica ralo no topo');
  await expect(effects).toContainText('Pelos grossos no queixo e no buço');
  await expect(effects).not.toContainText('próstata');
  // 023/AC-023.1: hair loss shows on the skin, in the sex chosen.
  await effects.getByRole('button', { name: /^O cabelo fica ralo no topo/u }).click();
  await expect(board).toHaveAttribute('data-looks', 'crown');
  await expect(board).toHaveAttribute('data-sex', 'women');
  // Primobolan does not turn into DHT, so nothing that lowers DHT is offered for it.
  await at('faixa=virilizacao&uso=primobolan');
  await expect(items).toContainText('Spironolactone');
  await expect(items).not.toContainText('Finasteride');
  await expect(items).not.toContainText('Saw Palmetto');
  // A drug, a peptide, a plant and a supplement serve the same collateral.
  await at('faixa=libido-e-erecao');
  await expect(block('libido-e-erecao').getByRole('link', { name: 'PT-141' })).toHaveAttribute('href', /^\/pt\/peptides\//u);
  await expect(block('libido-e-erecao').getByRole('link', { name: 'Tadalafil' }).first()).toBeVisible();
  // One drug serves more than one collateral, and its sheet says which.
  await at('faixa=prostata');
  await expect(block('prostata').getByRole('link', { name: 'Tadalafil' }).first()).toBeVisible();
  await at('faixa=eixo-hormonal');
  await Promise.all(['Clomiphene Citrate', 'Enclomiphene Citrate', 'Nolvadex'].map((name) => (
    expect(block('eixo-hormonal').getByRole('link', { name }).first()).toBeVisible())));
  await at('faixa=glicose');
  await expect(items).toContainText('Metformin');
  await expect(items).toContainText('Berberine');
  // The sheet gathers the sourced facts.
  await page.goto(`${ptSite(origins.site, '/suplementos')}/serenoa`, { waitUntil: 'domcontentloaded', timeout: 300_000 });
  await expect(page.getByRole('heading', { name: 'Dados com fonte' })).toBeVisible();
});

test('023/AC-007.4 peptide and supplement harm-control addresses redirect permanently to their own sheets', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  const cases = [
    { slug: 'triptorelin', target: ptPublicPath('/peptideos/triptorelin'), title: 'Triptorelin' },
    { slug: 'serenoa', target: ptPublicPath('/suplementos/serenoa'), title: 'Saw Palmetto' },
  ];
  await cases.reduce(async (previous, item) => {
    await previous;
    const from = `${ptSite(origins.site, '/controle-de-danos')}/${item.slug}`;
    const moved = await request.get(from, { maxRedirects: 0 });
    expect(moved.status()).toBe(308);
    expect(moved.headers().location).toBe(item.target);
    await page.goto(from, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await expect(page).toHaveURL(`${origins.site}${item.target}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(item.title);
  }, Promise.resolve());
});

test('023/AC-010.2 Serenoa stays out of foods, appears in supplements, and is a plant under DHT', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto(`${ptSite(origins.site, '/alimentos')}?q=Serenoa`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-design="food-card"]').filter({ hasText: /Serenoa|Saw Palmetto/iu })).toHaveCount(0);

  await page.goto(`${ptSite(origins.site, '/suplementos')}?q=Saw%20Palmetto`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  const sheet = ptPublicPath('/suplementos/serenoa');
  await expect(page.locator(`a[href="${sheet}"]`).first()).toBeVisible();

  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}?faixa=dht`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await expect(page.getByLabel('Qual colateral?')).toHaveValue('dht', { timeout: 120_000 });
  const plant = page.getByTestId('signal-items').getByRole('link', { name: /Saw Palmetto/u });
  await expect(plant).toHaveAttribute('href', sheet);
  await expect(plant).toContainText('Planta');
});

test('023/AC-018.1 every stored Serenoa fact renders its own value and source link', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  const client = await db();
  let stored: StoredFact[];
  try {
    const rows = await client.query<StoredFact>(
      `SELECT field, value, source_title AS "sourceTitle", source_url AS "sourceUrl"
       FROM product_facts WHERE product_slug = 'serenoa' ORDER BY field`,
    );
    stored = rows.rows;
  } finally {
    await client.end();
  }
  expect(stored).toHaveLength(3);
  const response = await request.get(`${origins.api}/v1/public/product-facts/serenoa`);
  expect(response.status()).toBe(200);
  const { facts } = await response.json() as { facts: StoredFact[] };
  expect(facts).toEqual(stored);

  await page.goto(`${ptSite(origins.site, '/suplementos')}/serenoa`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
  const rendered = page.getByTestId('product-facts');
  await expect(rendered.getByRole('heading', { name: 'Dados com fonte' })).toBeVisible();
  await expect(rendered.locator('[data-fact]')).toHaveCount(stored.length);
  await Promise.all(stored.map(async (fact) => {
    const row = rendered.locator(`[data-fact="${fact.field}"]`);
    await expect(row).toHaveCount(1);
    await expect(row.locator('dd')).toContainText(fact.value);
    const source = row.getByRole('link');
    await expect(source).toHaveCount(1);
    await expect(source).toContainText(fact.sourceTitle);
    await expect(source).toHaveAttribute('href', fact.sourceUrl);
  }));
});

test('023/AC-017.5 an unreadable collateral store fails the domain and omits the home supply count', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  const home = ptSite(origins.site, '/');
  const before = await request.get(home);
  expect(before.status()).toBe(200);
  expect(await before.text()).toContain('data-live-count="supply"');
  const client = await db();
  try {
    await client.query('REVOKE SELECT ON collaterals FROM app_public');
    const failed = await request.get(ptSite(origins.site, '/controle-de-danos'));
    expect(failed.status()).toBeGreaterThanOrEqual(500);
    expect(await failed.text()).not.toContain('Sem colateral gravado');

    const withoutCount = await request.get(home);
    expect(withoutCount.status()).toBe(200);
    expect(await withoutCount.text()).not.toContain('data-live-count="supply"');
    await page.goto(home, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('[data-live-count="supply"]')).toHaveCount(0);
  } finally {
    await client.query('GRANT SELECT ON collaterals TO app_public');
    await client.end();
  }
  const restored = await request.get(home);
  expect(restored.status()).toBe(200);
  expect(await restored.text()).toContain('data-live-count="supply"');
});

test('005/AC-037.1 a laptop shows every collateral name whole, above the foot of the scene', async ({ page }) => {
  test.setTimeout(300_000);
  const names = page.getByRole('navigation', { name: 'Colateral', exact: true }).getByRole('link');
  /** The names that the foot or the header of the scene cuts, in a window this high. */
  const cut = async (height: number) => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto(`${ptSite(origins.site, '/controle-de-danos')}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await expect(names.first()).toBeVisible();
    const stage = (await page.getByTestId('signal-stage').locator('[data-stage="signals"]').boundingBox())!;
    const boxes = await names.evaluateAll((links) => links.map((link) => {
      const { top, bottom } = link.getBoundingClientRect();
      return { name: link.textContent, top, bottom };
    }));
    expect(boxes.length).toBeGreaterThan(15);
    return boxes.filter(({ top, bottom }) => top < stage.y || bottom > stage.y + stage.height);
  };
  expect(await cut(800)).toEqual([]);
  // The foot of the scene keeps the choice of the system whole too.
  const system = page.getByLabel('Sistema em foco');
  expect((await system.boundingBox())!.width).toBeGreaterThan(130);
  expect(await cut(720)).toEqual([]);
});
