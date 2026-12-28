import { randomUUID } from 'node:crypto';
import {
  expect, test as base, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// XNU-179 (005/FR-028, FR-029, FR-030): steroids, SARMs, supplements, and supplies draw the
// published half-life, scores, class, and stacks. Real screens, real API, real Postgres.

const { site } = origins;

type Item = Awaited<ReturnType<typeof publishProduct>>;
type Facts = {
  type: 'steroid' | 'SARM' | 'supplement' | 'supply';
  halfLife?: string;
  productClass?: string;
  frequency?: string;
  strength?: number;
  muscle?: number;
};

/** One published item with the given facts, written as the import writes them. */
async function withItem(
  request: APIRequestContext,
  facts: Facts,
  use: (item: Item) => Promise<void>,
) {
  const item = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null, halfLife: facts.halfLife ?? null, primaryRoute: 'Oral',
  }, 'supplement');
  const client = await db();
  try {
    const { rows } = await client.query<{ id: string }>(
      'UPDATE products SET type = $1 WHERE slug = $2 RETURNING id',
      [facts.type, item.slug],
    );
    await client.query(
      `INSERT INTO product_import_profiles
         (product_id, product_class, dose_frequency, strength_score, muscle_growth_score)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (product_id) DO UPDATE SET product_class = $2, dose_frequency = $3,
         strength_score = $4, muscle_growth_score = $5`,
      [rows[0]!.id, facts.productClass ?? null, facts.frequency ?? null,
        facts.strength ?? null, facts.muscle ?? null],
    );
    await use(item);
  } finally {
    await client.end();
    await item.archive();
  }
}

const test = base.extend<{
  steroid: Item; slow: Item; sarm: Item; untimed: Item; strong: Item; weak: Item; supply: Item;
}>({
  steroid: ({ request }, use) => withItem(request, { type: 'steroid', halfLife: '9HR' }, use),
  slow: ({ request }, use) => withItem(request, { type: 'steroid', halfLife: '10D' }, use),
  sarm: ({ request }, use) => withItem(request, { type: 'SARM', halfLife: '23HR' }, use),
  untimed: ({ request }, use) => withItem(request, { type: 'SARM', halfLife: 'Unknown' }, use),
  strong: ({ request }, use) => withItem(request, {
    type: 'supplement', strength: 9, muscle: 1, productClass: 'Creatine', frequency: 'twice-daily',
  }, use),
  weak: ({ request }, use) => withItem(request, { type: 'supplement', strength: 1, muscle: 8 }, use),
  supply: ({ request }, use) => withItem(request, { type: 'supply', productClass: 'SERM' }, use),
});

test.describe.configure({ timeout: 120_000 });

const stage = (page: Page) => page.locator('[data-stage]').first();

/** How many pixels of the page are outside the screen, to the side. */
const sideways = (page: Page) => page.evaluate(() => (
  document.documentElement.scrollWidth - window.innerWidth
));

/** Opens a page and waits until React answers on its stage; an earlier key press would be lost. */
async function open(page: Page, path: string) {
  await page.goto(ptSite(site, path), { waitUntil: 'domcontentloaded' });
  await expect.poll(() => stage(page).evaluate((node) => Object.keys(node)
    .some((key) => key.startsWith('__reactProps'))), { timeout: 60_000 }).toBe(true);
}

/** Steps with the keyboard until the text names the item. */
async function reach(page: Page, text: ReturnType<Page['locator']>, name: string) {
  await stage(page).focus();
  await page.keyboard.press('Home');
  await expect(async () => {
    if ((await text.innerText()).includes(name)) return;
    await page.keyboard.press('ArrowRight');
    expect(await text.innerText()).toContain(name);
  }).toPass({ intervals: [100], timeout: 60_000 });
}

test('AC-028.1, AC-028.6 the steroid guide empties the vials by the published half-life', async ({ page, steroid, slow }) => {
  await open(page, '/guia/esteroides');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Arraste o tempo.');
  const left = page.getByTestId('time-left');
  const time = page.getByRole('slider', { name: 'Tempo' });
  await time.focus();
  await page.keyboard.press('Home');
  await expect(left).toContainText('100%');
  await page.keyboard.press('End');
  await expect(left).not.toContainText('100%');
  await expect(page.getByText('Calculado da meia-vida publicada na ficha.')).toBeVisible();
  // Every published half-life is on the ruler, and it leads to its sheet.
  await expect(page.getByRole('link', { name: new RegExp(`${slow.name}.*10 dias`, 'u') })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(`${steroid.name}.*9 h`, 'u') }).click();
  await expect(page).toHaveURL(new RegExp(`${ptSite(site, `/esteroides/${steroid.slug}`).replace(site, '')}$`, 'u'));
  await expect(page.locator('[data-sheet-opening="steroid"]')).toContainText('Meia-vida de 9 h');
});

test('AC-028.6, AC-030.1 the 24 hour ring shows half after one half-life, and no ring without one', async ({ page, sarm, untimed }) => {
  await open(page, `/sarms/${sarm.slug}`);
  const opening = page.locator('[data-sheet-opening="SARM"]');
  await opening.getByRole('slider', { name: 'Tempo' }).focus();
  await page.keyboard.press('End');
  await expect(opening.getByTestId('time-left')).toContainText('50% depois de 23 h');
  await page.goto(ptSite(site, `/sarms/${untimed.slug}`), { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1, name: untimed.name })).toBeVisible();
  await expect(page.locator('[data-sheet-opening]')).toHaveCount(0);
});

test('AC-029.1 the timed lists draw only the results that publish a half-life', async ({ page, sarm, untimed }) => {
  await open(page, `/sarms?q=${encodeURIComponent(sarm.name)}`);
  await expect(page.getByTestId('figure-list')).toHaveAttribute('data-figures', '1');
  await stage(page).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`${ptSite(site, `/sarms/${sarm.slug}`).replace(site, '')}$`, 'u'));
  await page.goto(`${ptSite(site, '/sarms')}?q=${encodeURIComponent(untimed.name)}`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: new RegExp(untimed.name, 'u') }).first()).toBeVisible();
  await expect(page.getByTestId('figure-list')).toHaveCount(0);
});

test('AC-028.1 the supplement jar holds what the published scores put in it', async ({ page, strong, weak }) => {
  await open(page, '/guia/suplementos');
  await page.getByRole('group', { name: 'Objetivo' }).getByRole('button', { name: 'Força' }).click();
  const jar = page.getByTestId('jar-stage');
  await expect(jar).toHaveAttribute('data-objective', 'forca');
  const item = page.getByTestId('jar-item');
  await reach(page, item, strong.name);
  await expect(item).toContainText('Força 9 de 10 na ficha');
  const names: string[] = [];
  const pills = Number(await jar.getAttribute('data-pills'));
  for (let at = 0; at < pills; at += 1) {
    // eslint-disable-next-line no-await-in-loop -- one keyboard, one step after another
    names.push(await item.innerText());
    // eslint-disable-next-line no-await-in-loop
    await page.keyboard.press('ArrowRight');
  }
  expect(names.join('\n')).not.toContain(weak.name);
});

test('AC-029.3 a jar of the shelf filters the list and keeps the search', async ({ page, strong, weak }) => {
  await open(page, '/suplementos?q=E2E');
  await page.getByRole('navigation', { name: 'Objetivo' }).getByRole('link', { name: /^Força/u }).click();
  await expect(page).toHaveURL(/q=E2E/u);
  await expect(page).toHaveURL(/objetivo=forca/u);
  const card = (item: Item) => page.locator('[data-design="product-card"]').filter({ hasText: item.name });
  await expect(card(strong)).toBeVisible();
  await expect(card(weak)).toHaveCount(0);
  await page.goto(`${ptSite(site, '/suplementos')}/${strong.slug}`, { waitUntil: 'domcontentloaded' });
  const opening = page.locator('[data-sheet-opening="supplement"]');
  await expect(opening).toContainText('Creatine');
  await expect(opening).toContainText('Duas vezes ao dia');
  await expect(opening.locator('dl[aria-label="Notas de 0 a 10"]')).toContainText('9');
});

test('AC-028.1, AC-030.1 a signal opens its items, and the sheet names the stacks of the supply', async ({ page, supply }) => {
  const client = await db();
  const [id, slug] = [randomUUID(), `e2e-stack-${randomUUID().slice(0, 8)}`];
  try {
    await client.query(
      'INSERT INTO stacks (id, slug, name, summary) VALUES ($1, $2, $3, $4)',
      [id, slug, `Stack ${slug}`, 'Resumo.'],
    );
    await client.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, span, dose_min, dose_max, unit)
       VALUES ($1, $2, 0, $3, $4, 'week', 1, 1, 'mg')`,
      [randomUUID(), id, supply.slug, supply.name],
    );
    // The body has a point only where a stored place has one, so the test brings its own.
    await client.query(
      'INSERT INTO body_places (slug, name) VALUES ($1, $2)',
      [slug, `Lugar ${slug}`],
    );
    await client.query(
      `INSERT INTO body_place_points (place_slug, sex, x, y, z, concepts)
       VALUES ($1, 'men', 0.052, 0.851, 0.248, '{FMA13884}'),
              ($1, 'women', 0.044, 0.649, 0.211, '{FMA13884}')`,
      [slug],
    );
    // Only a stored source ties the item to a collateral (023/FR-019).
    await client.query(
      `INSERT INTO collaterals (slug, name, label, summary, position, place)
       VALUES ($1, $2, $2, 'Colateral com fonte.', 97, $1)`,
      [slug, `Sinal ${slug}`],
    );
    await client.query(
      `INSERT INTO collateral_evidence
         (product_slug, collateral_slug, role, scope, kind, statement, source_title, source_url)
       VALUES ($1, $2, 'control', 'compound', 'label', 'Age no teste.', 'Bula do teste', $3)`,
      [supply.slug, slug, `https://example.test/${slug}`],
    );
    await open(page, '/guia/controle-de-danos');
    const names = page.getByRole('navigation', { name: 'Colateral', exact: true });
    await stage(page).focus();
    await page.keyboard.press('Home');
    await expect(page.getByTestId('signal-items')).toBeVisible();
    await page.getByRole('button', { name: 'Todos os colaterais' }).click();
    await names.getByRole('button', { name: new RegExp(`^Sinal ${slug}`, 'u') }).click();
    await page.getByTestId('signal-items').getByRole('link', { name: supply.name }).click();
    await expect(page).toHaveURL(new RegExp(`/pt/harm-control/${supply.slug}$`, 'u'));
    const opening = page.locator('[data-sheet-opening="supply"]');
    await expect(opening).toContainText('Entra em 1 stack');
    await opening.getByRole('link', { name: `Stack ${slug}` }).click();
    await expect(page).toHaveURL(new RegExp(`/stacks/${slug}$`, 'u'));
  } finally {
    await client.query('DELETE FROM stacks WHERE id = $1', [id]);
    await client.query('DELETE FROM collaterals WHERE slug = $1', [slug]);
    await client.query('DELETE FROM body_places WHERE slug = $1', [slug]);
    await client.end();
  }
});

test('AC-028.3 with reduced motion the drawings stay and the time still moves', async ({ page, sarm }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, `/sarms/${sarm.slug}`);
  await expect(stage(page)).toHaveAttribute('data-live', 'false');
  await expect(stage(page).locator('svg').first()).toBeVisible();
  await page.getByRole('slider', { name: 'Tempo' }).focus();
  await page.keyboard.press('Home');
  await expect(page.getByTestId('time-left')).toContainText('100%');
});

test('AC-028.4, AC-030.2 the four worlds show the notice and fit a narrow screen', async ({
  page, steroid, sarm, strong, supply,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const paths = [
    ['esteroides', steroid], ['sarms', sarm], ['suplementos', strong],
    ['controle-de-danos', supply],
  ].flatMap(([domain, item]) => [`/guia/${String(domain)}`, `/${String(domain)}`, `/${String(domain)}/${(item as Item).slug}`]);
  for (let at = 0; at < paths.length; at += 1) {
    // eslint-disable-next-line no-await-in-loop -- one page, one address after another
    await page.goto(ptSite(site, paths[at]!), { waitUntil: 'domcontentloaded' });
    // eslint-disable-next-line no-await-in-loop
    await expect(page.locator('footer')).toContainText('Nenhuma faixa de dose descrita no catálogo é uma dose para você.');
    // eslint-disable-next-line no-await-in-loop
    expect(await sideways(page), paths[at]).toBeLessThanOrEqual(0);
  }
});
