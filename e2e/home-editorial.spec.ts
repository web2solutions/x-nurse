import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedFood } from './nutrition-support';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';
import {
  db, seedExercise, seedProgram, withLaunchState,
} from './training-support';

// 005/FR-050 to FR-055 (XNU-555): the living opening and the editorial of the home page, through
// the real site, the real API, and real Postgres.

const { site, web } = origins;
const glance = { width: 1280, height: 800 };
const phone = { width: 390, height: 844 };
const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
const tag = randomUUID().slice(0, 8);
const exercise = `Remada ${tag}`;
const macros = {
  calories: 208, protein: 20, carbohydrate: 0, fat: 13,
};

test.beforeAll(async () => {
  const client = await db();
  try {
    await seedFood(client, {
      namePt: `Truta ${tag}`, category: 'Frutos do Mar', nutrients: macros, confirmedFields: Object.keys(macros),
    });
    await seedExercise(client, { name: exercise, muscle: 'costas' });
    await seedProgram(client, {
      title: `Casa ${tag}`,
      days: [{
        label: 'A',
        lines: [{
          exerciseName: exercise, setCount: 3, repLow: 8, repHigh: 12,
        }],
      }],
    });
  } finally {
    await client.end();
  }
});

const opening = (page: Page) => page.locator('[data-design="public-home-hero"]');
const verb = (page: Page, name: string) => opening(page).getByRole('heading', { level: 1 })
  .getByRole('button', { name, exact: true });
const map = (page: Page) => page.getByRole('navigation', { name: 'Mapa dos catálogos' });

async function insideFirstScreen(page: Page, selector: string, height: number) {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `${selector} has a box`).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(height + 1);
}

test('005/AC-050.1 AC-052.1 the opening shows the sentence, the plate, and every catalog', async ({ page, request }) => {
  // Another spec may turn the launch on, which hides what no operator confirmed.
  await withLaunchState(false, async () => {
    const product = await publishProduct(request, noShelf);
    try {
      await page.setViewportSize(glance);
      await page.goto(ptSite(site, '/'));
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(/O que você come, toma e treina\.\s*Um só coach\./u);
      await expect(verb(page, 'come')).toHaveAttribute('aria-pressed', 'true');
      await expect(opening(page).locator('[data-bench]')).toHaveAttribute('data-bench', 'eat');
      const kinds = await map(page).locator('a[data-live-section]').evaluateAll(
        (links) => links.map((link) => link.getAttribute('data-live-section')),
      );
      expect(kinds[0]).toBe('food');
      expect(kinds).toEqual(expect.arrayContaining(['food', 'peptide', 'exercise', 'program']));
      await expect(map(page).getByRole('link', { name: /^Alimentos: [\d.]+ alimentos?$/u })).toBeVisible();
      await insideFirstScreen(page, 'nav[aria-label="Mapa dos catálogos"]', glance.height);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    } finally {
      await product.archive();
    }
  });
});

test('005/AC-050.2 AC-051.3 a verb brings its objects to the front, by pointer and keyboard', async ({ page, request }) => {
  const product = await publishProduct(request, noShelf);
  try {
    await page.setViewportSize(glance);
    await page.goto(ptSite(site, '/'));
    await expect(async () => {
      await verb(page, 'toma').click();
      await expect(verb(page, 'toma')).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 });
    }).toPass();
    await expect(verb(page, 'come')).toHaveAttribute('aria-pressed', 'false');
    await expect(opening(page).locator('[data-bench]')).toHaveAttribute('data-bench', 'take');
    await expect(map(page).locator('[data-shelf="take"]')).toHaveAttribute('data-chosen', 'true');
    await verb(page, 'treina').focus();
    await page.keyboard.press('Enter');
    await expect(opening(page).locator('[data-bench]')).toHaveAttribute('data-bench', 'train');
    await expect(map(page).locator('[data-shelf="train"]')).toHaveAttribute('data-chosen', 'true');
    const labels = await opening(page).locator('[data-bench-label]').allTextContents();
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.join(' | ')).not.toMatch(/\d\s?(mcg|mg|ml|ui)\b|dose|garantid/iu);
  } finally {
    await product.archive();
  }
});

test('005/AC-051.1 AC-051.2 a label follows the published record', async ({ page }) => {
  const client = await db();
  const name = `Salmão ${tag}`;
  const label = opening(page).locator('[data-bench-label="main"]');
  try {
    const id = await seedFood(client, {
      namePt: name, category: 'Frutos do Mar', nutrients: { ...macros, protein: 21 }, confirmedFields: Object.keys(macros),
    });
    await expect(async () => {
      await page.goto(ptSite(site, '/'));
      await expect(label).toContainText(/Salmão|Truta/u, { timeout: 1_000 });
    }).toPass();
    await client.query('UPDATE foods SET retired = true WHERE id = $1', [id]);
    await expect(async () => {
      await page.goto(ptSite(site, '/'));
      await expect(label).not.toContainText(name, { timeout: 1_000 });
    }).toPass();
  } finally {
    await client.end();
  }
});

test('005/AC-053.1 the blocks tell one story and keep every link', async ({ page, request }) => {
  // Another spec may turn the launch on, which hides what no operator confirmed.
  await withLaunchState(false, async () => {
    const product = await publishProduct(request, noShelf);
    try {
      await page.setViewportSize(glance);
      await page.goto(ptSite(site, '/'));
      const order = await page.locator('[data-home-block]').evaluateAll(
        (blocks) => blocks.map((block) => block.getAttribute('data-home-block')),
      );
      expect(order).toEqual(['eat', 'take', 'train', 'day', 'tools', 'start']);
      const links = await page.locator('main a').evaluateAll(
        (anchors) => [...new Set(
          anchors.map((anchor) => (anchor as HTMLAnchorElement).href.split('#')[0]),
        )],
      );
      expect(links).toEqual(expect.arrayContaining([
        ...['/peptideos', '/alimentos', '/exercicios', '/programas', '/calculadoras',
          '/guia/reconstituicao', '/glossario']
          .map((path) => `${site}${ptPublicPath(path)}`),
        ...['/hoje', '/protocolos', '/estoque', '/estimativa', '/nutricao', '/nutricao/meta', '/nutricao/medidas',
          '/treinos', '/treinos/historico', '/treinos/social', '/treinos/ranking', '/progresso', '/exames', '/grupo',
          '/feed', '/pedidos', '/compartilhar', '/alertas'].map((path) => `${web}${path}`),
      ]));
      // 005/NFR-017
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(height).toBeLessThanOrEqual(5_200);
    } finally {
      await product.archive();
    }
  });
});

test('005/AC-053.2 the plate adds up what the visitor serves', async ({ page }) => {
  await page.goto(ptSite(site, '/'));
  const block = page.locator('[data-home-block="eat"]');
  const totals = block.getByTestId('home-plate-totals');
  const before = await totals.innerText();
  const food = block.getByRole('button', { pressed: true }).first();
  await expect(async () => {
    if (await totals.innerText() === before) await food.click();
    expect(await totals.innerText()).not.toBe(before);
  }).toPass();
  const cookies = await page.context().cookies();
  expect(cookies).toEqual([]);
});

test('005/AC-053.3 a muscle shows its own exercises', async ({ page }) => {
  // Another spec may turn the launch on, which hides what no operator confirmed.
  await withLaunchState(false, async () => {
    await page.goto(ptSite(site, '/'));
    const block = page.locator('[data-home-block="train"]');
    await expect(async () => {
      await block.getByRole('button', { name: /^Costas/u }).click();
      await expect(block.getByTestId('home-body')).toHaveAttribute('data-muscle', 'back', { timeout: 1_000 });
    }).toPass();
    const href = await block.getByTestId('home-body-exercises').getByRole('link').first().getAttribute('href');
    const client = await db();
    try {
      const name = decodeURIComponent(href!.split('/').at(-1)!);
      const found = await client.query(
        'SELECT primary_muscle FROM library_exercises WHERE normalized_name = $1',
        [name],
      );
      expect(found.rows[0]?.primary_muscle).toMatch(/back|costas|lats|dors|trap/iu);
    } finally {
      await client.end();
    }
  });
});

test('005/FR-053 007/FR-009 after the launch the training block keeps its exercises', async ({ page }) => {
  await withLaunchState(true, async () => {
    await page.goto(ptSite(site, '/'));
    const block = page.locator('[data-home-block="train"]');
    await expect(block).toBeVisible();
    await block.locator('a[data-domain="exercise"]').click();
    await expect(page).toHaveURL(/\/pt\/exercises/u);
  });
});

test('005/AC-054.1 the search finds an exercise and opens it', async ({ page }) => {
  await page.goto(ptSite(site, '/'));
  const field = opening(page).getByRole('combobox');
  await field.fill(exercise);
  await opening(page).getByRole('option', { name: new RegExp(exercise, 'u') }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(exercise);
});

test('005/AC-055.1 reduced motion keeps the finished picture of each choice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(ptSite(site, '/'));
  const bench = opening(page).locator('[data-bench]');
  await expect(async () => {
    await verb(page, 'treina').click();
    await expect(bench).toHaveAttribute('data-bench', 'train', { timeout: 1_000 });
  }).toPass();
  await expect(bench).toHaveAttribute('data-live', 'false');
  await expect(bench.locator('canvas')).toHaveCount(0);
  const picture = bench.locator('img[data-still="train"]:visible');
  await expect(picture).toHaveCount(1);
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  const audit = await new AxeBuilder({ page }).include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(audit.violations.map(({ id, nodes }) => ({
    id, at: nodes.map((node) => node.target),
  }))).toEqual([]);
});

test('005/AC-055.2 the first answer already holds the sentence, the map, and the picture', async ({ request }) => {
  const html = await (await request.get(ptSite(site, '/'))).text();
  expect(html).toMatch(/Um só coach\./u);
  expect(html).toMatch(/aria-label="Alimentos: [\d.]+ alimentos?"/u);
  expect(html).toMatch(/<img[^>]+data-still="eat"/u);
  expect(html).toContain(ptPublicPath('/exercicios'));
});

test('005/AC-055.3 a phone sees the plate first and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize(phone);
  await page.goto(ptSite(site, '/'));
  await insideFirstScreen(page, '[data-bench]', phone.height);
  const wide = await page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth));
  expect(wide).toBeLessThanOrEqual(0);
  await expect(opening(page).locator('[data-bench]')).toHaveCSS('touch-action', 'pan-y');
});

test('005/NFR-015 the 3D program waits for the page', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script' && /bench-scene|three/iu.test(request.url())) scripts.push(request.url());
  });
  await page.goto(ptSite(site, '/'), { waitUntil: 'domcontentloaded' });
  expect(scripts).toEqual([]);
});
