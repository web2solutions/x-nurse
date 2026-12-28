import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import SmtpSink from '../tools/e2e/src/smtp-sink';
import { origins, ports } from './origins';

// 035 phase B (XNU-384): what the product needs to run on the owner's server. Real screen, real
// API, real Postgres. The second API of this suite sends mail over SMTP, as production does.

test('035/FR-009 an account is confirmed with a message sent over SMTP', async ({ page }) => {
  const queue = await SmtpSink.open({ port: ports.smtpSink });
  try {
    await page.route(`${origins.api}/v1/app/auth/**`, async (route) => {
      const { pathname, search } = new URL(route.request().url());
      await route.fulfill({
        response: await route.fetch({ url: `${origins.apiWithoutMealReader}${pathname}${search}` }),
      });
    });
    const email = `e2e-${randomUUID()}@example.test`;
    const password = 'uma frase longa e segura';
    await page.goto('/criar-conta');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page.getByText('Verifique seu e-mail')).toBeVisible();

    await expect.poll(() => queue.messages.length).toBe(1);
    const [message] = queue.messages;
    expect(message).toMatchObject({ from: 'no-reply@x-nurse.test', to: [email] });
    // Quoted-printable breaks long lines with a final "=" and writes "=" as "=3D".
    const text = message!.data.replace(/=\n/gu, '').replace(/=3D/gu, '=');
    const link = /https?:\/\/\S+\/confirmar#[\w-]+/u.exec(text)?.[0] ?? '';
    expect(link).toContain(origins.web);

    await page.goto(link);
    await expect(page.getByText('E-mail confirmado')).toBeVisible();
    await page.goto('/entrar');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).not.toHaveURL(/\/entrar/u);
  } finally {
    await queue.close();
  }
});

test('035/FR-001 the site forwards browser calls to the API of its settings', async ({ request }) => {
  const [direct, forwarded] = await Promise.all([
    request.get(`${origins.api}/v1/public/legal`),
    request.get(`${origins.site}/v1/public/legal`),
  ]);
  expect(direct.ok()).toBe(true);
  expect(forwarded.status()).toBe(direct.status());
  expect(await forwarded.json()).toEqual(await direct.json());
});

test('035/FR-001, 032/FR-004 the site answers the pages of a language as nginx asks for them', async ({ request }) => {
  const headers = { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'x-coach.app' };
  await Promise.all(['/en/calculators', '/pt/calculators'].map(async (path) => {
    const answer = await request.get(`${origins.site}${path}`, { headers });
    expect(answer.status(), path).toBe(200);
    expect(await answer.text()).toContain(`<html lang="${path.startsWith('/en') ? 'en' : 'pt-BR'}"`);
  }));
  const moved = await request.get(`${origins.site}/peptideos?q=a`, {
    headers: { ...headers, 'accept-language': 'pt-BR' }, maxRedirects: 0,
  });
  expect(moved.status()).toBe(307);
  expect(moved.headers().location).toBe('/pt/peptides?q=a');
});

test('035/FR-009 the links of account messages lead from the site to the app', async ({ request }) => {
  const paths = [
    '/confirmar', '/confirmar-email', '/confirmar-exclusao', '/recuperar-senha', '/profissional/senha',
  ];
  await Promise.all(paths.map(async (path) => {
    const answer = await request.get(`${origins.site}${path}`, { maxRedirects: 0 });
    expect(answer.status()).toBe(307);
    expect(answer.headers().location).toBe(`/app${path}`);
  }));
});
