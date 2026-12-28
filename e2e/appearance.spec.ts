import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { origins } from './origins';
import { signUpCustomer } from './support';

const palettes = ['blue', 'mint', 'violet'] as const;
const modes = ['light', 'dark'] as const;

function channel(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

function luminance(color: string): number {
  const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/u.exec(color);
  if (!match) throw new Error(`Expected an rgb color, got ${color}`);
  const red = channel(Number(match[1]));
  const green = channel(Number(match[2]));
  const blue = channel(Number(match[3]));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(luminance(foreground), luminance(background));
  const darker = Math.min(luminance(foreground), luminance(background));
  return (lighter + 0.05) / (darker + 0.05);
}

async function chooseAppearance(
  page: Page,
  palette: (typeof palettes)[number],
  mode: (typeof modes)[number],
): Promise<void> {
  const trigger = page.getByRole('button', { name: /^(Appearance|Aparência)$/u });
  await trigger.press('Enter');
  await page.getByRole('combobox', { name: /^(Palette|Paleta)$/u }).selectOption(palette);
  await page.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u }).selectOption(mode);
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-palette', palette);
  await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
}

test('030/T-002 AC-001.1 AC-002.1 AC-003.1 six appearances preserve the member session', async ({ page, request }) => {
  test.slow();
  await signUpCustomer(page, request);
  await expect(page).toHaveTitle('X-Coach');
  await page.setViewportSize({ width: 320, height: 720 });
  const trigger = page.getByRole('button', { name: /^(Appearance|Aparência)$/u });
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-palette', 'blue');
  await expect(root).toHaveAttribute('data-mode', 'dark');
  const verify = async (palette: 'blue' | 'mint' | 'violet', mode: 'light' | 'dark') => {
    await trigger.press('Enter');
    await page.getByRole('combobox', { name: /^(Palette|Paleta)$/u }).selectOption(palette);
    await page.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u }).selectOption(mode);
    await expect(page.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u })).toBeInViewport();
    const audit = await new AxeBuilder({ page })
      .include('.appearance-inline')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(audit.violations.map(({ id }) => id)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(root).toHaveAttribute('data-palette', palette);
    await expect(root).toHaveAttribute('data-mode', mode);
    await expect(page.locator('body')).toHaveCSS('color-scheme', mode);
    await expect(trigger).toHaveCSS('color', {
      blue: mode === 'dark' ? 'rgb(141, 164, 255)' : 'rgb(46, 76, 219)',
      mint: mode === 'dark' ? 'rgb(145, 231, 223)' : 'rgb(17, 94, 89)',
      violet: mode === 'dark' ? 'rgb(182, 180, 255)' : 'rgb(91, 33, 182)',
    }[palette]);
    const mark = page.locator('header [data-rising-x] path').first();
    await expect(mark).toHaveCSS('fill', 'rgb(66, 101, 249)');
    await expect(page).toHaveURL(/\/hoje$/u);
  };
  await verify('blue', 'light');
  await verify('blue', 'dark');
  await verify('mint', 'light');
  await verify('mint', 'dark');
  await verify('violet', 'light');
  await verify('violet', 'dark');

  // 030/NFR-002: the theme switch must not cover the mobile meal action.
  await page.goto('/nutricao');
  const logMeal = page.getByTestId('nutrition-start-mobile');
  await expect(logMeal).toBeVisible();
  const [action, appearance] = await Promise.all([logMeal.boundingBox(), trigger.boundingBox()]);
  if (!action || !appearance) throw new Error('Expected both mobile actions');
  expect(appearance.y + appearance.height).toBeLessThanOrEqual(action.y);
  await logMeal.click({ trial: true });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  const header = page.locator('header').filter({ has: trigger });
  await expect(trigger).toBeInViewport({ ratio: 1 });
  await expect(header.locator('[data-rising-x]')).toBeInViewport({ ratio: 1 });
  await expect(header.getByText('X-Coach', { exact: true })).toBeInViewport({ ratio: 1 });
  expect(await header.evaluate((bar) => bar.scrollWidth <= bar.clientWidth)).toBe(true);
  await trigger.press('Enter');
  const options = page.locator('.appearance-options');
  await expect(options).toBeInViewport({ ratio: 1 });
  expect(await options.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
  await expect(options.getByRole('combobox', { name: /^(Palette|Paleta)$/u })).toBeInViewport({ ratio: 1 });
  await expect(options.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u })).toBeInViewport({ ratio: 1 });
});

test('030/T-002 AC-001.1 site and operator origins retain independent preferences', async ({ page }) => {
  test.slow();
  const verify = async (url: string) => {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle(/X-Coach/iu);
    await expect(page.getByRole('button', { name: /^(Appearance|Aparência)$/u })).toBeVisible({ timeout: 60_000 });
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-palette', 'blue');
    await expect(root).toHaveAttribute('data-mode', 'dark');
    const verifyCombination = async (
      palette: (typeof palettes)[number],
      mode: (typeof modes)[number],
    ) => {
      await chooseAppearance(page, palette, mode);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('button', { name: /^(Appearance|Aparência)$/u })).toBeVisible();
      await expect(root).toHaveAttribute('data-palette', palette);
      await expect(root).toHaveAttribute('data-mode', mode);
      if (url === origins.backoffice) {
        const meta = page.locator('meta[name="theme-color"]');
        await expect(meta).toHaveAttribute('content', mode === 'dark' ? '#0b1220' : '#f8fafc');
      }
    };
    await verifyCombination('blue', 'light');
    await verifyCombination('blue', 'dark');
    await verifyCombination('mint', 'light');
    await verifyCombination('mint', 'dark');
    await verifyCombination('violet', 'light');
    await verifyCombination('violet', 'dark');
  };
  await verify(origins.site);
  await verify(origins.backoffice);
});

test('030/T-002 AC-001.1 NFR-001 model viewer keeps readable lane counts in all six appearances', async ({ page }) => {
  test.slow();
  await page.goto(origins.model);
  await expect(page).toHaveTitle('Modelo de dados');
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-palette', 'blue');
  await expect(root).toHaveAttribute('data-mode', 'dark');
  await page.getByRole('button', { name: /Identidade/u }).click();
  const count = page.locator('[data-lane="identity"] [data-lane-count]');
  await expect(count).toBeVisible();
  const search = page.locator('input').first();
  await expect(search).toHaveCSS('color', await page.locator('body').evaluate((body) => getComputedStyle(body).color));

  const verifyCombination = async (
    palette: (typeof palettes)[number],
    mode: (typeof modes)[number],
  ) => {
    await chooseAppearance(page, palette, mode);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(root).toHaveAttribute('data-palette', palette);
    await expect(root).toHaveAttribute('data-mode', mode);
    await page.getByRole('button', { name: /Identidade/u }).click();
    const colors = await count.evaluate((badge) => {
      const style = getComputedStyle(badge);
      return { color: style.color, background: style.backgroundColor };
    });
    expect(contrastRatio(colors.color, colors.background)).toBeGreaterThanOrEqual(4.5);
    await expect(search).toHaveCSS('color', await page.locator('body').evaluate((body) => getComputedStyle(body).color));
  };
  await verifyCombination('blue', 'light');
  await verifyCombination('blue', 'dark');
  await verifyCombination('mint', 'light');
  await verifyCombination('mint', 'dark');
  await verifyCombination('violet', 'light');
  await verifyCombination('violet', 'dark');
});

function boxesOverlap(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
): boolean {
  return !(
    first.x + first.width <= second.x
    || second.x + second.width <= first.x
    || first.y + first.height <= second.y
    || second.y + second.height <= first.y
  );
}

test('030/T-003 AC-002.1 NFR-002 model appearance control stays a circle and clear of the detail panel', async ({ page }) => {
  await page.goto(origins.model);
  await expect(page).toHaveTitle('Modelo de dados');
  await page.getByRole('button', { name: /Identidade/u }).click();
  const trigger = page.getByRole('button', { name: /^(Appearance|Aparência)$/u });
  const detail = page.locator('[data-detail]');
  await expect(trigger).toBeVisible();
  await expect(detail).toBeVisible();
  await expect(trigger).toHaveCSS('padding', '0px');
  await expect(trigger).toHaveCSS('border-radius', '50%');
  const wideTrigger = await trigger.boundingBox();
  const wideDetail = await detail.boundingBox();
  if (!wideTrigger || !wideDetail) throw new Error('Missing model appearance or detail box');
  expect(wideTrigger.width).toBe(wideTrigger.height);
  expect(boxesOverlap(wideTrigger, wideDetail)).toBe(false);

  const verifyWidth = async (width: number) => {
    await page.setViewportSize({ width, height: 720 });
    await expect(trigger).toBeInViewport({ ratio: 1 });
    await trigger.press('Enter');
    const options = page.locator('.appearance-options');
    await expect(options).toBeInViewport({ ratio: 1 });
    expect(await options.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
    const [button, panel, aside] = await Promise.all([
      trigger.boundingBox(), options.boundingBox(), detail.boundingBox(),
    ]);
    if (!button || !panel || !aside) throw new Error('Missing narrow model appearance box');
    expect(button.width).toBe(button.height);
    expect(boxesOverlap(button, aside)).toBe(false);
    expect(boxesOverlap(panel, aside)).toBe(false);
    await page.keyboard.press('Escape');
  };
  await verifyWidth(320);
  await verifyWidth(390);
  await verifyWidth(768);
  await verifyWidth(769);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await verifyWidth(769);
  await verifyWidth(800);
  await verifyWidth(768);
  await verifyWidth(320);
});

test('030/AC-001.2 blocked storage keeps the control usable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
    });
  });
  await page.goto(origins.model);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-mode', 'dark');
  await page.getByRole('button', { name: /^(Appearance|Aparência)$/u }).press('Enter');
  await page.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u }).selectOption('light');
  await expect(root).toHaveAttribute('data-mode', 'light');
});
