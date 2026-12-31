import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

// XNU-329 (005/AC-028.3, AC-028.10, AC-028.11, AC-029.5, AC-030.2, AC-032.4, AC-036.1 to AC-036.3,
// AC-037.1 to AC-037.5;
// 023/AC-007.1, AC-007.3, AC-008.1, AC-008.3, AC-008.5, AC-016.1 to AC-016.3, AC-017.1,
// AC-017.2, AC-019.1 to AC-019.3):
// what is in use, which collateral, and what is used for it open the list and the
// guide of Controle de danos.
// Real screens, real API, real Postgres.

const { api, site } = origins;
test.describe.configure({ timeout: 300_000 });

type Item = Awaited<ReturnType<typeof publishProduct>>;

const facts = { sealedShelfDays: null, reconstitutedShelfDays: null, primaryRoute: 'Oral' };

const board = (page: Page) => page.getByTestId('signal-stage');
const stage = (page: Page) => board(page).locator('[data-stage="signals"]');
const collaterals = (page: Page) => page.getByRole('navigation', { name: 'Colateral', exact: true });
/** The way back to all the collaterals, from a chosen one. */
const back = (page: Page) => board(page).getByRole('link', { name: 'Todos os colaterais' });
const block = (page: Page, key: string) => page.locator(`[data-collateral="${key}"]`);
const card = (page: Page, name: string) => page.locator('[data-design="product-card"]')
  .filter({ hasText: name });

/** Opens a page and waits until React answers on its stage; an earlier key press would be lost. */
async function open(page: Page, path: string) {
  await page.goto(ptSite(site, path), { waitUntil: 'domcontentloaded', timeout: 180_000 });
  await expect.poll(() => stage(page).evaluate((node) => Object.keys(node)
    .some((key) => key.startsWith('__reactProps'))), { timeout: 120_000 }).toBe(true);
}

test.describe('Controle de danos', () => {
  const stackId = randomUUID();
  const mark = stackId.slice(0, 8);
  const collateral = `Colateral ${mark}`;
  /** A collateral that a public source ties to the steroid, and that no item controls. */
  const sourced = {
    slug: `fonte-${mark}`, name: `Fonte ${mark}`, url: `https://example.test/${mark}`,
  };
  /**
   * A collateral with effects of its own. Other suites load the real catalog into the same
   * database, so the effects of a known collateral may already be stored with other words.
   */
  const acted = { slug: `efeitos-${mark}`, name: `Efeitos ${mark}` };
  /** A sourced effect described for women only; no male choice may be invented. */
  const single = { slug: `somente-mulheres-${mark}`, name: `Somente mulheres ${mark}` };
  let serm: Item;
  let diuretic: Item;
  let actor: Item;
  let unknown: Item;
  let steroid: Item;
  let sarm: Item;
  let stackOnly: Item;

  // The archive step runs after the tests, so its session outlives the fixture of one hook.
  let request: APIRequestContext;

  test.beforeAll(async ({ playwright }) => {
    // Cold local startup compiles the operator write route before the seven fixtures
    // can be published.
    test.setTimeout(300_000);
    request = await playwright.request.newContext();
    serm = await publishProduct(request, { ...facts, halfLife: '10HR' }, 'supply');
    diuretic = await publishProduct(request, { ...facts, halfLife: 'Unknown' }, 'supply');
    actor = await publishProduct(request, facts, 'supply');
    unknown = await publishProduct(request, facts, 'supply');
    steroid = await publishProduct(request, facts, 'steroid');
    sarm = await publishProduct(request, facts, 'supplement');
    stackOnly = await publishProduct(request, facts, 'supplement');
    const client = await db();
    try {
      await client.query("UPDATE products SET type = 'SARM' WHERE slug = $1", [sarm.slug]);
      const profiles: [Item, string | null, boolean][] = [
        [serm, 'SERM (HPTA Stimulator)', false], [diuretic, 'Thiazide Diuretic', true],
        [unknown, 'Unlisted class', false], [steroid, 'Oral AAS', true], [sarm, 'SARM', true],
      ];
      await profiles.reduce(async (previous, [item, name, marked]) => {
        await previous;
        await client.query(
          `INSERT INTO product_import_profiles
             (product_id, product_class, pct_required, ancillary_required)
           SELECT id, $2, $3, $3 FROM products WHERE slug = $1
           ON CONFLICT (product_id) DO UPDATE
             SET product_class = $2, pct_required = $3, ancillary_required = $3`,
          [item.slug, name, marked],
        );
      }, Promise.resolve());
      await client.query(
        'INSERT INTO stacks (id, slug, name, summary, control_stack) VALUES ($1, $2, $3, $4, false)',
        [stackId, `sinais-${mark}`, `Sinais ${mark}`, 'Resumo.'],
      );
      await client.query(
        `INSERT INTO stack_members (id, stack_id, position, compound_slug, compound_name,
           week_from, week_to, span, dose_min, dose_max, unit)
         VALUES ($1, $3, 0, $4, $5, 9, 12, 'week', 777, 777, 'mg'),
                ($2, $3, 1, $6, $7, 1, 8, 'week', 777, 777, 'mg')`,
        [randomUUID(), randomUUID(), stackId, serm.slug, serm.name, steroid.slug, steroid.name],
      );
      // 023/AC-007.2: a published supplement with only unmarked stack membership.
      await client.query(
        `INSERT INTO stack_members (id, stack_id, position, compound_slug, compound_name,
           week_from, week_to, span, dose_min, dose_max, unit)
         SELECT $1, stack_id, 2, $3, $4, week_from, week_to, span, dose_min, dose_max, unit
         FROM stack_members WHERE stack_id = $2 AND position = 1`,
        [randomUUID(), stackId, stackOnly.slug, stackOnly.name],
      );
      await client.query(
        `INSERT INTO harm_control_contexts (id, product_slug, collateral, cycle, mitigation)
         VALUES ($1, $3, $4, $6, NULL), ($2, $3, $5, NULL, 'Mitigação gravada pelo operador.')`,
        [randomUUID(), randomUUID(), serm.slug, collateral, `Outro ${mark}`, steroid.name],
      );
      await client.query(
        `INSERT INTO collaterals (slug, name, label, summary, position)
         VALUES ($1, $2, $2, 'Colateral com fonte.', 99)`,
        [sourced.slug, sourced.name],
      );
      // The point of a collateral, the name of a class, and the tie of an item are all stored.
      await client.query(
        `INSERT INTO body_places (slug, name, system)
         VALUES ('coracao', 'Coração', 'cardiovascular'), ('rim', 'Rim', 'urinary'),
                ('utero', 'Útero', 'reproductive'), ('rosto', 'Rosto', NULL)
         ON CONFLICT (slug) DO NOTHING`,
      );
      await client.query(
        `INSERT INTO body_place_points (place_slug, sex, x, y, z, concepts)
         VALUES ('coracao', 'men', 0.052, 0.851, 0.248, '{FMA13884}'),
                ('coracao', 'women', 0.044, 0.649, 0.211, '{FMA13884}'),
                ('rim', 'men', 0.114, 0.513, 0.192, '{FMA7205}'),
                ('utero', 'women', -0.007, -0.026, 0.19, '{FMA17558}'),
                ('rosto', 'women', -0.001, 1.059, 0.175, '{FMA52748}')
         ON CONFLICT DO NOTHING`,
      );
      await client.query(
        `INSERT INTO product_classes (name, label, plant)
         VALUES ('Thiazide Diuretic', 'Diurético tiazídico', false) ON CONFLICT (name) DO NOTHING`,
      );
      await client.query(
        `INSERT INTO collaterals (slug, name, label, summary, place, position)
         VALUES ('pressao', 'Pressão', 'Pressão alta', 'Pressão arterial acima do normal.',
                 'coracao', 98)
         ON CONFLICT (slug) DO NOTHING`,
      );
      await client.query(
        `INSERT INTO collaterals (slug, name, label, summary, position)
         VALUES ($1, $2, $2, 'Colateral com efeitos do teste.', 97)`,
        [acted.slug, acted.name],
      );
      // It acts on one organ in both sexes, on another in men, and on two in women.
      await client.query(
        `INSERT INTO collateral_effects
           (collateral_slug, place_slug, sex, what, how, look, source_title, source_url, position)
         SELECT c.slug, v.place, v.sex, v.what, v.how, v.look, 'Estudo do teste',
                'https://example.test/efeito', v.position
           FROM (VALUES
             ('coracao', 'both', 'O coração bombeia pior', 'Como o coração muda.', NULL, 1),
             ('rim', 'men', 'O filtro do rim cicatriza', 'Como o rim muda.', NULL, 2),
             ('utero', 'women', 'Efeito só na mulher', 'Como o útero muda.', NULL, 3),
             ('rosto', 'women', 'Espinhas no rosto', 'Como a pele muda.', 'spots', 4)
           ) AS v(place, sex, what, how, look, position)
           CROSS JOIN (VALUES ('pressao'), ($1::text)) AS c(slug)
         ON CONFLICT DO NOTHING`,
        [acted.slug],
      );
      await client.query(
        `INSERT INTO collateral_evidence
           (product_slug, collateral_slug, role, scope, kind, statement, source_title, source_url)
         VALUES ($1, 'pressao', 'control', 'compound', 'label',
                 'Baixa a pressão no teste.', 'Bula do teste', $2),
                ($3, $4, 'control', 'compound', 'label',
                 'Age sobre os efeitos do teste.', 'Bula do teste', $2)`,
        [diuretic.slug, `${sourced.url}/bula`, actor.slug, acted.slug],
      );
      await client.query(
        `INSERT INTO collaterals (slug, name, label, summary, position)
         VALUES ($1, $2, $2, 'Efeito descrito somente em mulheres.', 96)`,
        [single.slug, single.name],
      );
      await client.query(
        `INSERT INTO collateral_effects
           (collateral_slug, place_slug, sex, what, how, look, source_title, source_url, position)
         VALUES ($1, 'utero', 'women', 'Efeito exclusivo em mulheres',
                 'Como o útero muda somente nelas.', NULL, 'Estudo exclusivo do teste',
                 'https://example.test/efeito-mulheres', 1)`,
        [single.slug],
      );
      await client.query(
        `INSERT INTO collateral_evidence
           (product_slug, collateral_slug, role, scope, kind, statement, source_title, source_url)
         VALUES ($1, $2, 'control', 'compound', 'trial',
                 'Age no efeito descrito somente em mulheres.', 'Ensaio do teste',
                 'https://example.test/controle-mulheres')`,
        [actor.slug, single.slug],
      );
      await client.query(
        `INSERT INTO collateral_evidence
           (product_slug, collateral_slug, role, scope, kind, statement, source_title, source_url)
         VALUES ($1, $2, 'cause', 'compound', 'cohort',
                 'Mais frequente nos usuários do teste.', 'Estudo do teste', $3),
                ($4, $2, 'cause', 'compound', 'cohort',
                 'Sobre um produto fora do catálogo.', 'Estudo do teste', $3)`,
        [steroid.slug, sourced.slug, sourced.url, `oculto-${mark}`],
      );
    } finally {
      await client.end();
    }
  });

  test.afterAll(async () => {
    const client = await db();
    try {
      await client.query('DELETE FROM harm_control_contexts WHERE product_slug = $1', [serm.slug]);
      await client.query('DELETE FROM stacks WHERE id = $1', [stackId]);
      await client.query('DELETE FROM collaterals WHERE slug = ANY($1)', [[sourced.slug, acted.slug, single.slug]]);
      await client.query('DELETE FROM collateral_evidence WHERE product_slug = $1', [diuretic.slug]);
    } finally {
      await client.end();
    }
    const items = [serm, diuretic, actor, unknown, steroid, sarm, stackOnly];
    await Promise.all(items.map((item) => item.archive()));
    await request.dispose();
  });

  test('023/AC-007.1, AC-007.3, AC-019.2 the list holds supplies and no marked steroid or SARM', async ({ page }) => {
    test.setTimeout(300_000);
    page.setDefaultNavigationTimeout(180_000);
    await open(page, '/controle-de-danos?vista=grade');
    await expect(card(page, serm.name)).toBeVisible();
    await expect(card(page, diuretic.name)).toBeVisible();
    await expect(card(page, unknown.name)).toBeVisible();
    // 023/AC-019.2: the stored translation and kind are shown; an untranslated class stays literal.
    await expect(card(page, diuretic.name)).toContainText('Diurético tiazídico');
    await expect(card(page, diuretic.name)).toContainText('Fármaco');
    await expect(card(page, unknown.name)).toContainText('Unlisted class');
    await expect(card(page, unknown.name)).toContainText('Fármaco');
    await expect(card(page, steroid.name)).toHaveCount(0);
    await expect(card(page, sarm.name)).toHaveCount(0);
    await expect(card(page, stackOnly.name)).toHaveCount(0);
    await page.goto(`${ptSite(site, '/suplementos')}?q=${encodeURIComponent(stackOnly.name)}`, { waitUntil: 'domcontentloaded' });
    await expect(card(page, stackOnly.name)).toBeVisible();
    await page.goto(`${ptSite(site, '/esteroides')}?q=${encodeURIComponent(steroid.name)}`, { waitUntil: 'domcontentloaded' });
    await expect(card(page, steroid.name)).toBeVisible();
    await page.goto(`${ptSite(site, '/sarms')}?q=${encodeURIComponent(sarm.name)}`, { waitUntil: 'domcontentloaded' });
    await expect(card(page, sarm.name)).toBeVisible();
  });

  test('023/AC-017.1, AC-017.2 a source ties a compound to a collateral without items', async ({ page }) => {
    const answer = await request.get(`${api}/v1/public/collaterals`);
    const { evidence } = await answer.json() as { evidence: Record<string, string>[] };
    expect(evidence.find(({ productSlug }) => productSlug === steroid.slug)).toMatchObject({
      collateralSlug: sourced.slug, role: 'cause', kind: 'cohort', sourceUrl: sourced.url,
    });
    // 023/AC-017.4: a source about a product that is not published stays out of the public read.
    expect(evidence.some(({ productSlug }) => productSlug === `oculto-${mark}`)).toBe(false);
    await open(page, `/controle-de-danos?faixa=${sourced.slug}`);
    await expect(page.getByTestId('signal-stage')).toContainText('Sem um item que aja aqui');
    const own = page.getByRole('region', { name: sourced.name });
    await expect(own).toContainText('Quem pode causar');
    await expect(own).toContainText('Mais frequente nos usuários do teste.');
    await expect(own.getByRole('link', { name: /^Coorte/u })).toHaveAttribute('href', sourced.url);
    await own.getByRole('link', { name: steroid.name }).click();
    await expect(page).toHaveURL(new RegExp(`uso=${steroid.slug}`, 'u'));
    await expect(page.getByLabel('O que está em uso?')).toHaveValue(steroid.slug);
    // The sheet of the compound carries the same source.
    await page.goto(`${ptSite(site, '/esteroides')}/${steroid.slug}`, { waitUntil: 'domcontentloaded', timeout: 180_000 });
    await expect(page.getByTestId('harm-links').getByRole('link', { name: /^Coorte/u })).toHaveAttribute('href', sourced.url);
  });

  test('AC-029.5, 023/AC-008.1, AC-008.3, AC-008.5 the list is read by collateral', async ({ page }) => {
    await open(page, '/controle-de-danos');
    // One row for each collateral, with the items by name and never a zero.
    const own = page.getByRole('region', { name: collateral });
    await expect(own.getByRole('link', { name: serm.name })).toBeVisible();
    await expect(collaterals(page).getByText(/^0$/u)).toHaveCount(0);
    await own.getByRole('link', { name: collateral }).click();
    await expect(page).toHaveURL(/faixa=/u);
    await expect(own.getByRole('link', { name: serm.name })).toContainText(`Ciclo: ${steroid.name}`);
    await expect(own).not.toContainText('Mitigação');
    const first = await own.getByRole('link', { name: serm.name }).innerText();
    await back(page).click();
    await expect(page).toHaveURL(/harm-control$/u);
    await page.getByRole('region', { name: `Outro ${mark}` }).getByRole('link', { name: `Outro ${mark}` }).click();
    await expect(page).toHaveURL(/faixa=/u);
    // 023/AC-008.1 and AC-009.1: the same item differs only by the two stored fields.
    const other = page.getByRole('region', { name: `Outro ${mark}` }).getByRole('link', { name: serm.name });
    const saved = 'Mitigação gravada pelo operador.';
    await expect(other).toContainText(saved);
    await expect(other).not.toContainText('Ciclo:');
    expect(first.replace(`Ciclo: ${steroid.name}`, '')).toEqual((await other.innerText()).replace(saved, ''));
    await back(page).click();
    await expect(page).toHaveURL(/harm-control$/u);
    await collaterals(page).getByRole('link', { name: /^Pressão/u }).click();
    await expect(page).toHaveURL(/faixa=pressao/u);
    await expect(block(page, 'pressao').getByRole('link', { name: diuretic.name })).toBeVisible();
    await expect(page.locator('[data-collateral]')).toHaveCount(1);
    await expect(page.getByLabel('Qual colateral?')).toHaveValue('pressao');
    // 023/AC-019.3: a supply without a record keeps its place, and its class gives it none.
    await page.getByLabel('Qual colateral?').selectOption('sem-colateral-gravado');
    await expect(block(page, 'sem-colateral-gravado').getByRole('link', { name: unknown.name })).toBeVisible();
    await page.getByLabel('Qual colateral?').selectOption('');
    await expect(page).toHaveURL(/harm-control$/u);
    await expect(own).toBeVisible();
    // The view changes and the collateral stays.
    await collaterals(page).getByRole('link', { name: /^Pressão/u }).click();
    await expect(page).toHaveURL(/faixa=pressao/u);
    await page.getByRole('navigation', { name: 'Modo de exibição' }).getByRole('link', { name: 'Grade' }).click();
    await expect(page).toHaveURL(/faixa=pressao&vista=grade/u);
    await expect(card(page, diuretic.name)).toBeVisible();
    await expect(card(page, serm.name)).toHaveCount(0);
  });

  test('023/AC-016.1 to AC-016.3 a compound in use shows its own collaterals and what is used', async ({ page }) => {
    await open(page, '/controle-de-danos');
    const use = page.getByLabel('O que está em uso?');
    // The SARM of this test has no record, so it is not offered.
    await expect(use.locator('option', { hasText: sarm.name })).toHaveCount(0);
    await use.selectOption({ label: steroid.name });
    await expect(page).toHaveURL(new RegExp(`uso=${steroid.slug}`, 'u'));
    await expect(board(page)).toHaveAttribute('data-signals', '2');
    await expect(collaterals(page).getByRole('link')).toHaveCount(2);
    await expect(collaterals(page)).toContainText(collateral);
    await expect(collaterals(page)).toContainText(sourced.name);
    await expect(page.locator('[data-collateral]')).toHaveCount(2);
    await expect(page.getByRole('region', { name: collateral })).toBeVisible();
    await use.selectOption('');
    await expect(page).toHaveURL(/harm-control$/u);
    // The sheet of the compound leads to the same case.
    await page.goto(`${ptSite(site, '/esteroides')}/${steroid.slug}`, { waitUntil: 'domcontentloaded' });
    const links = page.getByTestId('harm-links');
    await expect(links.getByRole('link', { name: serm.name })).toBeVisible();
    await links.getByRole('link', { name: collateral, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`uso=${steroid.slug}&faixa=|faixa=.*uso=${steroid.slug}`, 'u'));
    await expect(page.getByTestId('signal-items').getByRole('link', { name: serm.name })).toBeVisible();
    // An address that names no compound with records shows the whole domain.
    await open(page, `/controle-de-danos?uso=${sarm.slug}`);
    await expect(page.getByLabel('O que está em uso?')).toHaveValue('');
  });

  test('AC-028.10 the keyboard walks the collaterals of a search and opens a sheet', async ({ page }) => {
    await open(page, `/controle-de-danos?q=${encodeURIComponent(diuretic.name)}`);
    await expect(board(page)).toHaveAttribute('data-signals', '1');
    await stage(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/faixa=pressao/u);
    const items = page.getByTestId('signal-items');
    await expect(items).toContainText('Fármaco');
    await stage(page).focus();
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/faixa=/u);
    await collaterals(page).getByRole('link', { name: /^Pressão/u }).press('Enter');
    // The name left the screen, so the way back has the focus.
    await expect(back(page)).toBeFocused();
    await items.getByRole('link', { name: diuretic.name }).click();
    await expect(page).toHaveURL(new RegExp(`/pt/harm-control/${diuretic.slug}$`, 'u'));
    await expect(page.locator('[data-sheet-opening="supply"]')).toContainText('Pressão');
  });

  test('AC-036.1 to AC-036.3 a system in focus, and a collateral shows its organ in the atlas', async ({ page }) => {
    await open(page, '/controle-de-danos');
    const focus = page.getByLabel('Sistema em foco');
    await expect(board(page).getByRole('link', { name: /BodyParts3D/u })).toBeVisible();
    await expect(board(page).getByRole('link', { name: /CC BY-SA 4\.0/u })).toBeVisible();
    await focus.selectOption({ label: 'Digestivo' });
    await expect(board(page)).toHaveAttribute('data-system', 'digestive');
    await expect(page.getByTestId('system-organs')).toContainText('Estômago');
    // 005/AC-036.4: the model, the names of its organs, and what is adapted follow the sex.
    await focus.selectOption({ label: 'Reprodutor' });
    await expect(page.getByTestId('system-organs')).toContainText('Próstata');
    await board(page).getByRole('button', { name: 'Mulher' }).click();
    await expect(page.getByTestId('system-organs')).toContainText('Útero');
    await expect(page.getByTestId('system-organs')).not.toContainText('Próstata');
    await expect(board(page)).toContainText('atlas masculino adaptado');
    await board(page).getByRole('button', { name: 'Homem' }).click();
    await focus.selectOption('');
    await expect(board(page)).toHaveAttribute('data-system', '');
    await collaterals(page).getByRole('link', { name: new RegExp(`^${acted.name}`, 'u') }).click();
    // The whole model shows every place where it acts; one of them in focus shows its system.
    await expect(board(page)).toHaveAttribute('data-system', '');
    await page.getByTestId('signal-effects').getByRole('button', { name: /^O coração/u }).click();
    await expect(board(page)).toHaveAttribute('data-system', 'cardiovascular');
    // The way back brings the whole model again.
    await back(page).click();
    await expect(board(page)).toHaveAttribute('data-system', '');
  });

  test('030/NFR-001 the accent of the page is darker on a light page', async ({ page }) => {
    await open(page, '/controle-de-danos?faixa=pressao');
    const seen = () => back(page).evaluate((link) => getComputedStyle(link).color);
    expect(await seen()).toBe('rgb(45, 212, 191)');
    await page.evaluate(() => { document.documentElement.dataset.mode = 'light'; });
    await expect.poll(seen).toBe('rgb(15, 118, 110)');
  });

  test('023/AC-022.1 to AC-022.3 a chosen collateral shows where and how it acts, in men and in women', async ({ page }) => {
    await open(page, `/controle-de-danos?faixa=${acted.slug}`);
    const effects = page.getByTestId('signal-effects');
    const how = page.getByTestId('effect-how');
    const line = (place: string) => board(page).locator(`path[data-id="efeito-${place}"]`);
    await expect(effects.getByRole('button', { name: 'Homem' })).toHaveAttribute('aria-pressed', 'true');
    await expect(effects.getByRole('listitem')).toHaveCount(2);
    await expect(line('coracao')).toHaveAttribute('d', /^M/u);
    await expect(line('rim')).toHaveAttribute('d', /^M/u);
    // How it happens is in view from the start, and follows the place in focus.
    await expect(how).toContainText('Como o coração muda.');
    await effects.getByRole('button', { name: /^O filtro do rim cicatriza/u }).click();
    await expect(how).toContainText('Como o rim muda.');
    await expect(how.getByRole('link', { name: /^Fonte\s?: Estudo do teste/u })).toHaveAttribute('href', 'https://example.test/efeito');
    await expect(board(page)).toHaveAttribute('data-system', 'urinary');
    await expect(board(page).locator('[data-pin]')).toHaveText(['Rim']);
    await effects.getByRole('button', { name: 'Mulher' }).click();
    await expect(effects).toContainText('Efeito só na mulher');
    await expect(effects).not.toContainText('O filtro do rim cicatriza');
    await expect(effects).toContainText('atlas masculino adaptado');
    await expect(board(page)).toHaveAttribute('data-sex', 'women');
    // 005/AC-036.4, 036.5, 023/AC-023.1: her own organ, then the skin, then the anatomy again.
    await effects.getByRole('button', { name: /^Efeito só na mulher/u }).click();
    await expect(board(page)).toHaveAttribute('data-system', 'reproductive');
    await expect(board(page)).toHaveAttribute('data-looks', '');
    await effects.getByRole('button', { name: /^Espinhas no rosto/u }).click();
    await expect(board(page)).toHaveAttribute('data-looks', 'spots');
    await expect(effects).toContainText('Ilustração do efeito em um corpo sintético.');
    await effects.getByRole('button', { name: /^Espinhas no rosto/u }).click();
    await expect(board(page)).toHaveAttribute('data-looks', '');
    // The keys walk the places in view, and Escape goes back one step at a time.
    await stage(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(effects.locator('[aria-pressed="true"]')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(effects.locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(page).toHaveURL(new RegExp(`faixa=${acted.slug}`, 'u'));
    await page.keyboard.press('Escape');
    await expect(page).not.toHaveURL(/faixa=/u);
    // The block below holds both sexes, with the source of each one.
    await page.goto(`${ptSite(site, '/controle-de-danos')}?faixa=${acted.slug}`, { waitUntil: 'domcontentloaded' });
    const all = block(page, acted.slug).getByTestId('effects');
    await expect(all).toContainText('Em homens e mulheres');
    await expect(all.getByRole('link', { name: /^Fonte/u })).toHaveCount(4);
  });

  test('023/AC-022.2 a collateral described in one sex says so and offers no sex choice', async ({ page }) => {
    await open(page, `/controle-de-danos?faixa=${single.slug}`);
    const effects = page.getByTestId('signal-effects');
    await expect(effects).toContainText('As fontes descrevem em mulheres');
    await expect(effects).toContainText('Efeito exclusivo em mulheres');
    await expect(effects.getByRole('group', { name: 'Em quem' })).toHaveCount(0);
    await expect(effects.getByRole('button', { name: 'Homem', exact: true })).toHaveCount(0);
    await expect(effects.getByRole('button', { name: 'Mulher', exact: true })).toHaveCount(0);
    const all = block(page, single.slug).getByTestId('effects');
    await expect(all).toContainText('Em mulheres');
    await expect(all).not.toContainText('Em homens e mulheres');
    const source = all.getByRole('link', { name: /^Fonte/u });
    await expect(source).toHaveAttribute('href', 'https://example.test/efeito-mulheres');
  });

  test('AC-037.5 a chosen collateral answers without a new page', async ({ page }) => {
    await open(page, '/controle-de-danos');
    await expect(page.getByTestId('signal-items')).toHaveCount(0);
    const asked: string[] = [];
    await page.route(/controle-de-danos/u, async (route) => {
      asked.push(route.request().url());
      await route.abort();
    });
    await collaterals(page).getByRole('link', { name: /^Pressão/u }).click();
    await expect(page.getByTestId('signal-items')).toBeVisible();
    await expect(page).toHaveURL(/faixa=pressao/u);
    await expect(page.getByLabel('Qual colateral?')).toHaveValue('pressao');
    await page.goBack();
    await expect(page.getByTestId('signal-items')).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test('AC-037.1, AC-037.2 lines join the names to the body, and a cause opens its own case', async ({ page }) => {
    await open(page, '/controle-de-danos');
    const lines = board(page).locator('path[data-id]');
    await expect(board(page).locator('path[data-id="nome-pressao"]')).toHaveAttribute('d', /^M/u);
    await collaterals(page).getByRole('link', { name: /^Pressão/u }).click();
    await expect(board(page).locator(`path[data-id="item-${diuretic.slug}"]`)).toHaveCount(
      await page.getByTestId('signal-items').getByRole('link', { name: diuretic.name }).count(),
    );
    await expect(lines.first()).toHaveAttribute('d', /^M/u);
    // A collateral of the operator has no place on the body, and its causes are named all the same.
    await open(page, '/controle-de-danos');
    await collaterals(page).getByRole('link', { name: sourced.name }).click();
    await expect(page).toHaveURL(new RegExp(`faixa=${sourced.slug}`, 'u'));
    await expect(lines).toHaveCount(0);
    await page.getByTestId('signal-causes').getByRole('link', { name: steroid.name }).click();
    await expect(page).toHaveURL(new RegExp(`uso=${steroid.slug}`, 'u'));
  });

  test('AC-028.10, AC-028.11 the guide shows collaterals, half-lives, weeks, and no dose', async ({ page }) => {
    await open(page, '/guia/controle-de-danos');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Leia os sinais.');
    await expect(page.getByText('O ponto marca onde o colateral afeta o corpo.')).toBeVisible();
    await collaterals(page).getByRole('button', { name: new RegExp(`^${collateral}`, 'u') }).click();
    await expect(page.getByTestId('signal-items')).toContainText(serm.name);
    const stack = page.getByTestId('supply-weeks').locator('ul > li').filter({ hasText: `Sinais ${mark}` }).first();
    await expect(stack).toContainText(serm.name);
    await expect(stack).toContainText('semanas 9–12');
    await expect(stack).toContainText('Outros compostos');
    await expect(stack).toContainText('semanas 1–8');
    const main = page.getByRole('main');
    await expect(main).not.toContainText('777');
    await expect(main).not.toContainText(/insumo|gaveta/iu);
    // 023/AC-009.1: a later entry alone does not establish a therapy or a cycle link.
    await expect(stack.getByRole('listitem')).toHaveText([
      `${serm.name}semanas 9–12`, 'Outros compostossemanas 1–8',
    ]);
    await expect(stack.getByRole('link')).toHaveCount(1);
    await expect(stack.getByRole('link')).toHaveAttribute('href', `/pt/stacks/sinais-${mark}`);
    await expect(page.getByTestId('supply-weeks')).not.toContainText(/pós-ciclo/iu);
  });

  test('AC-032.4 the list and the guide open in one glance on a laptop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, '/controle-de-danos');
    const opening = await page.locator('[data-list-opening="supply"]').boundingBox();
    expect(opening!.y + opening!.height).toBeLessThanOrEqual(801);
    await collaterals(page).getByRole('link', { name: /^Pressão/u }).click();
    await expect(page.getByTestId('signal-items')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const chosen = await page.locator('[data-list-opening="supply"]').boundingBox();
    expect(chosen!.y + chosen!.height).toBeLessThanOrEqual(801);
    await open(page, '/guia/controle-de-danos');
    const action = await page.getByRole('link', { name: /^Ver os? \d+/u }).boundingBox();
    expect(action!.y + action!.height).toBeLessThanOrEqual(801);
  });

  test('AC-028.3, AC-030.2 without motion the drawing answers, and a phone does not scroll sideways', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, '/guia/controle-de-danos');
    await expect(stage(page)).toHaveAttribute('data-live', 'false');
    await collaterals(page).getByRole('button', { name: new RegExp(`^${acted.name}`, 'u') }).click();
    await expect(stage(page).locator('[data-signal]')).toHaveCount(2);
    await page.getByTestId('signal-effects').getByRole('button', { name: /^O coração/u }).click();
    await expect(stage(page).locator('[data-signal="coracao"]')).toHaveAttribute('data-lit', 'true');
    await expect(page.getByTestId('signal-items')).toBeInViewport();
    const paths = ['/guia/controle-de-danos', '/controle-de-danos', `/controle-de-danos?uso=${steroid.slug}`, `/controle-de-danos/${serm.slug}`];
    await paths.reduce(async (previous, path) => {
      await previous;
      await page.goto(ptSite(site, path), { waitUntil: 'domcontentloaded' });
      expect(await page.evaluate(() => (
        document.documentElement.scrollWidth - window.innerWidth
      )), path).toBeLessThanOrEqual(0);
    }, Promise.resolve());
  });
});
