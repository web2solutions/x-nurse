import { expect, test } from '@playwright/test';
import { signUpCustomer } from './support';

// 009/FR-003, FR-008 (XNU-87): the rich-layout wave for the customer web app.
// Pending routes show a badge and a designed coming-soon page; unknown URLs get a real
// 404; the topbar names the screen; empty lists render designed empty
// states; the locale is pt-BR end to end. After the schedule/inventory APIs landed,
// the lists are the real ones: a fresh account sees the empty states derived from the
// API responses. Everything runs against the real screen, real API, and real Postgres,
// on the ports of e2e/origins.ts (E2E_PORT_OFFSET moves the whole stack).

test('desktop: pending routes, real 404, topbar title, locale, and empty states', async ({ page, request }) => {
  test.setTimeout(90_000);
  await signUpCustomer(page, request);

  // The topbar names the screen; group context stays out until the real group API (XNU-56).
  await expect(page.getByTestId('topbar-title')).toHaveText('Hoje');
  await expect(page.getByTestId('topbar-context')).toHaveCount(0);

  // A fresh account has no doses; the designed empty state comes from the real API list.
  await expect(page.getByTestId('empty-doses')).toBeVisible();
  await expect(page.getByTestId('empty-doses')).toContainText('Nenhuma dose hoje');

  // Pending nav items announce themselves and lead to a designed coming-soon page.
  const sidebar = page.getByRole('navigation', { name: 'Principal' });
  const pending = sidebar.getByRole('link', { name: /Protocolos/u });
  await expect(pending).toHaveAttribute('aria-disabled', 'true');
  await expect(pending).toContainText(/em breve/iu);
  // aria-disabled links are not actionable for Playwright; the destination is what matters.
  await page.goto('/protocolos');
  await expect(page).toHaveURL(/\/protocolos$/u);
  await expect(page.getByTestId('coming-soon')).toBeVisible();
  await expect(page.getByTestId('coming-soon')).toContainText('Em breve');
  await expect(page.getByTestId('coming-soon')).not.toContainText('POC');
  await expect(page.getByTestId('topbar-title')).toHaveText('Protocolos');
  await page.getByRole('link', { name: 'Voltar para Hoje' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);

  // An unknown URL is a real 404, distinct from a coming-soon page.
  await page.goto('/rota-inexistente');
  await expect(page.getByTestId('not-found')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await expect(page.getByTestId('coming-soon')).toHaveCount(0);

  // Real empty states on the API-backed lists of a fresh account. The call to action
  // stays in the page header, so the empty state keeps a single voice.
  await page.goto('/estoque');
  await expect(page.getByTestId('empty-inventory')).toBeVisible();
  await expect(page.getByTestId('empty-inventory')).toContainText('Nenhum item');

  await page.goto('/agenda');
  await expect(page.getByTestId('empty-protocols')).toBeVisible();
  await expect(page.getByTestId('empty-protocols')).toContainText('Nenhum protocolo');
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  await expect(page.getByRole('dialog')).toContainText('Novo protocolo');
});

test('mobile: header carries the brand, and the bottom bar prioritizes Protocolos', async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await signUpCustomer(page, request);

  // Brand mark plus screen title in the mobile header.
  const header = page.locator('header');
  await expect(header.getByText('x-nurse')).toBeVisible();
  await expect(header.getByTestId('topbar-title')).toHaveText('Hoje');

  // Bottom bar: Protocolos in, Configurações out.
  const bar = page.getByRole('navigation', { name: 'Atalhos' });
  await expect(bar.getByRole('link', { name: 'Protocolos' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Configurações' })).toHaveCount(0);

  // The coming-soon page works on the narrow viewport as well.
  await page.goto('/protocolos');
  await expect(page.getByTestId('coming-soon')).toBeVisible();
});
