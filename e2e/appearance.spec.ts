import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { signUpCustomer } from './support';

test('026/T-002 AC-001.1 AC-002.1 AC-003.1 six appearances preserve the member session', async ({ page, request }) => {
  test.slow();
  await signUpCustomer(page, request);
  await expect(page).toHaveTitle('X-Coach');
  await page.setViewportSize({ width: 320, height: 720 });
  const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-palette', 'blue');
  await expect(root).toHaveAttribute('data-mode', 'dark');
  const verify = async (palette: 'blue' | 'mint' | 'violet', mode: 'light' | 'dark') => {
    await trigger.press('Enter');
    await page.getByRole('combobox', { name: 'Palette', exact: true }).selectOption(palette);
    await page.getByRole('combobox', { name: 'Appearance mode', exact: true }).selectOption(mode);
    await expect(page.getByRole('combobox', { name: 'Appearance mode', exact: true })).toBeInViewport();
    const audit = await new AxeBuilder({ page })
      .include('.appearance-inline')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await page.reload();
    await expect(root).toHaveAttribute('data-palette', palette);
    await expect(root).toHaveAttribute('data-mode', mode);
    await expect(page.locator('body')).toHaveCSS('color-scheme', mode);
    await expect(trigger).toHaveCSS('color', {
      blue: mode === 'dark' ? 'rgb(141, 164, 255)' : 'rgb(46, 76, 219)',
      mint: mode === 'dark' ? 'rgb(145, 231, 223)' : 'rgb(17, 94, 89)',
      violet: mode === 'dark' ? 'rgb(182, 180, 255)' : 'rgb(91, 33, 182)',
    }[palette]);
    await expect(page.locator('header .coach-mark .stroke-primary')).toHaveCSS('stroke', 'rgb(66, 101, 249)');
    await expect(page).toHaveURL(/\/hoje$/u);
  };
  await verify('blue', 'light');
  await verify('blue', 'dark');
  await verify('mint', 'light');
  await verify('mint', 'dark');
  await verify('violet', 'light');
  await verify('violet', 'dark');

  // 026/NFR-002: the theme switch must not cover the mobile meal action.
  await page.goto('/nutricao');
  const logMeal = page.getByTestId('nutrition-start-mobile');
  await expect(logMeal).toBeVisible();
  const [action, appearance] = await Promise.all([logMeal.boundingBox(), trigger.boundingBox()]);
  if (!action || !appearance) throw new Error('Expected both mobile actions');
  expect(appearance.y + appearance.height).toBeLessThanOrEqual(action.y);
  await logMeal.click({ trial: true });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await trigger.press('Enter');
  const options = page.locator('.appearance-options');
  await expect(options).toBeInViewport({ ratio: 1 });
  expect(await options.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
  await expect(options.getByRole('combobox', { name: 'Palette' })).toBeInViewport({ ratio: 1 });
  await expect(options.getByRole('combobox', { name: 'Appearance mode' })).toBeInViewport({ ratio: 1 });
});

test('026/T-002 AC-001.1 site and operator origins retain independent preferences', async ({ page }) => {
  const verify = async (url: string) => {
    await page.goto(url);
    await expect(page).toHaveTitle(/X-Coach/iu);
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-palette', 'blue');
    await page.getByRole('button', { name: 'Appearance', exact: true }).click();
    await page.getByRole('combobox', { name: 'Palette', exact: true }).selectOption('mint');
    await page.reload();
    await expect(root).toHaveAttribute('data-palette', 'mint');
  };
  await verify(origins.site);
  await verify(origins.backoffice);
});
