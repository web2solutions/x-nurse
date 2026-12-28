import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { origins, ptSite } from './origins';
import { db as nutritionDb, seedFood } from './nutrition-support';
import { db as trainingDb, seedExercise } from './training-support';
import { publishProduct } from './support';

const { site } = origins;

test.beforeAll(() => {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Run seeded visual checks through bun run e2e on an isolated database.').toBe(true);
});

test('public routes expose the approved visual shell and honest home preview', async ({ page }) => {
  test.setTimeout(120_000);
  await ['/', '/calculadoras', '/peptideos', '/termos', '/privacidade', '/em-breve?de=guia'].reduce(async (previous, path) => {
    await previous;
    await page.goto(ptSite(site, path));
    await expect(page.locator('body.public-site')).toHaveCount(1);
    await expect(page.locator('header[data-design="public-shell"]')).toHaveCount(1);
    await expect(page.locator('footer[data-design="public-footer"]')).toHaveCount(1);
  }, Promise.resolve());

  await page.goto(ptSite(site, '/'));
  await expect(page.locator('[data-design="public-home-hero"]')).toHaveCount(1);
  await expect(page.getByText('Casa Ribeiro')).toHaveCount(0);
  await expect(page.getByText('1 atrasada')).toHaveCount(0);
  await expect(page.getByText('Conteúdo público, informativo e versionado')).toBeVisible();
});

test('each public page family exposes its visual contract at desktop and mobile widths', async ({ page, request }) => {
  test.setTimeout(120_000);
  const families: Array<[string, string]> = [
    ['/calculadoras', 'public-tools'],
    ['/termos', 'public-legal'],
    ['/privacidade', 'public-legal'],
    ['/em-breve?de=guia', 'public-coming-soon'],
    ['/pagina-que-nao-existe', 'public-empty'],
  ];

  await families.reduce(async (previous, [path, design]) => {
    await previous;
    const response = await page.goto(ptSite(site, path));
    expect(response?.status(), `${path} should render`).toBe(path === '/pagina-que-nao-existe' ? 404 : 200);
    await expect(page.locator(`[data-design="${design}"]`)).toHaveCount(1);
  }, Promise.resolve());

  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 30,
  });
  try {
    const response = await page.goto(`${ptSite(site, '/peptideos')}/${product.slug}`);
    expect(response?.status(), 'published product detail should render').toBe(200);
    await expect(page.locator('[data-design="public-product"]')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.name);
  } finally {
    await product.archive();
  }

  const foodClient = await nutritionDb();
  const foodId = await seedFood(foodClient, {
    namePt: `Onda visual ${randomUUID().slice(0, 8)}`,
    category: 'Outros',
    nutrients: { calories: 100 },
    confirmedFields: ['calories'],
  });
  await foodClient.end();
  await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`);
  await expect(page.locator('[data-design="public-nutrition"]')).toHaveCount(1);

  const exerciseClient = await trainingDb();
  const exerciseName = `Onda visual ${randomUUID().slice(0, 8)}`;
  await seedExercise(exerciseClient, { name: exerciseName, muscle: 'peito' });
  await exerciseClient.end();
  await page.goto(`${ptSite(site, '/exercicios')}/${encodeURIComponent(exerciseName.toLowerCase())}`);
  await expect(page.locator('[data-design="public-training"]')).toHaveCount(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ptSite(site, '/'));
  await expect(page.locator('[data-design="public-home-hero"]')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const typography = await page.locator('h1').evaluate((heading) => ({
    family: getComputedStyle(document.body).getPropertyValue('--font-display'),
    loaded: document.fonts.check(`${getComputedStyle(heading).fontWeight} 48px ${getComputedStyle(heading).fontFamily.split(',')[0]}`),
  }));
  expect(typography.family.trim()).not.toBe('');
  expect(typography.loaded).toBe(true);
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
});
