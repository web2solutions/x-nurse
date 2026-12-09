import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { publishProduct } from './support';

// Visual wave (audit 2026-12-06): honest navigation, legal pages, no duplicated disclaimer,
// designed empty states, and the electric-blue action hierarchy on the public site.

const { site } = origins;

test('every header and footer destination answers without the old 404 copy', async ({ page }) => {
  // The dev server compiles each route on first visit; the footer link tour needs room.
  test.setTimeout(120_000);
  await page.goto(`${site}/`);
  const hrefs = await page.locator('header nav a, footer a[href^="/"]').evaluateAll(
    (anchors) => [...new Set(anchors.map((a) => (a as HTMLAnchorElement).getAttribute('href') ?? ''))].filter(Boolean),
  );
  expect(hrefs.length).toBeGreaterThan(3);
  await hrefs.reduce(async (previous, href) => {
    await previous;
    const path = href.split('?')[0]!;
    const response = await page.goto(`${site}${path}`);
    expect(response?.status(), `${path} should not 404`).toBeLessThan(400);
    await expect(page.getByText('fora da POC')).toHaveCount(0);
  }, Promise.resolve());
});

test('terms and privacy exist as marked preliminary drafts', async ({ page }) => {
  await page.goto(`${site}/termos`);
  await expect(page.getByRole('heading', { name: 'Termos de uso' })).toBeVisible();
  await expect(page.locator('main').getByText('Rascunho preliminar')).toBeVisible();
  await expect(page.locator('main').getByText('não prescreve').first()).toBeVisible();

  await page.goto(`${site}/privacidade`);
  await expect(page.getByRole('heading', { name: 'Política de privacidade' })).toBeVisible();
  await expect(page.locator('main').getByText('Rascunho preliminar')).toBeVisible();
  await expect(page.locator('main').getByText('não usa cookies')).toBeVisible();
});

test('coming-soon pages are designed and distinct from the 404', async ({ page, request }) => {
  // The coming-soon page offers the first catalog with a published item (005/FR-002).
  await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: null });
  await page.goto(`${site}/em-breve?de=guia`);
  await expect(page.getByRole('heading', { name: 'Guia está a caminho' })).toBeVisible();
  await expect(page.getByText('Erro 404')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Explorar peptídeos' })).toBeVisible();

  await page.goto(`${site}/pagina-que-nao-existe`);
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await expect(page.getByText('fora da POC')).toHaveCount(0);
  await expect(page.getByRole('search')).toBeVisible();
});

test('the health notice lives once in the footer and never duplicates in the page body', async ({ page, request }) => {
  await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: null });
  await ['/', '/calculadoras', '/peptideos'].reduce(async (previous, path) => {
    await previous;
    await page.goto(`${site}${path}`);
    await expect(page.locator('footer').getByText('não prescreve nem substitui orientação médica')).toHaveCount(1);
  }, Promise.resolve());
  await page.goto(`${site}/calculadoras`);
  await expect(page.locator('main').getByText('não prescreve nem substitui orientação médica')).toHaveCount(0);
});

test('calculators badge the pending tools honestly and drop POC jargon', async ({ page }) => {
  await page.goto(`${site}/calculadoras`);
  await expect(page.getByText('Fora da POC')).toHaveCount(0);
  await expect(page.locator('main').getByText('Em breve')).toHaveCount(3);
});

test('the hero never announces an empty shelf and the primary action is electric blue', async ({ page }) => {
  await page.goto(`${site}/`);
  await expect(page.getByText(/0 suplementos/u)).toHaveCount(0);
  const cta = page.getByRole('link', { name: 'Começar grátis' });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveCSS('background-color', 'rgb(66, 101, 249)');
});

// An empty catalog is a 404 (005/FR-002, AC-002.4), proven in site-empty-catalog.spec.ts. A
// search that matches nothing in a published catalog is a designed state, not an error.
test('a search with no match is a designed state with a way back', async ({ page, request }) => {
  await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: null });
  await page.goto(`${site}/peptideos?q=zzz-sem-resultado`);
  await expect(page.getByText('Nada encontrado')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Limpar filtros' })).toBeVisible();
});

test('the product fact strip sizes to its facts with no stretched empty cell', async ({ page }) => {
  await page.goto(`${site}/peptideos`);
  const cardWithFacts = page.locator('main a[href^="/peptideos/"]', { hasText: 'horas' }).first();
  if ((await cardWithFacts.count()) === 0) {
    test.skip();
    return;
  }
  await cardWithFacts.click();
  const strip = page.locator('main > dl').first();
  await expect(strip).toBeVisible();
  const metrics = await strip.evaluate((dl) => {
    const cells = [...dl.children].map((cell) => ({
      text: cell.textContent?.trim() ?? '',
      width: cell.getBoundingClientRect().width,
    }));
    return { cells, stripWidth: dl.getBoundingClientRect().width };
  });
  expect(metrics.cells.length).toBeGreaterThan(0);
  // The fact cells tile the whole strip: no empty track stretches beside them.
  const covered = metrics.cells.reduce((sum, cell) => sum + cell.width, 0);
  expect(covered / metrics.stripWidth).toBeGreaterThan(0.98);
  metrics.cells.forEach((cell) => {
    expect(cell.text.length).toBeGreaterThan(0);
    expect(cell.width).toBeGreaterThan(0);
    expect(cell.width).toBeLessThanOrEqual(metrics.stripWidth);
  });
});
