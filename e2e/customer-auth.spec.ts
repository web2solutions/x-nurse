import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  api, confirmationLink, expectNoSensitiveClientStorage, googlePerson,
} from './support';
import { ports } from './origins';

// S1 (XNU-79): a customer signs up, confirms from the real e-mail in Mailpit, signs in, keeps
// the session across a reload through the HttpOnly renewal cookie, and signs out. Real screen,
// real API, real Postgres. Google ID-token checks use the test-process stub of decision 0038.

test('AC-027.1 a breached password is refused on the real sign-up screen', async ({ page, request }) => {
  // 'qwerty123456' has 12 characters: the browser length check passes, so the refusal comes
  // from the offline breached list behind the real API (002/FR-027).
  const email = `e2e-${randomUUID()}@example.test`;
  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('qwerty123456');
  // 002/FR-027: the form shows a strength indicator while the person types.
  await expect(page.getByText('Força da senha: Boa')).toBeVisible();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('alert')).toContainText('Esta senha é muito comum');

  // The refusal created no account and sent no confirmation mail.
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
  const { messages } = await search.json() as { messages: unknown[] };
  expect(messages).toHaveLength(0);
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('qwerty123456');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
});

test('a customer signs up, confirms by e-mail, signs in, stays signed in, and signs out', async ({ page, request }) => {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  await page.goto('/hoje');
  await expect(page).toHaveURL(/\/entrar$/u);

  // 009/FR-009, AC-009.2: decorative artwork must not imply real adherence or doses.
  await expect(page.getByText('94%', { exact: true })).toHaveCount(0);
  await expect(page.getByText('DOSES DE HOJE', { exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Criar conta grátis' }).click();
  // React Router commits the address before swapping the page; the heading wait pins the new
  // form to the DOM. Waiting on the URL alone lets the fills land on the still-mounted
  // /entrar fields, which are then unmounted and the submit dies on HTML5 validation.
  await expect(page).toHaveURL(/\/criar-conta$/u);
  await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible();
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('Confirme seu e-mail');

  const link = await confirmationLink(request, email);
  await page.goto(link);
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await expect(page).toHaveURL(/\/confirmar$/u);

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mas longa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');

  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

  const cookies = await page.context().cookies();
  const renewal = cookies.find((cookie) => cookie.name === '__Host-xn_renew');
  expect(renewal).toMatchObject({ httpOnly: true, secure: true, sameSite: 'None' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('xn_renew');
  await expectNoSensitiveClientStorage(page);

  await page.reload();
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await page.goto('/hoje');
  await expect(page).toHaveURL(/\/entrar$/u);
});

test('AC-001.2 a person signs in with Google on the real screen', async ({ page, request }) => {
  const email = `e2e-google-${randomUUID()}@example.test`;
  const subject = `google-${randomUUID()}`;
  const stub = `http://127.0.0.1:${ports.googleStub}`;
  const configured = await request.post(`${stub}/identity`, {
    data: { email, subject },
  });
  expect(configured.status()).toBe(204);

  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);

  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
});

test('AC-001.3 a person creates the account with Google on the sign-up screen and the invite goes with it', async ({ page, request }) => {
  const email = `e2e-google-new-${randomUUID()}@example.test`;
  const code = `e2e-${randomUUID().slice(0, 8)}`;
  const stub = `http://127.0.0.1:${ports.googleStub}`;
  expect((await request.post(`${stub}/identity`, {
    data: { email, subject: `google-${randomUUID()}` },
  })).status()).toBe(204);

  await page.goto(`/criar-conta?ref=${code}`);
  await expect(page.getByTestId('referral-note')).toContainText(code);
  await expect(page.getByText('Ao continuar com o Google, você aceita os termos e a política de privacidade.')).toBeVisible();
  const sent = page.waitForRequest((call) => call.url() === `${api}/v1/app/auth/google` && call.method() === 'POST');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ ref: code });
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
  await page.reload();
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
});

// 001/T-137 (XNU-574): production serves the app with the header of nginx. Google reads the origin
// of the page from the referrer of its button, and it refuses a request that has none.
const appReferrerPolicy = /location \^~ \/app\/ \{[^}]*?add_header Referrer-Policy (\S+) always;/u.exec(
  readFileSync(new URL('../infra/server/files/nginx/x-coach.app.conf', import.meta.url), 'utf8'),
)?.[1];

['/entrar', '/criar-conta?ref=e2e-referrer'].forEach((screen) => {
  const title = `AC-001.3 under the header of production, ${screen} gives Google the origin only`;
  test(title, async ({ page, baseURL }) => {
    expect(appReferrerPolicy).toBeDefined();
    await page.route((url) => url.pathname === new URL(screen, baseURL).pathname, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), 'referrer-policy': appReferrerPolicy! } });
    });
    // A document that the test answers counts as a public one, and the browser then keeps it away
    // from the local stub: the test hands over the script of the stub too.
    await page.route('**/gsi/client', async (route) => { await route.fulfill({ response: await route.fetch() }); });
    const asked = page.waitForRequest((call) => call.url().endsWith('/gsi/client'));
    await page.goto(screen);
    expect(await (await asked).headerValue('referer')).toBe(`${new URL(baseURL!).origin}/`);
    await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  });
});

test('AC-001.3 a page of a protocol link keeps the referrer policy of the server', async ({ page }) => {
  await page.goto('/p/protocolo/e2e-referrer-unknown');
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect(page.locator('meta[name="referrer"]')).toHaveCount(0);
});

test('AC-001.3 only one sign-up goes on while another one waits for the answer', async ({ page }) => {
  const email = `e2e-single-${randomUUID()}@example.test`;
  const posts: string[] = [];
  page.on('request', (call) => {
    if (call.method() === 'POST' && /\/v1\/app\/auth\/(?:google|sign-up)$/u.test(call.url())) {
      posts.push(new URL(call.url()).pathname);
    }
  });
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route(/\/v1\/app\/auth\/(?:google|sign-up)$/u, async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  // Google can still deliver a credential of a window that was already open.
  const deliver = (times: number) => page.evaluate((count) => {
    const { __gis: gis, __e2eGoogleCredential: credential } = window as unknown as {
      __gis: { callback(response: { credential: string }): void }; __e2eGoogleCredential: string;
    };
    Array.from({ length: count }).forEach(() => gis.callback({ credential }));
  }, times);
  const google = page.getByText('Continuar com Google', { exact: true });
  await googlePerson(page, email);

  // The password form waits: the button of Google is inert, and its credential is dropped.
  await page.goto('/criar-conta');
  await expect(google).toBeVisible();
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('uma frase longa e segura');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.locator('[inert]').filter({ has: google })).toHaveCount(1);
  await google.click({ force: true });
  await deliver(2);
  await expect.poll(() => posts).toEqual(['/v1/app/auth/sign-up']);
  answer();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  expect(posts).toEqual(['/v1/app/auth/sign-up']);
});

test('AC-001.3 a repeated Google answer opens the account once', async ({ page }) => {
  const email = `e2e-once-${randomUUID()}@example.test`;
  let posts = 0;
  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/v1/app/auth/google', async (route) => {
    if (route.request().method() === 'POST') {
      posts += 1;
      await held;
    }
    await route.continue();
  });
  await googlePerson(page, email);
  await page.goto('/criar-conta');
  await expect(page.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  // Both answers arrive before React renders again.
  await page.evaluate(() => {
    const { __gis: gis, __e2eGoogleCredential: credential } = window as unknown as {
      __gis: { callback(response: { credential: string }): void }; __e2eGoogleCredential: string;
    };
    gis.callback({ credential });
    gis.callback({ credential });
  });
  await expect(page.getByRole('button', { name: 'Criar conta' })).toBeDisabled();
  await expect.poll(() => posts).toBe(1);
  answer();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);
  expect(posts).toBe(1);
});

test('FR-001 an unconfirmed password account is claimed by Google and the password stops working', async ({ page, request }) => {
  const email = `e2e-claim-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';
  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();

  const refused = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password },
  });
  expect(refused.status()).toBe(403);

  const stub = `http://127.0.0.1:${ports.googleStub}`;
  expect((await request.post(`${stub}/identity`, {
    data: { email, subject: `google-${randomUUID()}` },
  })).status()).toBe(204);
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await expect(page.getByTestId('signed-in-email')).toHaveText(email);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/entrar$/u);
});

test('FR-029 a Google-only session ends the other sessions after a fresh Google confirmation', async ({
  browser, page, request,
}) => {
  const email = `e2e-google-end-${randomUUID()}@example.test`;
  const stub = `http://127.0.0.1:${ports.googleStub}`;
  expect((await request.post(`${stub}/identity`, {
    data: { email, subject: `google-${randomUUID()}` },
  })).status()).toBe(204);
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto('/entrar');
  await otherPage.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(otherPage).toHaveURL(/\/hoje$/u);
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'End all sessions' }).click();
  const dialog = page.getByRole('dialog', { name: 'Confirm password' });
  await expect(dialog.getByRole('button', { name: 'Continuar com Google' })).toBeVisible();
  // 002/T-138. A stale proof for the right account cannot end either session.
  expect((await request.post(`${stub}/identity`, { data: { age: 301 } })).status()).toBe(204);
  await dialog.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await otherPage.reload();
  await expect(otherPage).toHaveURL(/\/hoje$/u);
  expect((await request.post(`${stub}/identity`, { data: { age: 0 } })).status()).toBe(204);
  await dialog.getByRole('button', { name: 'Continuar com Google' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await otherPage.reload();
  await expect(otherPage).toHaveURL(/\/entrar$/u);
  await other.close();
});

test('XNU-42 the real API sends HSTS and a correlation id and guards the cookie routes', async ({ request }) => {
  const health = await request.get(`${api}/v1/health`);
  expect(health.headers()['strict-transport-security']).toBe('max-age=63072000; includeSubDomains');
  expect(health.headers()['x-correlation-id']).toMatch(/^[\w-]{36}$/u);

  // A renewal-cookie request without the double-submit marker dies before any session work.
  const forged = await request.post(`${api}/v1/app/auth/renew`, {
    headers: { 'content-type': 'application/json', cookie: '__Host-xn_renew=forged-token' },
    data: {},
  });
  expect(forged.status()).toBe(403);
  expect(await forged.json()).toEqual({ code: 'csrf_mismatch', fields: [] });
});
