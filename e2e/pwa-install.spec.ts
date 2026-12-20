import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 001/FR-043, AC-043.1: the customer app is installable, the shell worker caches no API
// response, and the same account sees the same inventory on a phone and on a desktop.

test('the customer app is installable and keeps one inventory on phone and desktop', async ({
  request, browser,
}) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const phone = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const desktop = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const phonePage = await phone.newPage();
  const desktopPage = await desktop.newPage();
  try {
    const email = await signUpCustomer(phonePage, request);

    const manifestHref = await phonePage.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref).toBeTruthy();
    const manifest = await phonePage.request.get(new URL(manifestHref ?? '', phonePage.url()).toString());
    expect(manifest.ok()).toBe(true);
    expect(await manifest.json()).toMatchObject({
      name: 'x-nurse',
      display: 'standalone',
      start_url: '/',
    });

    await expect.poll(async () => phonePage.evaluate(
      async () => (await navigator.serviceWorker.getRegistrations()).length,
    )).toBeGreaterThan(0);

    await phonePage.getByRole('link', { name: 'Estoque' }).first().click();
    await phonePage.getByRole('button', { name: 'Adicionar item' }).click();
    await choose(phonePage.getByLabel('Produto'), { label: product.name });
    await choose(phonePage.getByLabel('Forma'), 'liquid');
    await phonePage.getByLabel('Concentração (mg/ml)').fill('2,5');
    await phonePage.getByLabel('Volume (ml)').fill('4');
    await phonePage.getByLabel('Lote').fill('L-PHONE');
    await choose(phonePage.getByLabel('Protocolo'), 'ad-hoc');
    await phonePage.getByRole('button', { name: 'Salvar item' }).click();
    await expect(phonePage.getByRole('status')).toHaveText('Item adicionado ao estoque.');

    const cached = await phonePage.evaluate(async () => {
      const names = await caches.keys();
      return (await Promise.all(names.map(async (name) => {
        const cache = await caches.open(name);
        return (await cache.keys()).map((entry) => entry.url);
      }))).flat();
    });
    expect(cached.some((url) => url.includes('/v1/'))).toBe(false);

    await desktopPage.goto('/entrar');
    await desktopPage.getByLabel('E-mail').fill(email);
    await desktopPage.getByLabel('Senha', { exact: true }).fill('uma frase longa e segura');
    await desktopPage.getByRole('button', { name: 'Entrar' }).click();
    await expect(desktopPage).toHaveURL(/\/hoje$/u);
    await desktopPage.getByRole('link', { name: 'Estoque' }).first().click();
    await expect(desktopPage.getByTestId('inventory-row').filter({ hasText: product.name })).toBeVisible();
    await expect(desktopPage.getByText('L-PHONE')).toBeVisible();
  } finally {
    await phone.close();
    await desktop.close();
  }
});
