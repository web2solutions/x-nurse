import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';

test('031/T-001 AC-001.1 AC-002.1 AC-003.1 AC-004.1 signature and browser icon', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(ptSite(origins.site, '/'), { waitUntil: 'domcontentloaded' });
  const marks = page.locator('svg[data-rising-x]:visible');
  await expect(marks).toHaveCount(2);
  const reference = marks.first().locator('path');
  const geometry = await reference.evaluateAll((paths) => paths.map((path) => path.getAttribute('d')));
  expect(geometry).toHaveLength(2);
  const verifyIcon = async () => {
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
  const verify = async () => {
    await verifyIcon();
    const inspect = async (width: number) => {
      await page.setViewportSize({ width, height: 900 });
      await expect(marks.first()).toBeVisible();
      const signatures = page.locator('.coach-mark:visible');
      if (page.url().startsWith(origins.site)) await expect(signatures).toHaveCount(2);
      await expect(signatures.last()).toBeVisible();
      const fits = await signatures.evaluateAll((items) => items.every((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= document.documentElement.clientWidth
          && element.scrollWidth <= element.clientWidth + 1
          && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
      }));
      expect(fits).toBe(true);
    };
    await inspect(320);
    await inspect(1440);
    await expect(marks.first()).toHaveAttribute('aria-hidden', 'true');
    const name = page.locator('.coach-mark:visible .font-display').first();
    await expect(name).toHaveCSS('font-family', /orbitron/iu);
    expect(await name.evaluate(async (node) => {
      const family = getComputedStyle(node).fontFamily.split(',')[0];
      const faces = await document.fonts.load(`700 16px ${family}`, 'X-Coach');
      return faces.some((face) => face.status === 'loaded');
    })).toBe(true);
    const check = async (palette: string, mode: string) => {
      await page.getByRole('button', { name: /^(Appearance|Aparência)$/u }).press('Enter');
      await page.getByRole('combobox', { name: /^(Palette|Paleta)$/u }).selectOption(palette);
      await page.getByRole('combobox', { name: /^(Appearance mode|Modo de aparência)$/u }).selectOption(mode);
      await page.keyboard.press('Escape');
      const color = mode === 'dark' ? 'rgb(226, 232, 240)' : 'rgb(15, 23, 42)';
      await expect(name).toHaveCSS('color', color);
      // 031/NFR-002. Composite translucent surfaces before measuring the foreground.
      const ratios = await page.locator('.coach-mark:visible .font-display').evaluateAll((words) => (
        words.map((word) => {
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Missing canvas');
          const paint = (value: string) => {
            context.fillStyle = value;
            context.fillRect(0, 0, 1, 1);
          };
          const luminance = () => {
            const pixel = context.getImageData(0, 0, 1, 1).data;
            const linear = (channel: number) => {
              const value = channel / 255;
              return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
            };
            return 0.2126 * linear(pixel[0]!) + 0.7152 * linear(pixel[1]!)
              + 0.0722 * linear(pixel[2]!);
          };
          const surface = (node: Element): void => {
            if (node.parentElement) surface(node.parentElement);
            paint(getComputedStyle(node).backgroundColor);
          };
          paint('white');
          surface(word);
          const background = luminance();
          paint(getComputedStyle(word).color);
          const text = luminance();
          return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
        })
      ));
      ratios.forEach((ratio) => expect(ratio).toBeGreaterThanOrEqual(4.5));
      await expect(reference.first()).toHaveCSS('fill', 'rgb(66, 101, 249)');
      await expect(reference.last()).toHaveCSS('fill', 'rgb(56, 189, 248)');
      const shapes = await marks.evaluateAll((icons) => icons.map((icon) => (
        Array.from(icon.querySelectorAll('path'), (path) => path.getAttribute('d'))
      )));
      shapes.forEach((shape) => expect(shape).toEqual(geometry));
    };
    await check('blue', 'light');
    await check('blue', 'dark');
    await check('mint', 'light');
    await check('mint', 'dark');
    await check('violet', 'light');
    await check('violet', 'dark');
  };
  await verify();
  await page.setViewportSize({ width: 1440, height: 900 });
  const home = page.getByRole('link', { name: 'X-Coach, início', exact: true });
  await expect(home).toHaveAttribute('href', '/pt');
  await home.focus();
  await page.keyboard.press('Tab');
  await expect(home).not.toBeFocused();
  await expect(marks.first()).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(home).toBeFocused();
  await expect(home).not.toHaveCSS('outline-style', 'none');
  await expect(home).not.toHaveCSS('outline-width', '0px');
  await page.emulateMedia({ forcedColors: 'active' });
  const ink = await home.evaluate((link) => getComputedStyle(link).color);
  await expect(reference.first()).toHaveCSS('fill', ink);
  await expect(reference.last()).toHaveCSS('fill', ink);
  await expect(home.locator('.font-display')).toHaveCSS('color', ink);
  await page.emulateMedia({ forcedColors: 'none' });
  await home.press('Enter');
  await expect(page).toHaveURL(`${origins.site}/pt`);
  await page.goto(`${origins.web}/entrar`);
  const installed = async (size: number, expected: string) => {
    const response = await page.request.get(`${origins.web}/icon-${size}.png`);
    expect(response.ok()).toBe(true);
    expect(createHash('sha256').update(await response.body()).digest('hex')).toBe(expected);
  };
  await installed(192, '7af700a63e110c8a41b82d1991571aa9732004bf67789326c4bc55d6c8a07c70');
  await installed(512, '93c5b033c83548406fbb440e2702acf23b8e91364d763e7b60d28aeccc1cf683');
  await verify();
  await page.goto(`${origins.backoffice}/entrar`);
  await verify();
  await expect(page.getByText('backoffice', { exact: true }).first()).toBeVisible();
  await page.goto(origins.model);
  await expect(page.getByRole('button', { name: /^(Appearance|Aparência)$/u })).toBeVisible();
  await expect(page.locator('[data-lane-count]').first()).toBeVisible();
  await verifyIcon();
});
