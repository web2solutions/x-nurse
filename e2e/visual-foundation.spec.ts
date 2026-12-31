import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

// 009/AC-001.1 and 009/AC-002.1: the shared primary control on the real customer screen.
// 009/FR-008: a refused sign-in is the API's 401 and stays on the form.
test('the shared primary action uses the approved blue and a refused sign-in stays', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const health = page.waitForResponse((response) => response.url().endsWith('/v1/health'));
  await page.goto('/entrar');
  const response = await health;
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ database: 'ok' });
  await expect(page.getByTestId('system-status')).toHaveText('Servidor e banco de dados conectados');

  const action = page.getByRole('button', { name: 'Entrar', exact: true });
  await expect(action).toBeVisible();
  await expect(action).toHaveCSS('background-color', 'rgb(66, 101, 249)');
  await expect(action).toHaveCSS('color', 'rgb(255, 255, 255)');
  await action.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(action).toBeFocused();
  await expect(action).toHaveCSS('outline-style', 'solid');
  await action.hover();
  await expect(action).toHaveCSS('background-color', 'rgb(46, 76, 219)');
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

  const email = `refused-${randomUUID()}@example.test`;
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('frase-longa-de-teste');
  const refused = page.waitForResponse((answer) => answer.url().endsWith('/v1/app/auth/sign-in') && answer.request().method() === 'POST');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  expect((await refused).status()).toBe(401);
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos.');
  await expect(page.getByText('ainda não guarda a sessão')).toHaveCount(0);
  await expect(page.getByText('O servidor não abriu uma sessão.')).toHaveCount(0);
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole('heading', { name: 'Bom dia, Ana' })).toHaveCount(0);
});

// 009/AC-003.1: the same action keeps the same label and the same button treatment.
test('Mostrar senha looks the same on sign-in and sign-up', async ({ page }) => {
  await page.goto('/entrar');
  await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  const signIn = page.getByRole('button', { name: 'Mostrar senha' });
  const signInStyle = await signIn.evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, color: style.color };
  });
  await page.goto('/criar-conta');
  // 001/AC-001.3: both screens offer Google.
  await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  const signUp = page.getByRole('button', { name: 'Mostrar senha' });
  await expect(signUp).toBeVisible();
  await expect(signUp).toHaveCSS('background-color', signInStyle.background);
  await expect(signUp).toHaveCSS('color', signInStyle.color);
  const password = page.getByLabel('Senha', { exact: true });
  const describedBy = await password.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(/De 12 a 128 caracteres/);
});

const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';

async function confirmationLink(request: APIRequestContext, email: string): Promise<string> {
  let link = '';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    if (messages.length === 0) {
      return '';
    }
    const message = await request.get(`${mailpit}/api/v1/message/${messages[0]!.ID}`);
    const { Text } = await message.json() as { Text: string };
    link = /https?:\/\/\S+\/confirmar#[\w-]+/u.exec(Text)?.[0] ?? '';
    return link;
  }, { timeout: 15_000 }).not.toBe('');
  return link;
}

// 009/FR-008: a real sign-in keeps the session, and the mobile menu traps focus.
test('a confirmed sign-in keeps the session and the mobile menu traps focus', async ({ page, request }) => {
  test.setTimeout(60_000);
  const email = `session-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();

  const link = await confirmationLink(request, email);
  await page.goto(link);
  await expect(page.getByText('E-mail confirmado')).toBeVisible();

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mas longa');
  const refused = page.waitForResponse((answer) => answer.url().endsWith('/v1/app/auth/sign-in') && answer.request().method() === 'POST');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  expect((await refused).status()).toBe(401);
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos.');
  await expect(page).toHaveURL(/\/entrar$/);

  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/hoje$/);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
  await page.reload();
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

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
});
