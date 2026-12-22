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
      name: 'X-Coach',
      short_name: 'X-Coach',
      display: 'standalone',
      start_url: '/',
      scope: '/',
    });
    const pushWorker = await phonePage.request.get(new URL('push-sw.js', phonePage.url()).toString());
    expect(pushWorker.ok()).toBe(true);
    expect(await pushWorker.text()).toContain("new URL('./', self.location.href)");
    expect(await pushWorker.text()).not.toContain('self.registration.scope');

    await expect.poll(async () => phonePage.evaluate(
      async () => (await navigator.serviceWorker.getRegistrations()).length,
    )).toBeGreaterThan(0);
    const shell = await phonePage.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration('/');
      return registration?.active?.scriptURL ?? '';
    });
    expect(['/sw.js', '/dev-sw.js']).toContain(new URL(shell).pathname);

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

test('XNU-267 a root push registration keeps push handling after the shell worker loads', async ({
  page, context,
}) => {
  await page.goto('/entrar');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/push-sw.js');
  });
  await expect.poll(async () => page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.map((registration) => (
      registration.active ? new URL(registration.active.scriptURL).pathname : ''
    ));
  })).toContain('/push-sw.js');
  await page.reload();
  await expect.poll(async () => page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.flatMap((registration) => (
      [registration.active?.scriptURL, registration.waiting?.scriptURL]
        .filter((url): url is string => Boolean(url))
        .map((url) => new URL(url).pathname)
    ));
  })).toEqual(expect.arrayContaining([expect.stringMatching(/^\/(?:dev-)?sw\.js$/u)]));
  // A waiting shell worker while the old client stays open is normal. Close that
  // client first so the upgrade can finish before the next page is controlled.
  await page.close();
  const upgraded = await context.newPage();
  await upgraded.goto('/entrar');
  await expect.poll(async () => upgraded.evaluate(() => (
    navigator.serviceWorker.controller
      ? new URL(navigator.serviceWorker.controller.scriptURL).pathname
      : ''
  ))).toMatch(/^\/(?:dev-)?sw\.js$/u);
  const shell = await upgraded.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const controller = navigator.serviceWorker.controller?.scriptURL ?? '';
    return {
      active: registration?.active ? new URL(registration.active.scriptURL).pathname : '',
      path: controller === '' ? '' : new URL(controller).pathname,
      source: controller === '' ? '' : await (await fetch(controller)).text(),
    };
  });
  expect(['/sw.js', '/dev-sw.js']).toContain(shell.active);
  expect(['/sw.js', '/dev-sw.js']).toContain(shell.path);
  expect(shell.source).toContain('push-sw.js');
  const pushWorker = await upgraded.request.get(new URL('push-sw.js', upgraded.url()).toString());
  expect(pushWorker.ok()).toBe(true);
  expect(await pushWorker.text()).toContain('notificationclick');
  await upgraded.close();
});
