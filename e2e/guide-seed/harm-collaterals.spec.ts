import { expect, test } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from '../origins';

// 023/FR-008, FR-017, AC-008.2: /controle-de-danos is read by collateral, from the committed
// records and sources. What a sheet publishes as its own side effect stays on that sheet.

test('023/FR-008, FR-017 the committed catalog is read by collateral, and side effects stay on their sheets', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  const product = await request.get(`${origins.api}/v1/public/catalog/products/retatrutide`);
  expect(product.status()).toBe(200);
  const body = await product.json() as {
    name: string;
    guide: { insights: { sideEffects: { name: string }[] } | null } | null;
  };
  expect(body.guide?.insights?.sideEffects.some((effect) => effect.name === 'Náusea')).toBe(true);

  await page.goto(`${ptSite(origins.site, '/peptideos')}/retatrutide`);
  await expect(page.getByTestId('safety-board').getByText('Náusea')).toBeVisible();

  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}`);
  const liver = page.locator('[data-collateral="figado"]');
  await expect(liver.getByRole('link', { name: 'TUDCA' })).toHaveAttribute('href', ptPublicPath('/suplementos/tudca'));
  await expect(liver).toContainText('Causado por');
  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}?faixa=figado`);
  await expect(liver.getByRole('link', { name: 'RAD-140' })).toBeVisible();
  await expect(liver.getByTestId('evidence').first()).toBeVisible();
  await page.goto(`${ptSite(origins.site, '/controle-de-danos')}?faixa=eixo-hormonal`);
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
  test.setTimeout(120_000);
  const items = page.getByTestId('signal-items');
  const board = page.getByTestId('signal-stage');
  const block = (key: string) => page.locator(`[data-collateral="${key}"]`);
  const at = (path: string) => page.goto(`${ptSite(origins.site, '/controle-de-danos')}?${path}`);
  // What lowers DHT acts on virilization through it, and the plant leads to its own sheet.
  await at('faixa=virilizacao');
  await expect(items.getByRole('link', { name: 'Saw Palmetto' })).toHaveAttribute('href', ptPublicPath('/suplementos/serenoa'));
  await expect(items.getByRole('link', { name: 'Saw Palmetto' })).toContainText('age no DHT');
  await expect(board.locator('[data-pin]').filter({ hasText: 'DHT' })).toBeVisible();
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
  await page.goto(`${ptSite(origins.site, '/suplementos')}/serenoa`);
  await expect(page.getByRole('heading', { name: 'Dados com fonte' })).toBeVisible();
});

test('005/AC-037.1 a laptop shows every collateral name whole, above the foot of the scene', async ({ page }) => {
  const names = page.getByRole('navigation', { name: 'Colateral', exact: true }).getByRole('link');
  /** The names that the foot or the header of the scene cuts, in a window this high. */
  const cut = async (height: number) => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto(`${ptSite(origins.site, '/controle-de-danos')}`);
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
