import { expect, test } from '@playwright/test';
import { origins } from './origins';
import {
  api, bearer, db, memberToken, newEmail, resetAttempts, signUpMember,
} from './nutrition-support';
import { memberPassword } from './training-support';

// 032: English and Portuguese on the customer area and the public site.
// Real screen, real API, real Postgres.

const { site } = origins;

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

test('AC-004.1 AC-006.1 the site switch keeps the catalog page and declares the alternate', async ({ page }) => {
  await page.goto(`${site}/pt/peptides`);
  await expect(page.getByTestId('language-selector')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  await page.getByTestId('language-selector').getByRole('link', { name: 'EN' }).click();
  await expect(page).toHaveURL(/\/en\/peptides/u);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/peptides$/u);
  await expect(page.locator('link[rel="alternate"][hreflang="pt"]')).toHaveAttribute('href', /\/pt\/peptides$/u);
});

test('AC-005.1 a first visit follows the browser language and falls back to English', async ({ browser }) => {
  const portuguese = await browser.newContext({ locale: 'pt-BR' });
  const other = await browser.newContext({ locale: 'fr-FR' });
  try {
    const ptPage = await portuguese.newPage();
    await ptPage.goto(`${site}/`);
    await expect(ptPage).toHaveURL(/\/pt\/?$/u);
    const enPage = await other.newPage();
    await enPage.goto(`${site}/`);
    await expect(enPage).toHaveURL(/\/en\/?$/u);
    const cookies = await enPage.context().cookies();
    expect(cookies.some((cookie) => /lang|locale|language/iu.test(cookie.name))).toBe(false);
  } finally {
    await portuguese.close();
    await other.close();
  }
});
