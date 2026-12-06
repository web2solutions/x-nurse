import { expect, test } from '@playwright/test';

// 009/AC-001.1 and 009/AC-002.1: exercise the shared primary control on a real API-backed screen.
test('the shared primary action uses the approved blue on the real customer screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const health = page.waitForResponse((response) => response.url().endsWith('/v1/health'));
  await page.goto('/entrar');
  const response = await health;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ database: 'ok' });
  await expect(page.getByTestId('system-status')).toHaveText('Servidor e banco de dados conectados');

  const action = page.getByRole('button', { name: 'Entrar', exact: true });
  await expect(action).toBeVisible();
  await expect(action).toHaveCSS('background-color', 'rgb(96, 165, 250)');
  await expect(action).toHaveCSS('color', 'rgb(4, 17, 26)');
  await action.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(action).toBeFocused();
  await expect(action).toHaveCSS('outline-style', 'solid');
  await action.hover();
  await expect(action).toHaveCSS('background-color', 'rgb(69, 148, 255)');
  const contrast = await action.evaluate((element) => {
    const style = getComputedStyle(element);
    const luminance = (color: string) => {
      const channels = color.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
      return channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
    };
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
});
