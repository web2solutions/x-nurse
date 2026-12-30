import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedFood } from './nutrition-support';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';
import { db, seedExercise, seedProgram } from './training-support';

// 005/FR-027 (XNU-178): the home sells the compound catalogs, every public page, and every app,
// through the real site, the real API, and real Postgres.

const { site, web } = origins;
const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
const roles = ['nutrition', 'training', 'compounds', 'performance'];
const tag = randomUUID().slice(0, 8);
const officialCategoryName = 'Controle de danos';

async function officialCategoryListed(): Promise<boolean> {
  const client = await db();
  try {
    const found = await client.query(
      `SELECT 1
         FROM product_categories c
         JOIN products p ON p.category_id = c.id
        WHERE c.name_pt = $1 AND p.lifecycle = 'published'
        LIMIT 1`,
      [officialCategoryName],
    );
    return found.rows.length > 0;
  } finally {
    await client.end();
  }
}

test.beforeAll(async () => {
  const client = await db();
  try {
    await seedFood(client, {
      namePt: `Home ${tag}`, category: 'Outros', nutrients: { calories: 100 }, confirmedFields: ['calories'],
    });
    await seedExercise(client, { name: `Home ${tag}`, muscle: 'peito' });
    await seedProgram(client, { title: `Home ${tag}`, days: [] });
  } finally {
    await client.end();
  }
});

async function shelfCount(page: Page, kind: string): Promise<number> {
  await page.goto(ptSite(site, '/'));
  const card = page.locator(`a[data-domain="${kind}"]`);
  if (await card.count() === 0) return 0;
  const text = await card.innerText();
  return Number((/([\d.]+) fichas?/u.exec(text)?.[1] ?? '0').replace(/\./gu, ''));
}

test('005/AC-027.1 catalogs, pages, and apps are illustrated and every link works', async ({ page, request }) => {
  test.setTimeout(420_000);
  const product = await publishProduct(request, noShelf);
  try {
    await page.goto(ptSite(site, '/'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText('O que você come, toma e treina');
    const map = page.getByRole('navigation', { name: 'Mapa dos catálogos' });
    await expect(map.getByRole('link', { name: /^Peptídeos: [\d.]+ fichas?$/u })).toBeVisible();

    const catalogs = page.locator('#catalogos');
    await expect(catalogs.locator('svg[data-compound-art="peptide"]')).toBeVisible();
    await expect(catalogs.getByRole('list', { name: 'Fichas de Peptídeos' }).getByRole('link').first()).toBeVisible();
    const order = await page.locator('#catalogos, [data-home-pages], #apps').evaluateAll(
      (sections) => sections.map((section) => section.id || 'pages'),
    );
    expect(order).toEqual(['catalogos', 'apps', 'pages']);
    await roles.reduce(async (previous, role) => {
      await previous;
      const suite = page.locator(`li[data-role="${role}"]`);
      await expect(suite.locator(`svg[data-role-scene="${role}"]`)).toBeVisible();
      expect(await suite.getByRole('link').count(), `${role} has apps`).toBeGreaterThan(1);
    }, Promise.resolve());

    // Product sheets are left to their own specs: a parallel worker may archive one meanwhile.
    const links = await page.locator(
      'nav[aria-label="Mapa dos catálogos"] a, a[data-domain], [data-home-pages] a, #apps a',
    ).evaluateAll(
      (anchors) => [...new Set(anchors.map((anchor) => (anchor as HTMLAnchorElement).href))],
    );
    expect(links).toEqual(expect.arrayContaining([
      ...['/peptideos', '/alimentos', '/exercicios', '/programas', '/calculadoras', '/glossario'].map((path) => `${site}${ptPublicPath(path)}`),
      ...['/hoje', '/protocolos', '/estoque', '/nutricao', '/treinos', '/progresso', '/exames', '/grupo'].map((path) => `${web}${path}`),
    ]));
    await links.reduce(async (previous, href) => {
      await previous;
      const response = await page.goto(href);
      expect(response?.status(), `${href} opens`).toBe(200);
      // An app asks a visitor to sign in; a public page shows its own title.
      if (href === `${web}/criar-conta`) {
        await expect(page).toHaveURL(href);
      } else if (href.startsWith(web)) {
        await expect(page).toHaveURL(/\/entrar/u);
      } else {
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      }
    }, Promise.resolve());
  } finally {
    await product.archive();
  }
});

test('005/AC-027.2 the shelf counts what is published right now', async ({ page, request }) => {
  test.setTimeout(180_000);
  // Supplements are rarely published by other specs, so this count belongs to this test; the
  // comparison retries because a parallel worker may still publish or archive one.
  await expect(async () => {
    const before = await shelfCount(page, 'supplement');
    const product = await publishProduct(request, noShelf, 'supplement');
    let during = 0;
    try {
      during = await shelfCount(page, 'supplement');
    } finally {
      await product.archive();
    }
    const after = await shelfCount(page, 'supplement');
    expect([during, after]).toEqual([before + 1, before]);
  }).toPass({ timeout: 150_000 });
  // No card ever announces an empty catalog.
  await expect(page.locator('a[data-domain]').filter({ hasText: /\b0 \p{L}+/u })).toHaveCount(0);
});

test('005/AC-027.3 the copy is affirmative, states the age rule, and promises no result', async ({ page, request }) => {
  const product = await publishProduct(request, noShelf, 'supply');
  const title = officialCategoryName;
  try {
    // Read the listed official category before the page load. A later seed
    // must not make this case require a chip the already rendered page lacks.
    const officialCategory = await officialCategoryListed();
    await page.goto(ptSite(site, '/'));
    const main = page.locator('main');
    await expect(main.getByText('Área do cliente para maiores de 21 anos.').first()).toBeVisible();
    // XNU-310, XNU-318, 005/FR-027: the official title must appear on the map
    // and the card. The same catalog name may also appear as a category chip.
    const map = main.locator('a[data-live-section="supply"]');
    const card = main.locator('li[data-live-section="supply"] h3');
    await expect(map.getByText(title, { exact: true })).toHaveCount(1);
    await expect(card).toHaveText(title);
    // GoalFinder shows the fullest categories first. Expand the list when the
    // seeded official chip is off the first page, then strip every occurrence
    // of that allowed name before the harm-term check.
    const expand = main.getByRole('button', { name: /Ver todas as \d+ categorias/u });
    if (await expand.count()) {
      await expand.click();
      await expect(expand).toHaveCount(0);
    }
    const chips = main.getByRole('radio', { name: title });
    // When a published product already used the official category before the
    // load, GoalFinder must show that chip so the exemption is exercised.
    // A parallel cleanup can empty the category after the first read; re-read
    // then, and fail only when a published product is still listed.
    if (officialCategory) {
      const chipMissing = await chips.count() === 0;
      const stillListed = chipMissing ? await officialCategoryListed() : true;
      if (!chipMissing || stillListed) {
        await expect(chips.first()).toBeVisible();
      }
    }
    const text = (await main.innerText()).replaceAll(title, '');
    expect(text).not.toMatch(/garantid|resultado garantido|substitui (seu|o) (médico|nutricionista|treinador|personal)/iu);
    expect(text).not.toMatch(/idade verificada|x-pecial/iu);
    expect(text).not.toMatch(/\b(risco|dano|perigo|contenção|efeito colateral|overdose)s?\b/iu);
    // The illustrated part names no person and shows no dose that could pass for a record.
    await expect(main.locator('#catalogos, [data-home-sheet], #apps').getByText(/\d+\s?(mcg|mg|kg|kcal)\b/u)).toHaveCount(0);
  } finally {
    await product.archive();
  }
});

test('005/AC-027.4 the home fits a phone and shows finished art under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ptSite(site, '/'));
  const width = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth, screen: document.documentElement.clientWidth,
  }));
  expect(width.content).toBeLessThanOrEqual(width.screen);
  const unfinished = await page.locator('main svg .catalog-draw').evaluateAll(
    (paths) => paths.filter((path) => {
      const style = getComputedStyle(path);
      return style.animationName !== 'none' || parseFloat(style.strokeDashoffset) !== 0;
    }).length,
  );
  expect(unfinished).toBe(0);
  const audit = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const violations = audit.violations.map(({ id, nodes }) => ({
    id, at: nodes.map((node) => node.target),
  }));
  expect(violations).toEqual([]);
});
