import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';

// XNU-45; 009/AC-001.1, 009/AC-003.1, 009/NFR-001. No mocked API or catalog.
test('official identity keeps readable action, text and keyboard-focus colors', async ({ page, request }) => {
  const health = await request.get(`${origins.api}/v1/health`);
  expect(await health.json()).toMatchObject({ database: 'ok' });
  await page.goto(`${ptSite(origins.site, '/calculadoras')}`);
  const action = page.getByRole('banner').getByRole('link', { name: 'Criar conta grátis' });
  await expect(action).toHaveCSS('background-color', 'rgb(66, 101, 249)');
  await expect(action).toHaveCSS('color', 'rgb(255, 255, 255)');
  await action.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(action).toBeFocused();
  await expect(action).toHaveCSS('outline-style', 'solid');
  const checks = await action.evaluate((element) => {
    const style = getComputedStyle(element);
    const background = getComputedStyle(document.body).backgroundColor;
    const luminance = (color: string) => (color.match(/[\d.]+/gu) ?? []).slice(0, 3)
      .map(Number).map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
    const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + 0.05)
      / (Math.min(luminance(a), luminance(b)) + 0.05);
    const region = document.querySelector('main [aria-live="polite"].bg-surface')!;
    const explanation = region.querySelector('.text-muted') ?? region;
    const text = getComputedStyle(explanation).color;
    const card = getComputedStyle(explanation.closest('.bg-surface')!).backgroundColor;
    return {
      action: contrast(style.color, style.backgroundColor),
      focus: contrast(style.outlineColor, background),
      smallText: contrast(text, card),
    };
  });
  expect(checks.action).toBeGreaterThanOrEqual(4.5);
  expect(checks.focus).toBeGreaterThanOrEqual(3);
  expect(checks.smallText).toBeGreaterThanOrEqual(4.5);
  await page.getByLabel('Frasco (mg)').fill('10');
  await page.getByLabel('Água (ml)').fill('2');
  await page.getByLabel('Dose (mcg)').fill('100');
  await expect(page.getByRole('img', { name: /5 mg\/mL/u })).toBeVisible();
});

// 009/NFR-001: the intended faces must be loaded, not merely listed as fallbacks.
test('public display uses Orbitron while accented reading and controls use Inter', async ({ page }) => {
  await page.goto(`${ptSite(origins.site, '/calculadoras')}`);
  await page.evaluate(() => document.fonts.ready);
  const fonts = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const inter = body.getPropertyValue('--font-inter').trim();
    const orbitron = body.getPropertyValue('--font-orbitron').trim();
    const heading = getComputedStyle(document.querySelector('h1')!);
    const input = getComputedStyle(document.querySelector('input')!);
    const label = getComputedStyle(document.querySelector('label')!);
    return {
      inter,
      orbitron,
      heading: heading.fontFamily,
      input: input.fontFamily,
      label: label.fontFamily,
      displayLoaded: document.fonts.check(`${heading.fontWeight} 32px ${heading.fontFamily.split(',')[0]}`, 'Concentração e molécula'),
      readingLoaded: document.fonts.check(`${input.fontWeight} 16px ${input.fontFamily.split(',')[0]}`, 'Água, frequência, ação'),
      loadedDisplayFace: [...document.fonts].some((face) => face.family.replace(/["']/gu, '') === heading.fontFamily.split(',')[0]!.replace(/["']/gu, '').trim()
        && face.weight === heading.fontWeight && face.status === 'loaded'),
      loadedReadingFace: [...document.fonts].some((face) => face.family.replace(/["']/gu, '') === input.fontFamily.split(',')[0]!.replace(/["']/gu, '').trim()
        && face.weight === input.fontWeight && face.status === 'loaded'),
    };
  });
  expect(fonts.inter).not.toBe('');
  expect(fonts.orbitron).not.toBe('');
  expect(fonts.heading.replace(/["']/gu, '')).toContain(fonts.orbitron.split(',')[0]!.replace(/["']/gu, '').trim());
  expect(fonts.input.replace(/["']/gu, '')).toContain(fonts.inter.split(',')[0]!.replace(/["']/gu, '').trim());
  expect(fonts.label.replace(/["']/gu, '')).toContain(fonts.inter.split(',')[0]!.replace(/["']/gu, '').trim());
  expect(fonts.displayLoaded).toBe(true);
  expect(fonts.readingLoaded).toBe(true);
  expect(fonts.loadedDisplayFace).toBe(true);
  expect(fonts.loadedReadingFace).toBe(true);
  await page.goto(ptSite(origins.site, '/privacidade'));
  // The published legal body is paragraphs. The draft also has section headings.
  const editorial = await page.locator('article h2, article p').first().evaluate((reading) => ({
    family: getComputedStyle(reading).fontFamily,
    reading: getComputedStyle(document.body).getPropertyValue('--font-inter').trim(),
  }));
  expect(editorial.family.replace(/["']/gu, '')).toContain(editorial.reading.split(',')[0]!.replace(/["']/gu, '').trim());
});

[390, 1024, 1440].forEach((width) => {
  test(`009/NFR-001 public typography reflows at ${width}px and 200% text size`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await ['/', '/calculadoras', '/privacidade'].reduce(async (previous, path) => {
      await previous;
      await page.goto(ptSite(origins.site, path));
      await page.addStyleTag({ content: ':root { font-size: 200%; }' });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => ({
        width: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(overflow.content, `${path} at ${width}px with enlarged text`).toBeLessThanOrEqual(overflow.width);
      if (path === '/calculadoras') {
        await page.getByLabel('Água (ml)').fill('0');
        await expect(page.getByRole('main').getByRole('status')).toContainText('maiores que zero');
      }
    }, Promise.resolve());
  });
});
