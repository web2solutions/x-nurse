import { expect, test } from '@playwright/test';
import { origins, ptSite } from './origins';

// XNU-53 (005/FR-013, FR-014, FR-015, FR-018): the site serves the about page, the affiliate
// landing, and keeps protocol links and affiliate landings out of the page list and of the
// crawlers' reach. Real screens, real API, real Postgres.

const { site } = origins;

test('FR-015 the about page renders what the site and the app offer', async ({ page }) => {
  await page.goto(`${ptSite(site, '/sobre')}`);
  await expect(page.getByRole('heading', { name: 'O que é o X-Coach' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Catálogos abertos' })).toBeVisible();
  await expect(page.locator('#conteudo').getByRole('link', { name: 'Criar conta grátis' })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/pt\/about$/u);
});

test('FR-014 AC-014.1 the affiliate landing leads to sign-up carrying the code', async ({ page }) => {
  await page.goto(ptSite(site, '/convite/parceiro-x'));
  await expect(page).toHaveURL(/\/criar-conta\?ref=parceiro-x&via=convite$/u);
  await expect(page.getByTestId('referral-note')).toContainText('parceiro-x');
});

test('FR-018 protocol links and affiliate landings stay out of the page list and of crawlers', async ({ request }) => {
  const sitemap = await request.get(`${site}/sitemap.xml`);
  expect(sitemap.ok()).toBeTruthy();
  const body = await sitemap.text();
  expect(body).toContain('/pt/about');
  expect(body).not.toContain('/p/protocolo');
  expect(body).not.toContain('/convite');

  const robots = await request.get(`${site}/robots.txt`);
  const policy = await robots.text();
  expect(policy).toContain('Disallow: /p');
  expect(policy).toContain('Disallow: /convite');
});
