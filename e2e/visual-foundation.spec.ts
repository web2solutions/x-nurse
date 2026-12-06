import { expect, test } from '@playwright/test';

// 009/AC-001.1 and 009/AC-002.1: exercise the shared primary control on a real API-backed screen.
test('the shared primary action uses the approved blue on the real customer screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const health = page.waitForResponse((response) => response.url().endsWith('/v1/health'));
  await page.goto('/entrar');
  const response = await health;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ database: 'ok' });
  await expect(page.getByTestId('system-status')).toHaveText('Servidor e banco de dados conectados');

  const action = page.getByRole('button', { name: 'Entrar', exact: true });
  await expect(action).toBeVisible();
  await expect(action).toHaveCSS('background-color', 'rgb(96, 165, 250)');
  await expect(action).toHaveCSS('color', 'rgb(4, 17, 26)');
  await action.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(action).toBeFocused();
  await expect(action).toHaveCSS('outline-style', 'solid');
  await action.hover();
  await expect(action).toHaveCSS('background-color', 'rgb(69, 148, 255)');
  const contrast = await action.evaluate((element) => {
    const style = getComputedStyle(element);
    const luminance = (color: string) => {
      const channels = color.match(/\d+/g)?.slice(0, 3).map(Number) ?? [];
      return channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
    };
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);

  const email = page.getByLabel('E-mail');
  await email.fill('ada@example.com');
  await expect(email).toHaveValue('ada@example.com');
  await page.getByRole('textbox', { name: 'Senha' }).fill('frase-longa-de-teste');
  const refused = page.waitForResponse((answer) => answer.url().endsWith('/v1/app/auth/sign-in'));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  expect((await refused).status()).toBe(404);
  await expect(page.getByRole('alert')).toContainText('O servidor não abriu uma sessão.');
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole('heading', { name: 'Bom dia, Ana' })).toHaveCount(0);
});

// 009/AC-003.1: the same action keeps the same label and the same button treatment.
test('Continuar com Google looks the same on sign-in and sign-up', async ({ page }) => {
  await page.goto('/entrar');
  const signIn = page.getByRole('button', { name: 'Continuar com Google' });
  const signInStyle = await signIn.evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, color: style.color };
  });
  await page.goto('/criar-conta');
  const signUp = page.getByRole('button', { name: 'Continuar com Google' });
  await expect(signUp).toBeVisible();
  await expect(signUp).toHaveCSS('background-color', signInStyle.background);
  await expect(signUp).toHaveCSS('color', signInStyle.color);
  const password = page.getByRole('textbox', { name: 'Senha' });
  const describedBy = await password.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(/Mínimo de 12 caracteres/);
});

// 009/FR-008: the mobile menu traps focus and does not report a sent recovery mail.
test('the mobile menu traps focus and recovery does not claim a sent link', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/protocolos');
  await page.getByRole('button', { name: 'Abrir menu' }).click();
  const dialog = page.getByRole('dialog', { name: 'Menu' });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  const inside = await page.evaluate(() => {
    const menu = document.querySelector('[role="dialog"]');
    return menu?.contains(document.activeElement) ?? false;
  });
  expect(inside).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Abrir menu' })).toBeFocused();
  await expect(dialog).toHaveCount(0);

  await page.goto('/recuperar');
  await page.getByLabel('E-mail').fill('ada@example.com');
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('alert')).toContainText('Não enviamos o link.');
  await expect(page.getByText('Verifique seu e-mail')).toHaveCount(0);
});
