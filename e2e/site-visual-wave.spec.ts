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

test('calculators ship the formerly pending tools as working local tools and drop POC jargon', async ({ page }) => {
  await page.goto(`${site}/calculadoras`);
  await expect(page.getByText('Fora da POC')).toHaveCount(0);
  // The three tools once badged "Em breve" now work; no placeholder remains.
  await expect(page.locator('main').getByText('Em breve')).toHaveCount(0);
  await page.getByLabel('Unidades aspiradas (U-100)').fill('20');
  await expect(page.locator('#blend')).toContainText('1.000 mcg');
  await page.getByLabel('Volume na seringa (mL)').fill('1');
  await expect(page.locator('#conversor')).toContainText('U-40');
  await expect(page.locator('#titulacao')).toContainText('Semana 1');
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

test('the product fact strip sizes to its facts with no stretched empty cell', async ({ page, request }) => {
  const scenarios: { product: Awaited<ReturnType<typeof publishProduct>>; count: number }[] = [];
  try {
    scenarios.push({
      product: await publishProduct(request, {
        sealedShelfDays: null, reconstitutedShelfDays: null, halfLife: '4 horas',
      }),
      count: 1,
    });
    scenarios.push({
      product: await publishProduct(request, {
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
        halfLife: '4 horas',
        vialSize: '5 mg',
        primaryRoute: 'SC',
        storageTemperature: '2–8°C',
      }),
      count: 4,
    });
    await scenarios.reduce(async (previous, scenario) => {
      await previous;
      await page.goto(`${site}/peptideos?q=${encodeURIComponent(scenario.product.name)}`);
      await page.getByRole('link', { name: new RegExp(scenario.product.name, 'u') }).click();
      const strip = page.locator('main > dl').first();
      await expect(strip).toBeVisible();
      await [390, 1024, 1440].reduce(async (priorWidth, width) => {
        await priorWidth;
        await page.setViewportSize({ width, height: 900 });
        const metrics = await strip.evaluate((dl) => {
          const rows: Record<string, number[]> = {};
          const cells = [...dl.children].map((cell) => {
            const rect = cell.getBoundingClientRect();
            const row = String(Math.round(rect.top));
            rows[row] ??= [];
            rows[row]!.push(rect.width);
            return { text: cell.textContent?.trim() ?? '', width: rect.width };
          });
          return {
            cells,
            rows: Object.values(rows),
            stripWidth: dl.getBoundingClientRect().width,
            gap: Number.parseFloat(getComputedStyle(dl).columnGap) || 0,
          };
        });
        expect(metrics.cells).toHaveLength(scenario.count);
        metrics.rows.forEach((row) => {
          const covered = row.reduce((sum, cellWidth) => sum + cellWidth, 0)
            + metrics.gap * (row.length - 1);
          expect(covered / metrics.stripWidth).toBeGreaterThan(0.98);
          expect(covered / metrics.stripWidth).toBeLessThanOrEqual(1.01);
        });
        metrics.cells.forEach((cell) => {
          expect(cell.text.length).toBeGreaterThan(0);
          expect(cell.width).toBeGreaterThan(0);
          expect(cell.width).toBeLessThanOrEqual(metrics.stripWidth);
        });
      }, Promise.resolve());
    }, Promise.resolve());
  } finally {
    await Promise.all(scenarios.map((scenario) => scenario.product.archive()));
  }
});
