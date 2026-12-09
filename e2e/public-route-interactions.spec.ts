import { expect, test } from '@playwright/test';
import { origins } from './origins';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

// 009/FR-003, FR-008, FR-009: read-only browser proof on the actual site/API/database.
test('home explorer supports keyboard navigation and real destinations', async ({ page }) => {
  await page.goto(site);
  const consult = page.getByRole('tab', { name: 'Consultar' });
  await consult.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Calcular' })).toBeFocused();
  await expect(page.getByRole('tabpanel')).toContainText('Veja a conta acontecer');
  await page.getByRole('tabpanel').getByRole('link', { name: 'Abrir calculadora' }).click();
  await expect(page).toHaveURL(/\/calculadoras$/u);
});

test('calculator diagram follows inputs and invalid values suppress results', async ({ page }) => {
  await page.goto(`${site}/calculadoras`);
  await page.getByLabel('Frasco (mg)').fill('10');
  await page.getByLabel('Água (ml)').fill('2');
  await page.getByLabel('Dose (mcg)').fill('100');
  await expect(page.getByRole('img', { name: /5 mg\/mL/u })).toBeVisible();
  await expect(page.getByText('2.0', { exact: false }).first()).toBeVisible();
  await page.getByText('Entender o cálculo', { exact: true }).click();
  await expect(page.getByText(/0.020 mL/u)).toBeVisible();
  await page.getByLabel('Água (ml)').fill('0');
  await expect(page.getByRole('status')).toContainText('maiores que zero');
  await expect(page.getByText('Volume na escala U-100')).toHaveCount(0);
});

test('legal section index reaches the complete text', async ({ page }) => {
  await page.goto(`${site}/privacidade`);
  await page.getByRole('navigation', { name: 'Seções do documento' }).getByRole('link', { name: '4. Seus direitos' }).click();
  await expect(page).toHaveURL(/#secao-4$/u);
  await expect(page.locator('#secao-4')).toContainText('exportar ou apagar');
});

test('public learning pages retain labeled values and expandable program days', async ({ page }) => {
  test.skip(!process.env.PUBLIC_REVIEW_FOOD || !process.env.PUBLIC_REVIEW_PROGRAM || !process.env.PUBLIC_REVIEW_EXERCISE, 'Supply existing public record paths for a read-only review.');
  await page.goto(`${site}/alimentos/${process.env.PUBLIC_REVIEW_FOOD}`);
  await expect(page.locator('[data-design="public-nutrition"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Valores para 100 g' })).toBeVisible();
  await page.goto(`${site}/exercicios/${encodeURIComponent(process.env.PUBLIC_REVIEW_EXERCISE!)}`);
  await expect(page.locator('[data-design="public-training"]')).toBeVisible();
  await page.goto(`${site}/programas/${process.env.PUBLIC_REVIEW_PROGRAM}`);
  const day = page.locator('main details').first();
  await expect(day).toHaveAttribute('open', '');
  await day.locator('summary').click();
  await expect(day).not.toHaveAttribute('open', '');
  await day.locator('summary').click();
  await expect(day.locator('ul')).toBeVisible();
});

test('public route families fit 390px and load actual display font', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ['/', '/peptideos', '/suplementos', '/calculadoras', '/termos', '/privacidade', '/em-breve?de=guia', '/pagina-ausente'].reduce(async (previous, path) => {
    await previous;
    await page.goto(`${site}${path}`);
    await page.evaluate(() => document.fonts.ready);
    const result = await page.locator('h1').evaluate((heading) => {
      const family = getComputedStyle(heading).fontFamily;
      return {
        fontReady: document.fonts.check(`${getComputedStyle(heading).fontWeight} 32px ${family.split(',')[0]}`),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        display: getComputedStyle(document.body).getPropertyValue('--font-display').trim(),
      };
    });
    expect(result.fontReady, path).toBe(true);
    expect(result.display, path).not.toBe('');
    expect(result.overflow, path).toBe(false);
  }, Promise.resolve());
});
