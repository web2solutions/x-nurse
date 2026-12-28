import {
  expect, test, type Locator, type Page,
} from '@playwright/test';
import { db, seedFood, site } from './nutrition-support';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { withLaunchState } from './training-support';

// 005/FR-032 (XNU-211): on 1280×800 the opening of an item page, a domain guide, and the home
// page is read in one glance below the site header. Real site, real API, real Postgres.

const glance = { width: 1280, height: 800 };
const phone = { width: 390, height: 844 };
const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };

async function fullyBelowHeader(page: Page, target: Locator) {
  const header = page.locator('header[data-design="public-shell"]');
  await expect(header).toBeVisible();
  await expect(target).toBeVisible();
  const headerBox = await header.boundingBox();
  const box = await target.boundingBox();
  expect(headerBox, 'site header has a box').not.toBeNull();
  expect(box, 'target has a box').not.toBeNull();
  const top = headerBox!.y + headerBox!.height;
  expect(box!.y, 'target starts below the header').toBeGreaterThanOrEqual(top - 1);
  expect(box!.y + box!.height, 'target ends inside the window').toBeLessThanOrEqual(glance.height + 1);
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(glance.width + 1);
}

async function unscrolled(page: Page) {
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
}

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ));
  expect(overflow).toBeLessThanOrEqual(0);
}

async function withSequence(
  request: Parameters<typeof publishProduct>[0],
  facts: Parameters<typeof publishProduct>[1],
) {
  const product = await publishProduct(request, facts);
  const client = await db();
  try {
    await client.query(
      'UPDATE products SET guide = $1::jsonb WHERE slug = $2',
      [JSON.stringify({
        scalars: { aminoAcidSequence: 'Gly-His-Lys' },
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
      }), product.slug],
    );
  } finally {
    await client.end();
  }
  return product;
}

test.describe('005/FR-032 one-glance openings', () => {
  test('AC-032.1 a peptide sheet shows name, scene, fact, and stock without scrolling', async ({
    page, request,
  }) => {
    test.setTimeout(120_000);
    const product = await withSequence(request, {
      ...noShelf,
      halfLife: '2 hours',
      commonDose: '2 mg',
      vialSize: '50 mg',
      primaryRoute: 'subcutaneous',
    });
    try {
      await page.setViewportSize(glance);
      await page.goto(`${ptSite(origins.site, '/peptideos')}/${product.slug}`);
      await unscrolled(page);
      const hero = page.locator('[data-sheet-hero="peptide"]');
      await fullyBelowHeader(page, hero.getByRole('heading', { level: 1, name: product.name }));
      await fullyBelowHeader(page, hero.locator('[data-sheet-opening="peptide"]'));
      await fullyBelowHeader(page, hero.getByRole('list', { name: 'Fatos do registro' }));
      await fullyBelowHeader(page, hero.getByRole('link', { name: 'Adicionar ao meu estoque' }));
    } finally {
      await product.archive();
    }
  });

  test('AC-032.2 a food sheet shows name and scene without scrolling', async ({ page }) => {
    test.setTimeout(120_000);
    await withLaunchState(true, async () => {
      const client = await db();
      let foodId = '';
      try {
        foodId = await seedFood(client, {
          namePt: 'Glance food',
          category: 'Outros',
          nutrients: {
            calories: 120, protein: 20, carbohydrate: 2, fat: 4,
          },
          confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
        });
      } finally {
        await client.end();
      }
      await page.setViewportSize(glance);
      await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`);
      await unscrolled(page);
      const hero = page.locator('[data-sheet-hero="food"]');
      await fullyBelowHeader(page, hero.getByRole('heading', { level: 1 }));
      await fullyBelowHeader(page, hero.locator('[data-sheet-opening="food"]'));
    });
  });

  test('AC-032.3 the peptide guide shows title, scene, and the list button', async ({
    page, request,
  }) => {
    test.setTimeout(120_000);
    const product = await withSequence(request, noShelf);
    try {
      await page.setViewportSize(glance);
      await page.goto(`${ptSite(origins.site, '/guia')}/peptideos`);
      await unscrolled(page);
      await fullyBelowHeader(page, page.getByRole('heading', { level: 1 }));
      await fullyBelowHeader(page, page.getByTestId('peptide-stage').locator('[data-stage]'));
      await fullyBelowHeader(page, page.getByRole('link', { name: /Ver os \d+ peptídeos/u }));
    } finally {
      await product.archive();
    }
  });

  test('AC-032.5 the home hero shows title, search, and catalog map', async ({ page, request }) => {
    test.setTimeout(120_000);
    const product = await publishProduct(request, noShelf);
    try {
      await page.setViewportSize(glance);
      await page.goto(ptSite(origins.site, '/'));
      await unscrolled(page);
      await fullyBelowHeader(page, page.getByRole('heading', { level: 1 }));
      await fullyBelowHeader(page, page.getByPlaceholder('Buscar BPC-157, semaglutida, creatina…'));
      await fullyBelowHeader(page, page.getByRole('navigation', { name: 'Mapa dos catálogos' }));
    } finally {
      await product.archive();
    }
  });

  test('AC-032.4 item, guide, home, and a page-header screen do not scroll sideways at 390 px', async ({
    page, request,
  }) => {
    test.setTimeout(120_000);
    const product = await withSequence(request, {
      ...noShelf,
      halfLife: '2 hours',
      commonDose: '2 mg',
      vialSize: '50 mg',
    });
    try {
      await page.setViewportSize(phone);
      await page.goto(`${ptSite(origins.site, '/peptideos')}/${product.slug}`);
      await noSideways(page);
      await page.goto(`${ptSite(origins.site, '/guia')}/peptideos`);
      await noSideways(page);
      await page.goto(ptSite(origins.site, '/'));
      await noSideways(page);
      await page.goto(`${ptSite(origins.site, '/calculadoras')}`);
      await noSideways(page);
    } finally {
      await product.archive();
    }
  });
});
