import { readFileSync } from 'node:fs';
import {
  expect, test as base, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// XNU-179 (005/FR-009, FR-028, FR-029, FR-030): the guide hub, the peptide guide, the list and the
// sheet draw the published sequence and structure. Real screens, real API, real Postgres.

const { site } = origins;
const structure = readFileSync(new URL('./fixtures/dsip-calculated.sdf', import.meta.url), 'utf8');

type Peptide = Awaited<ReturnType<typeof publishProduct>>;

/** One published peptide with the given guide facts, written as the import writes them. */
async function withPeptide(
  request: APIRequestContext,
  scalars: Record<string, string>,
  use: (product: Peptide) => Promise<void>,
) {
  const product = await publishProduct(request, {
    // 005/AC-029.9: a scene fixture publishes its package; it never infers a vial.
    sealedShelfDays: null, reconstitutedShelfDays: null, vialSize: '10 mg per vial',
  });
  const guide = {
    scalars,
    texts: {},
    reconstitution: null,
    syringe: null,
    protocolTiers: null,
    blendComponents: null,
    gaps: [],
  };
  const client = await db();
  try {
    await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify(guide), product.slug]);
    await use(product);
  } finally {
    await client.end();
    await product.archive();
  }
}

const test = base.extend<{ short: Peptide; long: Peptide }>({
  short: ({ request }, use) => withPeptide(request, { aminoAcidSequence: 'Gly-His-Lys' }, use),
  long: ({ request }, use) => withPeptide(
    request,
    { aminoAcidSequence: 'WAGGDASGE', moleculeStructure: structure },
    use,
  ),
});

test.describe.configure({ timeout: 120_000 });

const stage = (page: Page) => page.locator('[data-stage]').first();

/** How many pixels of the page are outside the screen, to the side. */
const sideways = (page: Page) => page.evaluate(() => (
  document.documentElement.scrollWidth - window.innerWidth
));

/** Opens a page and waits until React answers on its stage; an earlier key press would be lost. */
async function open(page: Page, path: string) {
  await page.goto(ptSite(site, path));
  await expect.poll(() => stage(page).evaluate((node) => Object.keys(node)
    .some((key) => key.startsWith('__reactProps'))), { timeout: 60_000 }).toBe(true);
}

/** Focus belongs to the expected published record, not merely to any open scene (005/T-066). */
async function focusedOn(page: Page, slug: string): Promise<boolean> {
  return new URL(page.url()).searchParams.get('item') === slug
    && await page.getByTestId('peptide-board').getAttribute('data-focused') === 'true';
}

/** The atoms and bonds of a structure; the API drops the line that names the source program. */
const atoms = (text: string) => text.replace(/\r/gu, '').trim().split('\n').slice(2);

test('FR-009, AC-028.1 the hub opens every published domain and the peptide guide', async ({ page, short }) => {
  await open(page, '/guia');
  await expect(page.locator('footer').getByRole('link', { name: 'Guia', exact: true })).toBeVisible();
  await expect(page.getByTestId('domain-open')).toContainText('Peptídeos');
  // A cold compile of the peptide guide can reload the hub before the address changes.
  await expect(async () => {
    if (new URL(page.url()).pathname === new URL(ptSite(site, '/guia')).pathname) {
      await page.getByTestId('domain-open').click({ timeout: 2_000 });
    }
    await expect(page).toHaveURL(
      new RegExp(`${ptSite(site, '/guia/peptideos').replace(site, '')}$`, 'u'),
      { timeout: 8_000 },
    );
  }).toPass({ timeout: 90_000 });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gire. É um peptídeo.');
  const picker = page.getByRole('group', { name: 'Escolha um peptídeo' });
  await expect(picker.getByRole('button', { name: short.name })).toBeVisible();
  const xml = await (await page.request.get(`${site}/sitemap.xml`)).text();
  expect(xml).toContain(`${ptSite(site, '/guia').replace(site, '')}</loc>`);
  expect(xml).toContain(`${ptSite(site, '/guia/peptideos').replace(site, '')}</loc>`);
});

test('AC-028.1 the chain answers to the keyboard and to the buttons with the published residues', async ({ page, short }) => {
  await open(page, '/guia/peptideos');
  await page.getByRole('button', { name: short.name }).click();
  const residue = page.getByTestId('peptide-stage').getByTestId('residue');
  await expect(residue).toContainText('3 aminoácidos');
  await stage(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(residue).toContainText('Glicina');
  await expect(residue).toContainText('1 de 3');
  await page.keyboard.press('End');
  await expect(residue).toContainText('Lisina');
  await page.keyboard.press('Escape');
  await expect(residue).toContainText('3 aminoácidos');
  await page.getByRole('button', { name: 'Próximo aminoácido' }).first().click();
  await expect(residue).toContainText('Glicina');
});

test('AC-028.1 the size slider goes from the shortest to the longest published chain', async ({ page, short, long }) => {
  await open(page, '/guia/peptideos');
  const sizes = page.getByTestId('chain-sizes');
  const slider = sizes.getByRole('slider', { name: 'Tamanho do peptídeo' });
  await slider.focus();
  const seen: string[] = [];
  await page.keyboard.press('Home');
  const steps = Number(await slider.getAttribute('max'));
  for (let at = 0; at <= steps; at += 1) {
    // eslint-disable-next-line no-await-in-loop -- one keyboard, one step after another
    seen.push(await sizes.getByTestId('size-open').innerText());
    // eslint-disable-next-line no-await-in-loop
    await page.keyboard.press('ArrowRight');
  }
  const names = seen.map((name) => name.trim());
  expect(names.indexOf(short.name)).toBeGreaterThanOrEqual(0);
  expect(names.indexOf(long.name)).toBeGreaterThan(names.indexOf(short.name));
});

test('AC-029.1 the list hangs its own results, opens one with Enter, and keeps its search', async ({ page, short, long }) => {
  await open(page, `/peptideos?q=${encodeURIComponent(short.name)}`);
  const board = page.getByTestId('peptide-board');
  const row = page.getByRole('list', { name: 'Peptídeos', exact: true }).getByRole('button');
  await expect(row).toHaveCount(1);
  await expect(page.getByRole('link', { name: new RegExp(long.name, 'u') })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Modo de exibição' }).getByRole('link', { name: 'Grade' })).toHaveCount(0);
  await open(page, `/peptideos?q=${encodeURIComponent(short.name)}&vista=grade`);
  await expect(page.getByRole('list', { name: 'Peptídeos', exact: true }).getByRole('button')).toHaveCount(1);
  await expect(page.locator('[data-design="product-card"]')).toHaveCount(0);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(short.name);
  await expect(board.locator('[data-front]:visible')).toHaveAttribute('data-front', short.slug);
  // 005/T-066: a timed-out Enter can still commit focus; retry only while this item lacks it.
  await expect(async () => {
    if (!(await focusedOn(page, short.slug))) {
      await row.press('Enter', { timeout: 1_000 });
      await page.getByRole('button', { name: 'Abrir', exact: true }).press('Enter', { timeout: 1_000 });
    }
    expect(new URL(page.url()).searchParams.get('item')).toBe(short.slug);
    await expect(board).toHaveAttribute('data-focused', 'true', { timeout: 1_000 });
  }).toPass();
  await expect(page).toHaveURL(new RegExp(`${ptSite(site, '/peptideos').replace(site, '')}\\?q=.*item=${short.slug}$`, 'u'));
  // The keyboard goes on from the focus, and the sheet is one more step.
  await expect(page.getByRole('button', { name: 'Voltar à lista' })).toBeFocused();
  await page.getByRole('link', { name: 'Abrir ficha completa' }).press('Enter');
  // A cold compile of the sheet can outlast the default assertion wait.
  await expect(page).toHaveURL(
    new RegExp(`${ptSite(site, `/peptideos/${short.slug}`).replace(site, '')}$`, 'u'),
    { timeout: 90_000 },
  );
});

test('AC-029.2 a card draws the published structure, and the sequence when there is none', async ({ page, short, long }) => {
  const read = await page.request.get(`${site}/molecula/${long.slug}`);
  expect(read.status()).toBe(200);
  expect(atoms(await read.text())).toEqual(atoms(structure));
  expect((await page.request.get(`${site}/molecula/${short.slug}`)).status()).toBe(404);
  const openOne = async (item: Peptide) => {
    await open(page, `/peptideos?q=${encodeURIComponent(item.name)}`);
    const board = page.getByTestId('peptide-board');
    const row = page.getByRole('list', { name: 'Peptídeos', exact: true }).getByRole('button');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(item.name);
    await expect(board.locator('[data-front]:visible')).toHaveAttribute('data-front', item.slug);
    // 005/T-066: retry the outcome without clicking a control removed by successful focus.
    await expect(async () => {
      if (!(await focusedOn(page, item.slug))) {
        await page.getByRole('button', { name: 'Abrir', exact: true }).click({ timeout: 1_000 });
      }
      expect(new URL(page.url()).searchParams.get('item')).toBe(item.slug);
      await expect(board).toHaveAttribute('data-focused', 'true', { timeout: 1_000 });
    }).toPass();
  };
  await openOne(long);
  await expect(page.getByLabel(/com a corrente de 9 aminoácidos/u).first()).toBeVisible();
  await openOne(short);
  await expect(page.getByLabel(/com a corrente de 3 aminoácidos/u).first()).toBeVisible();
});

test('AC-030.1 the sheet opens with its sequence and the page starts at the top', async ({ page, long }) => {
  await page.goto(`${ptSite(site, '/peptideos')}/${long.slug}`);
  const opening = page.locator('[data-sheet-opening="peptide"]');
  await expect(opening.locator('[data-chain-viewer="9"]')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: long.name })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('AC-028.3 with reduced motion the drawing stays and every control works', async ({ page, short }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/guia/peptideos');
  await page.getByRole('button', { name: short.name }).click();
  await expect(stage(page)).toHaveAttribute('data-live', 'false');
  await expect(stage(page).locator('svg[data-chain="3"]')).toBeVisible();
  await stage(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('peptide-stage').getByTestId('residue')).toContainText('Glicina');
});

test('AC-028.1 the 3D scene takes a pointer, zooms, and steps back', async ({ page, short }) => {
  await open(page, `/peptideos?q=${encodeURIComponent(short.name)}`);
  await expect(stage(page)).toHaveAttribute('data-live', 'true', { timeout: 30_000 });
  const canvas = stage(page).locator('canvas');
  const frame = async () => (await canvas.screenshot()).length;
  const before = await frame();
  await page.getByRole('button', { name: 'Aproximar' }).click();
  await page.getByRole('button', { name: 'Aproximar' }).click();
  await expect.poll(frame).not.toBe(before);
  await page.getByRole('button', { name: 'Voltar a câmera' }).click();
  await expect(page.getByTestId('peptide-board')).toHaveAttribute('data-focused', 'false');
});

test('AC-028.4, AC-030.2 the pages show the notice and fit a narrow screen', async ({ page, long }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const paths = ['/guia', '/guia/peptideos', '/peptideos', `/peptideos/${long.slug}`];
  for (let at = 0; at < paths.length; at += 1) {
    // eslint-disable-next-line no-await-in-loop -- one page, one address after another
    await page.goto(ptSite(site, paths[at]!));
    // eslint-disable-next-line no-await-in-loop
    await expect(page.locator('footer')).toContainText('Nenhuma faixa de dose descrita no catálogo é uma dose para você.');
    // eslint-disable-next-line no-await-in-loop
    expect(await sideways(page), paths[at]).toBeLessThanOrEqual(0);
  }
});

test('AC-028.1 the wheel zooms the scene and gives the scroll back to the page', async ({ page, short }) => {
  await open(page, `/peptideos?q=${encodeURIComponent(short.name)}`);
  await expect(stage(page)).toHaveAttribute('data-live', 'true', { timeout: 30_000 });
  await stage(page).hover();
  const top = () => page.evaluate(() => window.scrollY);
  const start = await top();
  await page.mouse.wheel(0, -60);
  await page.mouse.wheel(0, -60);
  // The browser scrolls on its next frames, when it scrolls at all.
  await page.evaluate(() => new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(done));
  }));
  expect(await top()).toBe(start);
  // Out again to the opening view, and then the page moves.
  await expect.poll(async () => {
    await page.mouse.wheel(0, 60);
    return top();
  }).toBeGreaterThan(start);
});
