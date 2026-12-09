import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { origins } from './origins';
import { db as nutritionDb, seedFood } from './nutrition-support';
import { db as trainingDb, seedExercise } from './training-support';

const { site } = origins;

test('public routes expose the approved visual shell and honest home preview', async ({ page }) => {
  test.setTimeout(120_000);
  await ['/', '/calculadoras', '/peptideos', '/termos', '/privacidade', '/em-breve?de=guia'].reduce(async (previous, path) => {
    await previous;
    await page.goto(`${site}${path}`);
    await expect(page.locator('body.public-site')).toHaveCount(1);
    await expect(page.locator('header[data-design="public-shell"]')).toHaveCount(1);
    await expect(page.locator('footer[data-design="public-footer"]')).toHaveCount(1);
  }, Promise.resolve());

  await page.goto(`${site}/`);
  await expect(page.locator('[data-design="public-home-hero"]')).toHaveCount(1);
  await expect(page.getByText('Casa Ribeiro')).toHaveCount(0);
  await expect(page.getByText('1 atrasada')).toHaveCount(0);
  await expect(page.getByText('Conteúdo público, versionado e sem recomendação pessoal')).toBeVisible();
});

test('each public page family exposes its visual contract at desktop and mobile widths', async ({ page }) => {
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
    const response = await page.goto(`${site}${path}`);
    expect(response?.status(), `${path} should render`).toBe(path === '/pagina-que-nao-existe' ? 404 : 200);
    await expect(page.locator(`[data-design="${design}"]`)).toHaveCount(1);
  }, Promise.resolve());

  await page.goto(`${site}/peptideos`);
  const product = page.locator('main a[href^="/peptideos/"]').first();
  if (await product.count()) {
    const href = await product.getAttribute('href');
    expect(href).toBeTruthy();
    const response = await page.goto(`${site}${href}`);
    expect(response?.status(), 'published product detail should render').toBeLessThan(400);
    await expect(page.locator('[data-design="public-product"]')).toHaveCount(1);
  }

  const foodClient = await nutritionDb();
  const foodId = await seedFood(foodClient, {
    namePt: `Onda visual ${randomUUID().slice(0, 8)}`,
    category: 'Outros',
    nutrients: { calories: 100 },
    confirmedFields: ['calories'],
  });
  await foodClient.end();
  await page.goto(`${site}/alimentos/${foodId}`);
  await expect(page.locator('[data-design="public-nutrition"]')).toHaveCount(1);

  const exerciseClient = await trainingDb();
  const exerciseName = `Onda visual ${randomUUID().slice(0, 8)}`;
  await seedExercise(exerciseClient, { name: exerciseName, muscle: 'peito' });
  await exerciseClient.end();
  await page.goto(`${site}/exercicios/${encodeURIComponent(exerciseName.toLowerCase())}`);
  await expect(page.locator('[data-design="public-training"]')).toHaveCount(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${site}/`);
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
