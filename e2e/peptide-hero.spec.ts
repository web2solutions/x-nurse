import AxeBuilder from '@axe-core/playwright';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { chooseFood } from './nutrition-support';
import { origins } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// XNU-448 (005/AC-029.7 to AC-029.11): the opening of the peptide list searches, narrows by
// purpose, route, and status, and focuses one peptide. Real screen, real API, real Postgres.

const { site } = origins;
test.describe.configure({ timeout: 180_000 });

const wide = { width: 1280, height: 800 };
const phone = { width: 390, height: 844 };
const root = (page: Page) => page.getByTestId('peptide-board');
const board = (page: Page, version: 'desktop' | 'phone' = 'desktop') => page.locator(`[data-board="${version}"]`);
const places = (page: Page, version?: 'desktop' | 'phone') => board(page, version).getByRole('list', { name: 'Peptídeos', exact: true });
const named = (page: Page, name: string) => places(page).getByRole('button', { name: new RegExp(name, 'u') });

type Peptide = Awaited<ReturnType<typeof publishProduct>>;

type Given = {
  facts?: Omit<Parameters<typeof publishProduct>[1], 'sealedShelfDays' | 'reconstitutedShelfDays'>;
  sequence?: string;
  mechanism?: string;
  benefits?: string;
  timeline?: string;
};

async function publish(request: APIRequestContext, given: Given): Promise<Peptide> {
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28, ...given.facts,
  });
  const client = await db();
  try {
    await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify({
      scalars: given.sequence ? { aminoAcidSequence: given.sequence } : {},
      texts: {
        ...(given.mechanism ? { mechanism: { pt: given.mechanism, en: given.mechanism } } : {}),
        ...(given.benefits ? { benefits: { pt: given.benefits, en: given.benefits } } : {}),
        ...(given.timeline ? {
          expectationTimeline: { pt: given.timeline, en: given.timeline },
        } : {}),
      },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    }), product.slug]);
  } finally {
    await client.end();
  }
  return product;
}

/** Peptides that live as long as the test. */
async function withPeptides(
  request: APIRequestContext,
  given: Given[],
  run: (products: Peptide[]) => Promise<void>,
) {
  const products = await given.reduce<Promise<Peptide[]>>(async (chain, one) => (
    [...await chain, await publish(request, one)]
  ), Promise.resolve([]));
  try {
    await run(products);
  } finally {
    await Promise.all(products.map((product) => product.archive()));
  }
}

/** One category, so a parallel E2E Vial cannot push these rows off the first page. */
async function together(products: Peptide[]): Promise<string> {
  const [first, ...rest] = products;
  const category = `cat-${first!.slug.replace(/^e2e-/u, '')}`;
  if (!rest.length) return category;
  const client = await db();
  try {
    await client.query(
      `UPDATE products SET category_id = (
         SELECT category_id FROM products WHERE slug = $1
       ) WHERE slug = ANY($2::text[])`,
      [first!.slug, rest.map((one) => one.slug)],
    );
  } finally {
    await client.end();
  }
  return category;
}

/** Puts a peptide of the opening in focus. A press made before React starts is lost. */
async function focusPeptide(page: Page, name: string, version: 'desktop' | 'phone' = 'desktop', locale: 'pt' | 'en' = 'pt') {
  await expect(async () => {
    if (await root(page).getAttribute('data-focused') === 'true') {
      await expect(board(page, version)).toContainText(name, { timeout: 1_000 });
      return;
    }
    const list = board(page, version).getByRole('list', {
      name: locale === 'en' ? 'Peptides' : 'Peptídeos', exact: true,
    });
    await list.getByRole('button', { name: new RegExp(name, 'u') }).click({ timeout: 1_000 });
    await board(page, version).getByRole('button', {
      name: locale === 'en' ? 'Open' : 'Abrir', exact: true,
    }).click({ timeout: 1_000 });
    await expect(root(page)).toHaveAttribute('data-focused', 'true', { timeout: 1_000 });
  }).toPass();
}

async function expectAccessible(page: Page) {
  await (['dark', 'light'] as const).reduce(async (chain, mode) => {
    await chain;
    await page.evaluate(async (value) => {
      document.documentElement.dataset.mode = value;
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(document.getAnimations()
        .filter((motion) => motion instanceof CSSTransition).map(({ finished }) => finished));
    }, mode);
    const { violations } = await new AxeBuilder({ page }).include('[data-list-opening]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map(({ id, nodes }) => ({
      mode, id, targets: nodes.map(({ target, failureSummary }) => [target, failureSummary]),
    }))).toEqual([]);
  }, Promise.resolve());
}

test('005/AC-029.7 the search suggests a peptide with its purpose, focuses it, and finds the typed text', async ({ page, request }) => {
  await withPeptides(request, [{}], async ([one]) => {
    await page.goto(`${site}/pt/peptides?via=Nasal`);
    const field = page.getByRole('search').getByRole('combobox', { name: 'Buscar peptídeo' });
    const prefix = one!.name.slice(0, -4);
    await expect(async () => {
      await field.fill('');
      await field.pressSequentially(prefix);
      await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1, { timeout: 1_000 });
    }).toPass();
    await expect(page.getByRole('option')).toContainText('Categoria');
    // 005/T-063: a suffix measured from trimmed text must never be appended to raw spaces.
    await [` ${prefix}`, `${prefix} `, ` ${prefix} `].reduce(async (chain, spaced) => {
      await chain;
      await field.fill(spaced);
      await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
      await expect(page.getByRole('search').locator('span[aria-hidden="true"]')).toHaveCount(0);
      await field.press('ArrowRight');
      await expect(field).toHaveValue(spaced);
    }, Promise.resolve());
    await field.fill(prefix);
    // 005/AC-029.7: the real field accepts the published completion with Right Arrow.
    await field.press('ArrowRight');
    await expect(field).toHaveValue(one!.name);
    await field.press('ArrowDown');
    await field.press('Enter');
    // The filters leave this item out of the list, and stay as they were.
    await expect(root(page)).toHaveAttribute('data-focused', 'true');
    await expect(board(page)).toContainText(one!.name);
    await expect(page).toHaveURL(new RegExp(`via=Nasal.*item=${one!.slug}`, 'u'));

    await page.goto(`${site}/pt/peptides`);
    await expect(async () => {
      await field.fill(one!.name);
      await field.press('Enter');
      await expect(page).toHaveURL(/q=E2E/u, { timeout: 3_000 });
    }).toPass();
    await expect(places(page).getByRole('listitem')).toHaveCount(1);
    await expect(named(page, one!.name)).toBeVisible();
    await expect(page.locator('[data-design="product-card"]')).toHaveCount(0);
  });
});

test('005/AC-029.8 each option says how many peptides its click lists, and a filter with no choice is shown', async ({ page, request, browser }) => {
  await withPeptides(request, [
    { facts: { primaryRoute: 'oral', evidenceGrade: 'A' } },
    { facts: { primaryRoute: 'nasal', evidenceGrade: 'B' } },
  ], async ([oral, nasal]) => {
    await page.goto(`${site}/pt/peptides?categoria=cat-${oral!.slug.replace('e2e-', '')}`);
    await expect(places(page).getByRole('listitem')).toHaveCount(1);
    await expect(page.locator('[data-design="product-card"]')).toHaveCount(0);
    await expect(page.locator('[data-controls="desktop"] nav[aria-label="Objetivo"] a[aria-current="page"]'))
      .toContainText('1');
    await expect(named(page, oral!.name)).toBeVisible();
    const category = await together([oral!, nasal!]);

    await page.goto(`${site}/pt/peptides`);
    const route = page.getByRole('combobox', { name: /^Via/u });
    await expect(async () => {
      if (await route.getAttribute('aria-expanded') !== 'true') await route.click({ timeout: 1_000 });
      await expect(page.getByRole('option', { name: /^Oral/u })).toBeVisible({ timeout: 1_000 });
    }).toPass();
    const said = Number(/(\d+)$/u.exec(await page.getByRole('option', { name: /^Oral/u }).innerText())?.[1]);
    await page.keyboard.press('Escape');
    await chooseFood(page, 'Via', /^Oral/u, /via=Oral/u);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(String(said));
    await expect(page.getByRole('region', { name: 'Resultados' })).toContainText(`${said} `);

    await page.goto(`${site}/pt/peptides?categoria=${category}&evidencia=B`);
    await expect(named(page, nasal!.name)).toBeVisible();
    await expect(named(page, oral!.name)).toHaveCount(0);
    await page.getByRole('link', { name: 'Remover filtro: Evidência B' }).click();
    await expect(page).not.toHaveURL(/evidencia/u);
    await expect(named(page, oral!.name)).toBeVisible();

    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const plain = await context.newPage();
      await plain.goto(`${site}/pt/peptides?categoria=${category}`);
      const filters = plain.locator('[data-controls="desktop"]').getByRole('form', { name: 'Via e situação' });
      await filters.locator('select[name="via"]').selectOption('Nasal');
      const [response] = await Promise.all([
        plain.waitForNavigation(),
        filters.getByRole('button', { name: 'Aplicar' }).click(),
      ]);
      expect(response?.headers()['cache-control']).toContain('no-store');
      await expect(plain).toHaveURL(new RegExp(`categoria=${category}`, 'u'));
      await expect(named(plain, nasal!.name)).toBeVisible();
      await expect(named(plain, oral!.name)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});

test('005/AC-029.9, AC-029.10 a peptide goes in focus with its facts, changes, and gives the list back', async ({ page, request }) => {
  await withPeptides(request, [
    {
      facts: { halfLife: '2-3 hours', vialSize: '10 mg per vial', primaryRoute: 'subcutaneous' },
      sequence: 'Gly-His-Lys',
      mechanism: 'Liga ao receptor de teste.',
    },
    { facts: { halfLife: '15.2 minutes (rats, IV)' } },
  ], async ([drawn, silent]) => {
    await page.setViewportSize(wide);
    const asked: string[] = [];
    page.on('request', (sent) => {
      const slug = /\/(?:peptides|peptideos)\/texto\/([\w-]+)\.json$/u.exec(sent.url())?.[1];
      if (slug && sent.resourceType() === 'fetch') asked.push(slug);
    });
    const category = await together([drawn!, silent!]);
    await page.goto(`${site}/pt/peptides?categoria=${category}`);
    const row = (one: Peptide) => places(page).getByRole('listitem').filter({ hasText: one.name });
    await expect(row(drawn!)).toContainText('2–3 h');
    await expect(row(drawn!).locator('[style*="width"]')).toHaveCount(1);
    await expect(row(silent!)).toContainText('15,2 min (em ratos, intravenosa)');
    await expect(row(silent!).locator('[style*="width"]')).toHaveCount(0);
    // The opening shows the published reading of the peptide in front, and asks for that text only.
    const front = await board(page).locator('[data-front]').getAttribute('data-front');
    expect(front).toBeTruthy();
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked.every((slug) => slug === front)).toBe(true);

    await focusPeptide(page, drawn!.name);
    await expect(page).toHaveURL(new RegExp(`/pt/peptides\\?.*item=${drawn!.slug}$`, 'u'));
    await expect(places(page)).toHaveCount(0);
    const panel = board(page).getByTestId('item-panel');
    await expect(panel).toContainText('10 mg');
    await expect(panel).toContainText('Dura 28 dias');
    await expect(panel).toContainText('3 aminoácidos');
    await expect(panel).toContainText('Liga ao receptor de teste.', { timeout: 45_000 });
    await expect(board(page).getByLabel(/com a corrente de 3 aminoácidos/u).first()).toBeVisible();

    await board(page).getByRole('group', { name: 'Peptídeos da lista' }).getByRole('button', { name: silent!.name }).click();
    await expect(panel).toContainText('15,2 min (em ratos, intravenosa)');
    await expect(panel).not.toContainText('aminoácidos');
    // The address holds each step, and a text seen before is not asked for again.
    await page.goBack();
    await expect(panel).toContainText('Liga ao receptor de teste.');
    await board(page).getByRole('button', { name: 'Voltar à lista' }).click();
    await expect(places(page).locator('[aria-current="true"]')).toContainText(drawn!.name);
    await expect(page).not.toHaveURL(/item=/u);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`item=${drawn!.slug}`, 'u'));
    await expect(board(page).getByRole('link', { name: 'Abrir ficha completa' })).toBeVisible();
    // A compile of the sheet can reload the list before the address changes.
    await expect(async () => {
      const sheet = board(page).getByRole('link', { name: 'Abrir ficha completa' });
      if (await sheet.isVisible().catch(() => false)) await sheet.click({ timeout: 2_000 });
      await expect(page).toHaveURL(`${site}/pt/peptides/${drawn!.slug}`, { timeout: 8_000 });
    }).toPass({ timeout: 90_000 });
  });
});

test('005/AC-029.9 a failed read of the text says so and can be tried again', async ({ page, request }) => {
  await withPeptides(request, [{ mechanism: 'Texto que chega depois.' }], async ([one]) => {
    let down = true;
    await page.route(/\/(?:peptides|peptideos)\/texto\/[\w-]+\.json$/u, (route) => (down ? route.abort() : route.continue()));
    await page.goto(`${site}/pt/peptides?q=${encodeURIComponent(one!.name)}`);
    await focusPeptide(page, one!.name);
    await expect(board(page).getByRole('alert')).toContainText('Não foi possível carregar');
    down = false;
    await board(page).getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(board(page)).toContainText('Texto que chega depois.');
  });
});

test('005/AC-029.11, FR-032 the opening fits a laptop and a phone, and passes axe in both themes', async ({ page, request }) => {
  await withPeptides(request, [{
    facts: { halfLife: '2-3 hours', vialSize: '10 mg' },
    sequence: 'Gly-His-Lys',
    benefits: 'A pele do rosto fica mais firme.',
  }, ...Array.from({ length: 9 }, () => ({}))], async ([one]) => {
    await page.setViewportSize(wide);
    await page.goto(`${site}/pt/peptides?q=${encodeURIComponent(one!.name)}`);
    await expect(board(page).getByTestId('peptide-front')).toBeVisible();
    await expect(board(page).getByText('A pele do rosto fica mais firme.')).toBeVisible();
    const bottom = () => page.locator('[data-list-opening]').evaluate((node) => node.getBoundingClientRect().bottom);
    const measured = await bottom();
    expect(measured, `opening bottom ${measured}`).toBeLessThanOrEqual(wide.height);
    await page.goto(`${site}/pt/peptides`);
    await expect(board(page).getByTestId('peptide-front')).toBeVisible();
    const listed = await bottom();
    expect(listed, `opening bottom ${listed}`).toBeLessThanOrEqual(wide.height);
    const rows = board(page).getByRole('list', { name: 'Peptídeos', exact: true }).getByRole('listitem');
    await expect(rows).toHaveCount(10);
    const rowBottoms = await rows.evaluateAll((items) => (
      items.map((item) => item.getBoundingClientRect().bottom)
    ));
    const lowest = Math.max(...rowBottoms);
    expect(lowest, `row bottom ${lowest}`).toBeLessThanOrEqual(wide.height);
    await page.goto(`${site}/pt/peptides?q=${encodeURIComponent(one!.name)}`);
    await expect(board(page).getByText('A pele do rosto fica mais firme.')).toBeVisible();
    await expectAccessible(page);

    await page.setViewportSize(phone);
    await page.goto(`${site}/pt/peptides?q=${encodeURIComponent(one!.name)}`);
    const sideways = () => page.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ));
    await expect(board(page)).toBeHidden();
    expect(await sideways()).toBeLessThanOrEqual(0);
    await focusPeptide(page, one!.name, 'phone');
    await expect(board(page, 'phone').getByTestId('item-panel')).toContainText('2–3 h');
    expect(await sideways()).toBeLessThanOrEqual(0);
    await expectAccessible(page);
  });
});

test('032/FR-004, 005/FR-029 the English opening and guide keep their language', async ({ page, request }) => {
  await withPeptides(request, [{
    facts: {
      halfLife: '2.5 hours (adults); 9 hours (rats, IV)',
      primaryRoute: 'subcutaneous',
      storageTemperature: '2.5–8.5 °C; protect from light',
    },
  }], async ([one]) => {
    await page.goto(`${site}/en/peptides?q=${encodeURIComponent(one!.name)}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('peptide');
    await expect(page.locator('[data-list-opening]')).toContainText('Choose a goal');
    await expect(page.locator('[data-list-opening]').getByRole('link', { name: 'Open the guide' }))
      .toHaveAttribute('href', '/en/guide/peptides');
    await expect(page.getByRole('search').getByRole('combobox', { name: 'Search peptide' })).toBeVisible();
    await expect(page.locator('[data-controls="desktop"]').getByRole('navigation', { name: 'Goal' })).toBeVisible();
    await focusPeptide(page, one!.name, 'desktop', 'en');
    const panel = board(page).getByTestId('item-panel');
    await expect(panel).toContainText('2.5–8.5 °C; protect from light');
    await page.goto(`${site}/en/peptides?q=${encodeURIComponent(one!.name)}&vista=tabela`);
    const row = page.getByRole('row').filter({ hasText: one!.name });
    await expect(row).toContainText('2.5 hours (adults); 9 hours (rats, IV)');
    await expect(row).toContainText('subcutaneous');
  });
});

test('005/AC-029.8, 032/FR-003 English ordering and opening chrome retain published qualifiers', async ({ page, request }) => {
  await withPeptides(request, [
    {
      facts: { regulatoryStatus: 'cosmetic ingredient, not a drug', evidenceGrade: 'D', vialSize: '10 mg per vial' },
      benefits: JSON.stringify(['Skin texture improves.', 'Hair thickens.']),
      timeline: '2-4 weeks: Skin texture improves.\nFirst week: The published observation has no numeric time.',
    },
    { facts: { regulatoryStatus: 'Not an FDA-approved drug', evidenceGrade: 'A' } },
  ], async ([cosmetic, research]) => {
    const category = await together([cosmetic!, research!]);
    await page.goto(`${site}/en/peptides?categoria=${category}`);
    const rows = board(page).getByRole('list', { name: 'Peptides', exact: true });
    await expect(rows.getByRole('listitem').first()).toContainText(cosmetic!.name);
    await expect(board(page)).toContainText('1–2 of 2');
    await expect(board(page)).toContainText('cosmetic ingredient, not a drug');
    const order = page.getByRole('navigation', { name: 'Sort by', exact: true });
    await expect(order.getByRole('link', { name: 'A–Z', exact: true })).toBeVisible();
    await expect(order.getByRole('link', { name: 'Evidence', exact: true })).toBeVisible();
    await expect(order.getByRole('link', { name: 'Half-life', exact: true })).toBeVisible();
    const front = board(page).getByTestId('peptide-front');
    await expect(front.getByRole('tab', { name: 'Expected effects' })).toBeVisible();
    await expect(front.getByRole('application', {
      name: 'Expected effects. Arrow keys select and zoom, Esc returns.', exact: true,
    })).toBeVisible();
    await expect(front.getByRole('button', { name: 'Effect 1 of 2', exact: true })).toBeVisible();
    await front.getByRole('tab', { name: 'Timeline', exact: true }).click();
    await expect(front.getByRole('button', { name: 'Text for 2-4 weeks', exact: true })).toBeVisible();
    const untimed = front.locator('[data-timeline-timing="untimed"]');
    await expect(untimed).toContainText('First week');
    await expect(untimed.locator('[data-timeline-axis]')).toHaveCount(0);
    await untimed.locator('[data-timeline-label]').getByRole('button', { name: 'First week', exact: true }).click();
    await expect(untimed.getByRole('tooltip')).toContainText('The published observation has no numeric time.');
    const search = page.getByRole('search').getByRole('combobox', { name: 'Search peptide' });
    await search.fill(cosmetic!.name);
    await expect(page.getByRole('listbox', { name: 'Suggested peptides' })).toBeVisible();
    await search.fill('NoSuchPublishedPeptide');
    await expect(page.getByRole('option', { name: 'No peptide with this name.', exact: true })).toBeVisible();
    await page.goto(`${site}/en/peptides?categoria=${category}&evidencia=A`);
    await expect(page.getByRole('list', { name: 'Active filters' })
      .getByRole('link', { name: 'Remove filter: Evidence A', exact: true })).toBeVisible();
    await page.goto(`${site}/en/peptides?categoria=${category}&ordem=evidencia`);
    await expect(rows.getByRole('listitem').first()).toContainText(research!.name);
    const purpose = order.getByRole('link', { name: 'Goal', exact: true });
    await expect(purpose).not.toHaveAttribute('href', /ordem=/u);
    await purpose.click();
    await expect(purpose).toHaveAttribute('aria-current', 'true');
    await expect(rows.getByRole('listitem').first()).toContainText(cosmetic!.name);
    await page.goto(`${site}/en/peptides?categoria=${category}&ordem=unknown`);
    await expect(purpose).toHaveAttribute('aria-current', 'true');
    await expect(rows.getByRole('listitem').first()).toContainText(cosmetic!.name);
    const status = encodeURIComponent('Ingrediente cosmético, não é medicamento');
    await page.goto(`${site}/en/peptides?categoria=${category}&status=${status}`);
    await expect(rows.getByRole('listitem')).toHaveCount(1);
    const statusChip = page.getByRole('link', {
      name: 'Remove filter: cosmetic ingredient, not a drug', exact: true,
    });
    await statusChip.click();
    await expect(page).not.toHaveURL(/status=/u);
    await expect(rows.getByRole('listitem')).toHaveCount(2);
  });
});

test('039/AC-005.2, 005/AC-029.9 native peptide state reaches the opening and its controls', async ({ browser, request }) => {
  await withPeptides(request, Array.from({ length: 12 }, () => ({})), async (items) => {
    const category = await together(items);
    const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      const base = `${site}/pt/peptides?sem_scripts=1&categoria=${category}&ordem=nome`;
      await page.goto(`${base}&inicio=11&frente=${sorted[10]!.slug}&palco=evidencia`);
      await expect(places(page).getByRole('listitem')).toHaveCount(2);
      await expect(board(page).locator(`[data-front="${sorted[10]!.slug}"]`)).toContainText(sorted[10]!.name);
      await expect(page.locator('[data-controls="desktop"]').getByRole('navigation', {
        name: 'Objetivo', exact: true,
      }).getByRole('link').first()).toHaveAttribute('href', /palco=evidencia/u);
      await page.goto(`${base}&item=${sorted[5]!.slug}&palco=evidencia`);
      await expect(root(page)).toHaveAttribute('data-focused', 'true');
      await expect(board(page).locator('[data-name-strip] [aria-current="true"]'))
        .toHaveText(sorted[5]!.name);
    } finally {
      await context.close();
    }
  });
});

test('005/AC-029.9 long focus names remain complete before an empty peptide result', async ({ page, request }) => {
  await withPeptides(request, [{}], async ([one]) => {
    const name = `Peptídeo com o nome publicado completo e qualificador que distingue a apresentação e a finalidade documentadas ${one!.slug}`;
    const client = await db();
    try {
      await client.query('UPDATE products SET name = $2 WHERE slug = $1', [one!.slug, name]);
    } finally {
      await client.end();
    }
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize(wide);
    await page.goto(`${site}/pt/peptides?q=${encodeURIComponent(name)}`);
    await focusPeptide(page, name);
    await ([['desktop', wide], ['phone', phone]] as const).reduce(async (chain, [version, viewport]) => {
      await chain;
      await page.setViewportSize(viewport);
      const selected = board(page, version).locator('[data-name-strip] [aria-current="true"]');
      await expect(selected).toHaveText(name);
      expect(await selected.evaluate((node) => (
        getComputedStyle(node).textOverflow !== 'ellipsis'
        && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1
      ))).toBe(true);
      expect(await page.evaluate(() => (
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ))).toBeLessThanOrEqual(1);
    }, Promise.resolve());
    const search = page.getByRole('search').getByRole('combobox', { name: 'Buscar peptídeo' });
    await search.fill(`missing-${one!.slug}`);
    await search.press('Enter');
    await expect(root(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

// 005/T-063: page/address identity owns the published reading, including repeated sentences.
test('005/T-063 the active peptide page owns its reading through paging, resize and history', async ({ page, request, browser }) => {
  const inputs = Array.from({ length: 12 }, (_, index) => ({
    benefits: `Sinal publicado ${index}.\nSinal publicado ${index}.\nOutro sinal ${index}.`,
  }));
  await withPeptides(request, inputs, async (products) => {
    const sorted = [...products].sort((left, right) => left.name.localeCompare(right.name, 'pt'));
    const category = await together(products);
    const nativeContext = await browser.newContext({ javaScriptEnabled: false, viewport: wide });
    try {
      const native = await nativeContext.newPage();
      const nativeReads: string[] = [];
      native.on('request', (sent) => {
        if (sent.resourceType() === 'fetch' && sent.url().includes('/texto/')) nativeReads.push(sent.url());
      });
      const openedNative = await native.goto(`${site}/pt/peptides?sem_scripts=1&categoria=${category}&inicio=1&frente=${sorted[6]!.slug}`);
      expect(openedNative?.status()).toBe(200);
      await expect(board(native).locator('[data-front]')).toHaveAttribute('data-front', sorted[6]!.slug);
      await native.setViewportSize(phone);
      await expect(board(native, 'phone').locator('[data-front]')).toHaveAttribute('data-front', sorted[0]!.slug);
      expect(nativeReads).toEqual([]);
    } finally {
      await nativeContext.close();
    }
    const effect = (one: Peptide) => `Sinal publicado ${products.indexOf(one)}.`;
    const reading = (version: 'desktop' | 'phone') => board(page, version).getByTestId('peptide-front');
    const expectFront = async (one: Peptide, version: 'desktop' | 'phone') => {
      await expect(board(page, version).locator('[data-front]')).toHaveAttribute('data-front', one.slug);
      await expect(reading(version).locator('[data-view="efeitos"] p[aria-live="polite"]')).toHaveText(effect(one));
    };
    const client = await db();
    try {
      const stored = await client.query<{ slug: string; benefits: string }>(
        "SELECT slug, guide #>> '{texts,benefits,pt}' AS benefits FROM products WHERE slug = ANY($1)",
        [products.map((one) => one.slug)],
      );
      expect(stored.rows).toHaveLength(12);
      products.forEach((one) => {
        expect(stored.rows.find(({ slug }) => slug === one.slug)?.benefits)
          .toBe(inputs[products.indexOf(one)]!.benefits);
      });
    } finally {
      await client.end();
    }
    await page.setViewportSize(wide);
    const opened = await page.goto(`${site}/pt/peptides?categoria=${category}`);
    expect(opened?.status()).toBe(200);
    await expectFront(sorted[0]!, 'desktop');
    const pager = reading('desktop').getByRole('group', { name: 'Efeitos publicados' });
    await expect(pager.getByRole('button', { name: /^Efeito \d de 3$/u })).toHaveCount(3);
    await pager.getByRole('button', { name: 'Efeito 2 de 3', exact: true }).click();
    await expect(pager.getByRole('button', { name: 'Efeito 2 de 3', exact: true })).toHaveAttribute('aria-current', 'true');
    await expect(reading('desktop').locator('p[aria-live="polite"]')).toHaveText(effect(sorted[0]!));
    await places(page).getByRole('button', { name: new RegExp(sorted[1]!.name, 'u') }).click();
    await expectFront(sorted[1]!, 'desktop');
    await expect(pager.getByRole('button', { name: /^Efeito \d de 3$/u })).toHaveCount(3);
    await expect(pager.getByRole('button', { name: 'Efeito 1 de 3', exact: true })).toHaveAttribute('aria-current', 'true');
    await board(page).getByRole('button', { name: 'Próximos peptídeos', exact: true }).click();
    await expectFront(sorted[10]!, 'desktop');
    await page.goBack();
    await expectFront(sorted[1]!, 'desktop');
    await page.goForward();
    await expectFront(sorted[10]!, 'desktop');

    const requested: string[] = [];
    page.on('request', (sent) => {
      const slug = /\/(?:peptides|peptideos)\/texto\/([\w-]+)\.json$/u.exec(sent.url())?.[1];
      if (slug && sent.resourceType() === 'fetch') requested.push(slug);
    });
    await page.setViewportSize(phone);
    await page.goto(`${site}/pt/peptides?categoria=${category}&inicio=1&frente=${sorted[6]!.slug}`);
    await expectFront(sorted[0]!, 'phone');
    expect(requested.length).toBeGreaterThan(0);
    expect(requested.every((slug) => slug === sorted[0]!.slug)).toBe(true);
    await page.setViewportSize(wide);
    await expectFront(sorted[6]!, 'desktop');
    await expect.poll(() => requested.includes(sorted[6]!.slug)).toBe(true);
    expect(requested.every((slug) => [sorted[0]!.slug, sorted[6]!.slug].includes(slug))).toBe(true);
    const field = page.getByRole('search').getByRole('combobox', { name: 'Buscar peptídeo' });
    await field.fill(sorted[11]!.name);
    await field.press('Enter');
    await expect(places(page).getByRole('listitem')).toHaveCount(1);
    await expectFront(sorted[11]!, 'desktop');
    await page.goBack();
    await expectFront(sorted[6]!, 'desktop');
  });
});

test('005/T-067 native filtering resets a previous valid peptide front', async ({ request, browser }) => {
  await withPeptides(request, Array.from({ length: 8 }, () => ({})), async (products) => {
    const sorted = [...products].sort((left, right) => left.name.localeCompare(right.name, 'pt'));
    const category = await together(products);
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: wide });
    try {
      const native = await context.newPage();
      const opened = await native.goto(`${site}/pt/peptides?sem_scripts=1&categoria=${category}&inicio=1&frente=${sorted[6]!.slug}&palco=efeitos`);
      expect(opened?.status()).toBe(200);
      await expect(board(native).locator('[data-front]')).toHaveAttribute('data-front', sorted[6]!.slug);
      const field = native.getByRole('combobox', { name: 'Buscar peptídeo', exact: true });
      await field.fill('');
      const [response] = await Promise.all([
        native.waitForNavigation(), field.press('Enter'),
      ]);
      expect(response?.status()).toBe(200);
      expect(response?.headers()['cache-control']).toContain('no-store');
      const selected = new URL(native.url()).searchParams;
      expect(selected.get('categoria')).toBe(category);
      expect(selected.get('sem_scripts')).toBe('1');
      expect(selected.get('frente')).toBeNull();
      expect(selected.get('inicio')).toBeNull();
      expect(selected.get('item')).toBeNull();
      await expect(board(native).locator('[data-front]')).toHaveAttribute('data-front', sorted[0]!.slug);
    } finally {
      await context.close();
    }
  });
});

test('005/T-068 repeated timeline stations retain occurrence identity across readings', async ({ page, request }) => {
  const duplicateKeys: string[] = [];
  page.on('console', (event) => {
    if (event.type() === 'error' && /same key|unique.*key/iu.test(event.text())) duplicateKeys.push('duplicate-key');
  });
  const timelines = [
    '2-4 semanas: Resposta publicada.\n2-4 semanas: Resposta publicada.\n6-8 semanas: Outra resposta.',
    '1-2 semanas: Segundo texto.\n1-2 semanas: Segundo texto.',
  ];
  await withPeptides(request, timelines.map((timeline) => ({ timeline })), async (products) => {
    const category = await together(products);
    await page.goto(`${site}/pt/peptides?categoria=${category}&frente=${products[0]!.slug}`);
    const front = board(page).getByTestId('peptide-front');
    await front.getByRole('tab', { name: 'Linha do tempo', exact: true }).click();
    const rows = front.getByRole('list', { name: 'Prazos publicados', exact: true }).getByRole('listitem');
    await expect(rows).toHaveCount(3);
    await expect(rows.locator('[data-timeline-label]')).toHaveText(['2-4 semanas', '2-4 semanas', '6-8 semanas']);
    expect(duplicateKeys).toEqual([]);
    await rows.nth(1).getByRole('button', { name: '2-4 semanas', exact: true }).click();
    await expect(rows.nth(1).getByRole('button', { name: '2-4 semanas', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await named(page, products[1]!.name).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.locator('[data-timeline-label]')).toHaveText(['1-2 semanas', '1-2 semanas']);
    await expect(rows.getByRole('button', { pressed: true })).toHaveCount(0);
    await named(page, products[0]!.name).click();
    await expect(rows).toHaveCount(3);
    await expect(rows.locator('[data-timeline-label]')).toHaveText(['2-4 semanas', '2-4 semanas', '6-8 semanas']);
    expect(duplicateKeys).toEqual([]);
    const client = await db();
    try {
      const stored = await client.query<{ slug: string; timeline: string }>(
        "SELECT slug, guide #>> '{texts,expectationTimeline,pt}' AS timeline FROM products WHERE slug=ANY($1)",
        [products.map((product) => product.slug)],
      );
      products.forEach((product, index) => {
        const row = stored.rows.find((one) => one.slug === product.slug);
        expect(row?.timeline).toBe(timelines[index]!);
      });
    } finally { await client.end(); }
  });
});

test('005/T-070 repeated address values keep the first collection and its published reading', async ({ page, request }) => {
  await withPeptides(request, [{ benefits: 'Leitura própria da primeira seleção.' }], async ([one]) => {
    const category = await together([one!]);
    const reads: string[] = [];
    page.on('request', (sent) => {
      const slug = /\/(?:peptides|peptideos)\/texto\/([\w-]+)\.json$/u.exec(sent.url())?.[1];
      if (slug && sent.resourceType() === 'fetch') reads.push(slug);
    });
    await page.setViewportSize(wide);
    const opened = await page.goto(`${site}/pt/peptides?categoria=${category}&categoria=missing&q=&q=missing&ordem=nome`);
    expect(opened?.status()).toBe(200);
    await expect(places(page).getByRole('listitem')).toHaveCount(1);
    await expect(board(page).locator('[data-front]')).toHaveAttribute('data-front', one!.slug);
    await expect(board(page).locator('[data-view="efeitos"] p[aria-live="polite"]'))
      .toHaveText('Leitura própria da primeira seleção.');
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((slug) => slug === one!.slug)).toBe(true);
    const repeated = `${site}/pt/peptides?categoria=${category}&frente=${one!.slug}&frente=missing&inicio=1&inicio=11`;
    await page.goto(repeated);
    await expect(board(page).locator('[data-front]')).toHaveAttribute('data-front', one!.slug);
    await expect(places(page).getByRole('listitem')).toHaveCount(1);
    await board(page).getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(root(page)).toHaveAttribute('data-focused', 'true');
    await page.goBack();
    await expect(root(page)).toHaveAttribute('data-focused', 'false');
    await expect(board(page).locator('[data-front]')).toHaveAttribute('data-front', one!.slug);
    await page.goForward();
    await expect(root(page)).toHaveAttribute('data-focused', 'true');
    await page.goto(`${repeated}&item=${one!.slug}&item=missing`);
    await expect(root(page)).toHaveAttribute('data-focused', 'true');
    await expect(board(page).getByTestId('item-panel')).toBeVisible();
    expect(reads.every((slug) => slug === one!.slug)).toBe(true);
    const client = await db();
    try {
      const stored = await client.query<{ benefits: string }>("SELECT guide #>> '{texts,benefits,pt}' AS benefits FROM products WHERE slug=$1", [one!.slug]);
      expect(stored.rows[0]?.benefits).toBe('Leitura própria da primeira seleção.');
    } finally { await client.end(); }
  });
});

test('005/T-070 an explicit name order reads the published front rather than the initial purpose front', async ({ page, request }) => {
  await withPeptides(request, [{ benefits: 'Leitura própria ordenada por nome.' }], async ([one]) => {
    const client = await db();
    // The sign comes before every digit: other files leave published names such as `0 Nome B`.
    const name = `_ 000000 ${one!.slug}`;
    try { await client.query('UPDATE products SET name=$2 WHERE slug=$1', [one!.slug, name]); } finally { await client.end(); }
    const reads: string[] = [];
    page.on('request', (sent) => {
      const slug = /\/(?:peptides|peptideos)\/texto\/([\w-]+)\.json$/u.exec(sent.url())?.[1];
      if (slug && sent.resourceType() === 'fetch') reads.push(slug);
    });
    await page.setViewportSize(wide);
    const opened = await page.goto(`${site}/pt/peptides?ordem=nome`);
    expect(opened?.status()).toBe(200);
    await expect(places(page).getByRole('listitem').first()).toContainText(name);
    await expect(board(page).locator('[data-front]')).toHaveAttribute('data-front', one!.slug);
    await expect(board(page).locator('[data-view="efeitos"] p[aria-live="polite"]'))
      .toHaveText('Leitura própria ordenada por nome.');
    expect(reads.length).toBeGreaterThan(0);
    expect(reads.every((slug) => slug === one!.slug)).toBe(true);
  });
});

test('005/T-070 collection readiness waits for order, explicit order, objective and band address updates', async ({ browser, request }) => {
  await withPeptides(request, [{
    facts: { regulatoryStatus: 'research only', halfLife: '1 hour' },
    sequence: Array.from({ length: 31 }, () => 'Gly').join('-'),
    benefits: 'Leitura da seleção atualizada.',
  }, {
    facts: { regulatoryStatus: 'FDA-approved', halfLife: '24 hours' },
    sequence: 'Gly-His-Lys',
    benefits: 'Leitura da seleção anterior.',
  }], async (products) => {
    const category = await together(products);
    const client = await db();
    try {
      await client.query('UPDATE products SET name=$2 WHERE slug=$1', [products[0]!.slug, `A ${products[0]!.slug}`]);
      await client.query('UPDATE products SET name=$2 WHERE slug=$1', [products[1]!.slug, `Z ${products[1]!.slug}`]);
      await client.query(`INSERT INTO product_import_profiles (product_id, strength_score)
        SELECT id, 9 FROM products WHERE slug=$1
        ON CONFLICT (product_id) DO UPDATE SET strength_score=9`, [products[0]!.slug]);
    } finally { await client.end(); }
    await ['ordem=nome', 'ordem=meia-vida', 'objetivo=forca', 'faixa=longos'].reduce(async (chain, change) => {
      await chain;
      const context = await browser.newContext({ viewport: wide });
      try {
        // Exercise an address-notification gap after real hydration. A viewport update
        // renders the board before popstate delivers the new collection to its parent.
        const page = await context.newPage();
        const reads: string[] = [];
        page.on('request', (sent) => {
          const slug = /\/(?:peptides|peptideos)\/texto\/([\w-]+)\.json$/u.exec(sent.url())?.[1];
          if (slug && sent.resourceType() === 'fetch') reads.push(slug);
        });
        const opened = await page.goto(`${site}/pt/peptides?categoria=${category}&item=${products[0]!.slug}`);
        expect(opened?.status()).toBe(200);
        await expect(root(page)).toHaveAttribute('data-focused', 'true');
        await expect(board(page).getByTestId('item-panel')).toBeVisible();
        reads.length = 0;
        await page.evaluate((next) => {
          const address = new URL(window.location.href);
          const [key, value] = next.split('=');
          address.searchParams.set(key!, value!);
          address.searchParams.delete('item');
          window.history.replaceState(null, '', address);
        }, change);
        await page.setViewportSize(phone);
        await page.evaluate(() => new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }));
        await test.info().attach(`collection-readiness-${change}`, {
          body: JSON.stringify({ change, expected: products[0]!.slug, observed: reads }),
          contentType: 'application/json',
        });
        expect.soft(reads.every((slug) => slug === products[0]!.slug), change).toBe(true);
        await page.evaluate(() => window.dispatchEvent(new PopStateEvent('popstate')));
        await expect(board(page, 'phone').locator('[data-front]')).toHaveAttribute('data-front', products[0]!.slug);
        await expect(board(page, 'phone').locator('[data-view="efeitos"] p[aria-live="polite"]'))
          .toHaveText('Leitura da seleção atualizada.');
        expect.soft(reads.every((slug) => slug === products[0]!.slug), change).toBe(true);
      } finally { await context.close(); }
    }, Promise.resolve());
  });
});
