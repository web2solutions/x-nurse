import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import {
  db, memberPassword, newEmail, signUpMember,
} from './training-support';
import { seedFood } from './nutrition-support';

// 005/FR-035 (XNU-322): the site header is one row on every width with every catalog
// published. The published site wrapped while a suite with few catalogs passed, so these
// cases publish one item of every kind first. Real site, real API, real Postgres.

const { site, web } = origins;
const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
const phone = { width: 390, height: 844 };
const wide = { width: 1280, height: 800 };
const widths = [320, 390, 768, 1024, 1280, 1440, 1920];
const kinds = ['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const;
const groupedCatalogs = [
  'Peptídeos', 'Esteroides', 'SARMs', 'Suplementos', 'Controle de danos', 'Stacks',
];

// A missing control fails its step instead of using up the test.
test.use({ actionTimeout: 15_000 });

const banner = (page: Page) => page.getByRole('banner');
const catalogs = (page: Page) => banner(page).getByRole('button', { name: 'Catálogos' });

/** Presses the page margin, below the header and away from any panel. */
const pressOutside = (page: Page) => page.mouse.click(4, 600);

/** Publishes one item of every catalog, runs the work, and takes the items off again. */
async function withEveryCatalog(
  request: APIRequestContext,
  work: () => Promise<void>,
): Promise<void> {
  const tag = randomUUID().slice(0, 8);
  const stackId = randomUUID();
  const client = await db();
  const archives: (() => Promise<void>)[] = [];
  let foodId: string | null = null;
  try {
    await kinds.reduce(async (previous, kind) => {
      await previous;
      archives.push((await publishProduct(request, noShelf, kind)).archive);
    }, Promise.resolve());
    await client.query(
      'INSERT INTO stacks (id, slug, name, summary) VALUES ($1, $2, $3, $4)',
      [stackId, `cabecalho-${tag}`, `Cabeçalho ${tag}`, 'Resumo'],
    );
    foodId = await seedFood(client, { namePt: `Alimento ${tag}`, nutrients: { calories: 10 } });
    await work();
  } finally {
    await client.query('DELETE FROM stacks WHERE id = $1', [stackId]);
    if (foodId) await client.query('UPDATE foods SET retired = true WHERE id = $1', [foodId]);
    await client.end();
    await archives.reduce(async (previous, archive) => {
      await previous;
      await archive();
    }, Promise.resolve());
  }
}

type Fault = { text: string; problem: string };

/** What is wrong with the header row: a second row, cut text, an overlap, or side scroll. */
async function rowFaults(page: Page): Promise<Fault[]> {
  return banner(page).evaluate((header) => {
    const faults: Fault[] = [];
    const label = (node: Element) => node.getAttribute('aria-label')
      ?? node.getAttribute('placeholder') ?? node.textContent?.trim() ?? node.tagName;
    const bar = header.querySelector(':scope > div')!;
    if (header.getBoundingClientRect().height > 72) {
      faults.push({ text: 'header', problem: `height ${header.getBoundingClientRect().height}` });
    }
    const shown = [...bar.querySelectorAll('a, button, input')]
      .filter((node) => node.getClientRects().length > 0);
    const boxes = shown.map((node) => ({ node, box: node.getBoundingClientRect() }));
    const middle = bar.getBoundingClientRect().top + bar.getBoundingClientRect().height / 2;
    boxes.forEach(({ node, box }, index) => {
      if (Math.abs(box.top + box.height / 2 - middle) > 3) {
        faults.push({ text: label(node), problem: 'outside the row' });
      }
      if (box.left < 0 || box.right > document.documentElement.clientWidth) {
        faults.push({ text: label(node), problem: 'outside the window' });
      }
      if (node.scrollWidth > node.clientWidth + 1 && node.tagName !== 'INPUT') {
        faults.push({ text: label(node), problem: 'cut' });
      }
      const words = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      while (words.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        if (range.getBoundingClientRect().height > 30) {
          faults.push({ text: label(node), problem: 'text on two lines' });
        }
      }
      boxes.slice(index + 1).forEach((other) => {
        if (node.contains(other.node) || other.node.contains(node)) return;
        if (box.right > other.box.left + 1 && other.box.right > box.left + 1) {
          faults.push({ text: `${label(node)} / ${label(other.node)}`, problem: 'overlap' });
        }
      });
    });
    const field = shown.find((node): node is HTMLInputElement => node instanceof HTMLInputElement);
    if (field) {
      const style = getComputedStyle(field);
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room = field.clientWidth - parseFloat(style.paddingLeft)
        - parseFloat(style.paddingRight);
      if (pen.measureText(field.placeholder).width > room) {
        faults.push({ text: field.placeholder, problem: 'placeholder cut' });
      }
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
      faults.push({ text: 'page', problem: 'scrolls sideways' });
    }
    return faults;
  });
}

async function expectOneRow(page: Page, state: string): Promise<void> {
  await widths.reduce(async (previous, width) => {
    await previous;
    await page.setViewportSize({ width, height: 900 });
    expect(await rowFaults(page), `${state} at ${width}px`).toEqual([]);
  }, Promise.resolve());
}

test('005/AC-035.1 the header is one row on every width, with a session and without one', async ({ page, request }) => {
  test.setTimeout(240_000);
  await withEveryCatalog(request, async () => {
    await page.setViewportSize(wide);
    await page.goto(`${ptSite(site, '/calculadoras')}`);
    await page.evaluate(() => document.fonts.ready);
    await expect(banner(page).getByRole('link', { name: 'Entrar' })).toBeVisible();
    // Every catalog reached the header, shown or inside a closed panel.
    await expect(page.locator('header nav').first().locator('a')).toHaveCount(groupedCatalogs.length + 3);
    await expectOneRow(page, 'anonymous');

    const email = newEmail('cabecalho');
    await signUpMember(request, email);
    await page.setViewportSize(wide);
    await page.goto(`${web}/entrar`);
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(memberPassword);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/hoje$/u);
    await page.goto(`${ptSite(site, '/calculadoras')}`);
    await page.evaluate(() => document.fonts.ready);
    const avatar = page.getByRole('button', { name: `Conta de ${email}` });
    await expect(avatar).toBeVisible();
    await expectOneRow(page, 'signed in');

    // AC-035.3 for the account menu; AC-035.4: no sign-in offer inside a session.
    await avatar.click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(avatar).toBeFocused();
    await avatar.click();
    await pressOutside(page);
    await expect(page.getByRole('menu')).toBeHidden();
    await page.setViewportSize(phone);
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await expect(banner(page).getByRole('link', { name: 'Peptídeos' })).toBeVisible();
    await expect(banner(page).getByRole('link', { name: 'Entrar' })).toHaveCount(0);
  });
});

test('005/AC-035.2 AC-035.3 AC-035.5 Catálogos works by pointer and keyboard and marks the page', async ({ page, request }) => {
  test.setTimeout(240_000);
  await withEveryCatalog(request, async () => {
    await page.setViewportSize(wide);
    await page.goto(`${ptSite(site, '/calculadoras')}`);
    const nav = banner(page).getByRole('navigation', { name: 'Principal', exact: true });
    const control = catalogs(page);
    await expect(control).toHaveAttribute('aria-expanded', 'false');
    await expect(nav.getByRole('link')).toHaveText(['Alimentos', 'Calculadoras', 'Guia']);
    await expect(nav.getByRole('link', { name: 'Calculadoras' })).toHaveAttribute('aria-current', 'page');

    await control.click();
    await expect(control).toHaveAttribute('aria-expanded', 'true');
    const listed = nav.getByRole('listitem').getByRole('link');
    await expect(listed).toHaveText(groupedCatalogs.map((name) => new RegExp(`^${name}\\d+ `, 'u')));
    await pressOutside(page);
    await expect(listed).toHaveCount(0);

    await control.focus();
    await page.keyboard.press('Enter');
    await expect(listed).toHaveCount(groupedCatalogs.length);
    await page.keyboard.press('Escape');
    await expect(listed).toHaveCount(0);
    await expect(control).toBeFocused();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(listed.first()).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pt\/peptides$/u);
    await expect(listed).toHaveCount(0);
    await control.click();
    await expect(listed.first()).toHaveAttribute('aria-current', 'page');
    await expect(nav.locator('[aria-current]')).toHaveCount(1);
  });
});

test('005/AC-035.4 a phone opens the menu and the search over the page', async ({ page, request }) => {
  test.setTimeout(240_000);
  await withEveryCatalog(request, async () => {
    await page.setViewportSize(phone);
    await page.goto(`${ptSite(site, '/calculadoras')}`);
    const heading = page.locator('h1');
    const before = await heading.boundingBox();
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    const menu = page.getByRole('navigation', { name: 'Principal (móvel)' });
    await expect(menu.getByRole('link', { name: 'Entrar' })).toBeVisible();
    await expect(menu.getByRole('link')).toHaveCount(groupedCatalogs.length + 4);
    const sizes = await menu.getByRole('link').evaluateAll(
      (links) => links.map((link) => link.getBoundingClientRect().height),
    );
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
    expect(await heading.boundingBox()).toEqual(before);

    // The last link is reachable on a short screen: the panel scrolls, not the header.
    await page.setViewportSize({ width: 390, height: 420 });
    await menu.getByRole('link', { name: 'Guia' }).scrollIntoViewIfNeeded();
    await expect(menu.getByRole('link', { name: 'Guia' })).toBeInViewport();
    await page.setViewportSize(phone);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeFocused();

    await page.getByRole('button', { name: 'Abrir busca' }).click();
    const field = banner(page).getByRole('combobox', { name: 'Buscar no catálogo' });
    await expect(field).toBeFocused();
    expect(await heading.boundingBox()).toEqual(before);
    await field.fill('termo-sem-resultado');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pt\/search\?/u);
    await expect(field).toHaveCount(0);

    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await menu.getByRole('link', { name: 'Stacks' }).click();
    await expect(page).toHaveURL(/\/pt\/stacks$/u);
    await expect(menu).toBeHidden();
  });
});

test('005/AC-035.6 enlarged text wraps and is not cut', async ({ page, request }) => {
  test.setTimeout(240_000);
  await withEveryCatalog(request, async () => {
    await page.goto(`${ptSite(site, '/calculadoras')}`);
    await expect(banner(page).getByRole('link', { name: 'Criar conta grátis' })).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 200%; }' });
    await [390, 1024, 1440].reduce(async (previous, width) => {
      await previous;
      await page.setViewportSize({ width, height: 900 });
      const faults = (await rowFaults(page))
        .filter(({ problem }) => ['cut', 'outside the window', 'scrolls sideways'].includes(problem));
      expect(faults, `200% text at ${width}px`).toEqual([]);
    }, Promise.resolve());
  });
});
