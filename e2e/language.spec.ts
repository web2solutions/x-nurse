import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { origins } from './origins';
import {
  api, bearer, db, memberToken, newEmail, readDay, resetAttempts, signUpMember,
} from './nutrition-support';
import { publishProduct } from './support';
import { memberPassword } from './training-support';

// 032: English and Portuguese on the customer area and the public site.
// Real screen, real API, real Postgres.

const { site } = origins;

async function scan(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((animation) => (
      animation.finished.catch(() => undefined)
    )));
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  expect(await page.evaluate(() => (
    document.documentElement.scrollWidth - document.documentElement.clientWidth
  ))).toBeLessThanOrEqual(0);
}

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function signOutIfNeeded(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/hoje');
  const email = page.getByTestId('signed-in-email');
  if (await email.isVisible().catch(() => false)) {
    await page.getByRole('button', { name: /^(Sair|Sign out)$/u }).click();
    await expect(page).toHaveURL(/\/entrar$/u);
  }
}

async function signIn(page: import('@playwright/test').Page, email: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel(/^(E-mail|Email)$/u).fill(email);
  await page.getByLabel(/^(Senha|Password)$/u).fill(memberPassword);
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/u }).click();
  await expect(page).toHaveURL(/\/hoje$/u, { timeout: 20_000 });
}

test('AC-001.1 AC-001.2 AC-008.1 the shell selector switches Hoje and keeps the session', async ({ page, request }) => {
  const email = newEmail('language');
  await signUpMember(request, email);
  await signIn(page, email);
  await page.goto('/hoje');
  await expect(page.getByTestId('language-selector')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Hoje', exact: true }).first()).toBeVisible();

  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Today', exact: true }).first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('signed-in-email')).toBeVisible();

  await page.getByTestId('language-selector').getByRole('button', { name: 'PT' }).click();
  await expect(page.getByRole('heading', { name: 'Hoje', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
});

test('AC-002.1 AC-002.2 a signed-in choice survives reload and the next sign-in', async ({ page, request }) => {
  test.setTimeout(60_000);
  await signOutIfNeeded(page);
  const email = newEmail('language-keep');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  await signIn(page, email);
  await expect(page.getByTestId('signed-in-email')).toBeVisible({ timeout: 20_000 });
  await page.goto('/hoje');
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.getByTestId('language-selector').getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (
    (await (await request.get(`${api}/v1/app/language`, { headers: bearer(token) })).json() as { language: string }).language
  ), { timeout: 15_000 }).toBe('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();

  await page.getByRole('button', { name: /^(Sair|Sign out)$/u }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await signIn(page, email);
  await expect(page.getByTestId('signed-in-email')).toBeVisible({ timeout: 20_000 });
  await page.goto('/hoje');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible({ timeout: 20_000 });
});

test('AC-004.1 AC-006.1 the site switch keeps the catalog page and declares the alternate', async ({ page, request }) => {
  test.setTimeout(90_000);
  const published = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  try {
    await page.goto(`${site}/pt/peptides`, { timeout: 60_000, waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('language-selector')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
    await page.getByTestId('language-selector').getByRole('link', { name: 'EN' }).click();
    await expect(page).toHaveURL(/\/en\/peptides/u);
    await expect(page.getByTestId('language-selector')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/peptides$/u);
    await expect(page.locator('link[rel="alternate"][hreflang="pt"]')).toHaveAttribute('href', /\/pt\/peptides$/u);
    // One file answers every pair: it is not indexed, and the switch keeps the pair (AC-001.2).
    await page.goto(`${site}/en/peptides/compare/5-amino-1mq-vs-ace-031`);
    const robots = page.locator('meta[name="robots"]');
    await expect(robots).toHaveAttribute('content', /noindex/u);
    await expect(page.getByTestId('language-selector').getByRole('link', { name: 'PT' }))
      .toHaveAttribute('href', '/pt/peptides/compare/5-amino-1mq-vs-ace-031');
    await page.goto(`${site}/en/stacks/aesthetic-lean-bulk-sarm`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/stacks\/aesthetic-lean-bulk-sarm$/u);
    await expect(page.locator('link[rel="alternate"][hreflang="pt"]')).toHaveAttribute('href', /\/pt\/stacks\/aesthetic-lean-bulk-sarm$/u);
  } finally {
    await published.archive();
  }
});

test('AC-005.1 a first visit follows the browser language and falls back to English', async ({ browser }) => {
  test.setTimeout(90_000);
  const portuguese = await browser.newContext({ locale: 'pt-BR' });
  const other = await browser.newContext({ locale: 'fr-FR' });
  try {
    const ptPage = await portuguese.newPage();
    await ptPage.goto(`${site}/`, { timeout: 60_000, waitUntil: 'domcontentloaded' });
    await expect(ptPage).toHaveURL(/\/pt\/?$/u, { timeout: 60_000 });
    await expect(ptPage.getByTestId('language-selector')).toBeVisible({ timeout: 60_000 });
    const enPage = await other.newPage();
    await enPage.goto(`${site}/`, { timeout: 60_000, waitUntil: 'domcontentloaded' });
    await expect(enPage).toHaveURL(/\/en\/?$/u, { timeout: 60_000 });
    await expect(enPage.getByTestId('language-selector')).toBeVisible({ timeout: 60_000 });
    const cookies = await enPage.context().cookies();
    expect(cookies.some((cookie) => /lang|locale|language/iu.test(cookie.name))).toBe(false);
  } finally {
    await portuguese.close();
    await other.close();
  }
});

test('AC-003.1 AC-003.2 dates, decimals, and typed food names follow the language rules', async ({ page, request }) => {
  test.setTimeout(90_000);
  const email = newEmail('language-format');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const typed = `Nome digitado ${Date.now()}`;
  const own = await request.post(`${api}/v1/app/nutrition/own-foods`, {
    headers: bearer(token),
    data: {
      name: typed,
      brand: null,
      portionGrams: 100,
      values: {
        calories: 120,
        protein: 10,
        carbohydrate: 12,
        fat: 3,
        fiber: null,
        sodium: null,
        calcium: null,
      },
    },
  });
  expect(own.status()).toBe(201);
  const ownId = (await own.json() as { ownFoodId: string | null }).ownFoodId;
  expect(ownId).toEqual(expect.any(String));
  if (ownId === null) {
    throw new Error('Own food create returned no ownFoodId');
  }
  const { today } = await readDay(request, token);
  expect((await request.post(`${api}/v1/app/nutrition/diary/meals`, {
    headers: bearer(token),
    data: {
      localDay: today,
      mealSlot: 'lunch',
      eatenAt: null,
      items: [{
        foodId: null, ownFoodId: ownId, quantity: 100.5, unit: 'g',
      }],
    },
  })).status()).toBe(201);
  await signIn(page, email);
  await expect(page.getByTestId('signed-in-email')).toBeVisible({ timeout: 20_000 });
  // The meals of the day are a part of Agora (029).
  await page.goto('/nutricao?parte=refeicoes');
  await expect(page.locator('[data-testid^="diary-open-"]').filter({ hasText: typed })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('100,5 g').first()).toBeVisible();
  await page.getByTestId('day-previous').click();
  const portugueseDay = page.getByTestId('nutrition-day-title');
  await expect(portugueseDay).not.toHaveText('Hoje');
  const portugueseTitle = await portugueseDay.innerText();

  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en', { timeout: 20_000 });
  await expect(page.getByTestId('nutrition-day-title')).not.toHaveText(portugueseTitle, { timeout: 20_000 });
  await page.getByTestId('day-today').click();
  await expect(page.getByTestId('nutrition-day-title')).toHaveText('Today', { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Meals' }).click();
  await expect(page.locator('[data-testid^="diary-open-"]').filter({ hasText: typed })).toBeVisible();
  await expect(page.getByText('100.5 g').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('AC-007.1 a missing translation falls back and the rest of the page stays in the chosen language', async ({ page, request }) => {
  const email = newEmail('language-fallback');
  await signUpMember(request, email);
  await signIn(page, email);
  await expect(page.getByTestId('signed-in-email')).toBeVisible({ timeout: 20_000 });
  await page.goto('/hoje');
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.getByTestId('language-selector')).toContainText('Idioma desta área');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('NFR-002 the selector works by keyboard, axe, and 375 px', async ({ page, request }) => {
  test.setTimeout(60_000);
  const email = newEmail('language-a11y');
  await signUpMember(request, email);
  await signIn(page, email);
  await expect(page.getByTestId('signed-in-email')).toBeVisible({ timeout: 20_000 });
  await page.goto('/hoje');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.getByTestId('language-selector')).toBeVisible();
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await scan(page);

  await page.goto(`${site}/pt/peptides`);
  await page.setViewportSize({ width: 375, height: 812 });
  // On a phone the site keeps the selector in its menu (005/FR-035).
  await page.getByRole('button', { name: /^(Abrir menu|Open menu)$/u }).press('Enter');
  await expect(page.getByTestId('language-selector-menu')).toBeVisible();
  await page.getByTestId('language-selector-menu').getByRole('link', { name: 'EN' }).press('Enter');
  await expect(page).toHaveURL(/\/en\/peptides/u);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await scan(page);
});

test('032/FR-004, FR-007 the English preparation timer starts and pauses in English', async ({ page }) => {
  await page.goto(`${site}/en/guide/reconstitution`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
});

// 005/T-064, 032/FR-004: visible labels translate; canonical evidence ids do not.
test('032/FR-004 evidence facets use English labels and canonical grade values', async ({ page, request }) => {
  test.setTimeout(180_000);
  const fixtures: Awaited<ReturnType<typeof publishProduct>>[] = [];
  const scopes = [
    ['steroid', '/en/steroids'], ['SARM', '/en/sarms'], ['supplement', '/en/supplements'],
  ] as const;
  try {
    await scopes.reduce(async (chain, [type, route]) => {
      await chain;
      const item = await publishProduct(request, {
        sealedShelfDays: null, reconstitutedShelfDays: null, evidenceGrade: 'A',
      }, type);
      fixtures.push(item);
      const opened = await page.goto(`${site}${route}?q=${encodeURIComponent(item.name)}`);
      expect(opened?.status()).toBe(200);
      const facet = page.getByRole('complementary', { name: 'Filters' })
        .locator('a[href*="evidencia=A"]');
      await expect(facet).toContainText('Grade A');
      await expect(facet).not.toContainText('Grau');
      await facet.click();
      await expect.poll(() => new URL(page.url()).searchParams.get('evidencia')).toBe('A');
      const client = await db();
      try {
        const stored = await client.query<{ type: string; lifecycle: string }>('SELECT type, lifecycle FROM products WHERE slug = $1', [item.slug]);
        expect(stored.rows).toEqual([{ type, lifecycle: 'published' }]);
      } finally {
        await client.end();
      }
    }, Promise.resolve());
  } finally {
    await Promise.all(fixtures.map((item) => item.archive()));
  }
});

// 005/T-065, FR-002; 039/FR-005: only a changed address identity resets unsent text.
test('005/T-065 catalog search follows clear and history without reviving removed text', async ({ page, request, browser }) => {
  test.setTimeout(180_000);
  const fixtures: Awaited<ReturnType<typeof publishProduct>>[] = [];
  const scopes = [
    ['steroid', '/en/steroids'], ['SARM', '/en/sarms'], ['supplement', '/en/supplements'],
  ] as const;
  const query = 'E2E Vial';
  try {
    await scopes.reduce(async (chain, [type, route]) => {
      await chain;
      const item = await publishProduct(request, {
        sealedShelfDays: null, reconstitutedShelfDays: null, evidenceGrade: 'A',
      }, type);
      fixtures.push(item);
      const opened = await page.goto(`${site}${route}?q=${encodeURIComponent(query)}`);
      expect(opened?.status()).toBe(200);
      const field = page.getByRole('complementary', { name: 'Filters' }).getByRole('search').getByRole('textbox', { name: 'Search', exact: true });
      const result = page.getByRole('region', { name: 'Results', exact: true })
        .getByRole('heading', { name: item.name, exact: true });
      await expect(field).toHaveValue(query);
      await expect(result).toBeVisible();
      const draft = `Unsent ${item.name}`;
      await field.fill(draft);
      await expect(field).toHaveValue(draft);
      expect(new URL(page.url()).searchParams.get('q')).toBe(query);
      await page.getByRole('link', { name: 'Clear all filters', exact: true }).click();
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBeNull();
      await expect(field).toHaveValue('');
      await expect(result).toBeVisible();
      await page.goBack();
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(query);
      await expect(field).toHaveValue(query);
      await page.goForward();
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBeNull();
      await expect(field).toHaveValue('');
      await field.press('Enter');
      await expect.poll(() => new URL(page.url()).searchParams.get('q') ?? '').toBe('');
      await expect(field).toHaveValue('');
      await expect(result).toBeVisible();
      await field.fill(item.name);
      await field.press('Enter');
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(item.name);
      await expect(field).toHaveValue(item.name);
      await expect(result).toBeVisible();
      const evidence = page.getByRole('complementary', { name: 'Filters' })
        .getByRole('link', { name: /^Grade A/u });
      await evidence.click();
      await expect.poll(() => new URL(page.url()).searchParams.get('evidencia')).toBe('A');
      await field.press('Enter');
      await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(item.name);
      await expect.poll(() => new URL(page.url()).searchParams.get('evidencia')).toBe('A');
      await expect(field).toHaveValue(item.name);
      await field.fill(draft);
      await evidence.click();
      await expect.poll(() => new URL(page.url()).searchParams.get('evidencia')).toBeNull();
      await expect(field).toHaveValue(draft);
      expect(new URL(page.url()).searchParams.get('q')).toBe(item.name);
      const client = await db();
      try {
        const stored = await client.query<{ type: string; lifecycle: string }>('SELECT type, lifecycle FROM products WHERE slug = $1', [item.slug]);
        expect(stored.rows).toEqual([{ type, lifecycle: 'published' }]);
      } finally {
        await client.end();
      }
    }, Promise.resolve());
    // A different catalog is a new document, including when its committed query is identical.
    await page.goto(`${site}/en/supplements?q=${encodeURIComponent(query)}`);
    const previous = page.getByRole('complementary', { name: 'Filters' })
      .getByRole('search').getByRole('textbox', { name: 'Search', exact: true });
    await expect(previous).toHaveValue(query);
    await previous.fill('Unsent previous catalog');
    expect(new URL(page.url()).searchParams.get('q')).toBe(query);
    await page.goto(`${site}/en/steroids?q=${encodeURIComponent(query)}`);
    await expect(page.getByRole('complementary', { name: 'Filters' }).getByRole('search').getByRole('textbox', { name: 'Search', exact: true })).toHaveValue(query);
    const native = await browser.newContext({ javaScriptEnabled: false });
    try {
      const plain = await native.newPage();
      const opened = await plain.goto(`${site}/en/supplements`);
      expect(opened?.status()).toBe(200);
      const form = plain.getByRole('complementary', { name: 'Filters' }).getByRole('search');
      await expect(form).toHaveAttribute('action', '/en/supplements');
      await form.getByRole('textbox', { name: 'Search', exact: true }).fill(query);
      await form.getByRole('textbox', { name: 'Search', exact: true }).press('Enter');
      await expect.poll(() => new URL(plain.url()).searchParams.get('q')).toBe(query);
      expect(new URL(plain.url()).pathname).toBe('/en/supplements');
    } finally {
      await native.close();
    }
  } finally {
    await Promise.all(fixtures.map((item) => item.archive()));
  }
});
