import { expect, test } from '@playwright/test';
import { origins } from './origins';

test('031/T-001 AC-001.1 AC-002.1 AC-003.1 AC-004.1 signature and browser icon', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(origins.site);
  const marks = page.locator('svg[data-rising-x]');
  await expect(marks).toHaveCount(2);
  const reference = marks.first().locator('path');
  const geometry = await reference.evaluateAll((paths) => paths.map((path) => path.getAttribute('d')));
  expect(geometry).toHaveLength(2);
  const verify = async () => {
    await expect(marks.first()).toBeVisible();
    await expect(marks.first()).toHaveAttribute('aria-hidden', 'true');
    await expect(reference.first()).toHaveCSS('fill', 'rgb(66, 101, 249)');
    await expect(reference.last()).toHaveCSS('fill', 'rgb(56, 189, 248)');
    const icon = page.locator('link[rel="icon"][type="image/svg+xml"]').first();
    await expect(icon).toBeAttached();
    const href = await icon.getAttribute('href');
    if (!href) throw new Error('Missing favicon URL');
    const response = await page.request.get(new URL(href, page.url()).href);
    expect(response.ok()).toBe(true);
    const svg = await response.text();
    geometry.forEach((path) => expect(svg).toContain(`d="${path}"`));
    expect(svg).toContain('#4265f9');
    expect(svg).toContain('#38bdf8');
    const sizes = await icon.evaluate(async (link) => {
      const image = new Image();
      image.src = (link as HTMLLinkElement).href;
      await image.decode();
      return [16, 32].map((size) => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Missing canvas');
        context.drawImage(image, 0, 0, size, size);
        const pixel = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data);
        return [pixel(size / 4, size / 4), pixel(size * 0.75, size / 4), pixel(0, 0)[3]];
      });
    });
    sizes.forEach((item) => expect(item).toEqual([[66, 101, 249, 255], [56, 189, 248, 255], 0]));
  };
  await verify();
  await page.setViewportSize({ width: 1440, height: 900 });
  const home = page.getByRole('link', { name: 'X-Coach, início', exact: true });
  await expect(home).toHaveAttribute('href', '/');
  await home.press('Enter');
  await expect(page).toHaveURL(`${origins.site}/`);
  await page.goto(`${origins.web}/entrar`);
  await verify();
  await page.goto(`${origins.backoffice}/entrar`);
  await verify();
  await expect(page.getByText('backoffice', { exact: true }).first()).toBeVisible();
});
