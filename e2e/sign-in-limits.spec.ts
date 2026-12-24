import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
  api, db, resetAttempts, withAttemptWindow,
} from './training-support';

// XNU-91, 002/FR-021: after ten failed sign-ins for one account within 15 minutes, the real
// sign-in screen shows the dedicated limit error, and the API refuses before checking the password.

test('FR-021: after ten failed sign-ins the account sees the limit error on the sign-in screen', async ({ page }) => {
  test.setTimeout(90_000);
  const email = `e2e-limit-${randomUUID()}@example.test`;

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mas longa');
  const peer = await db();
  let cleanup: Promise<PromiseSettledResult<void>[]> = Promise.resolve([]);
  try {
    await withAttemptWindow(async () => {
      await Array.from({ length: 10 }).reduce(async (previous, _, index) => {
        await previous;
        const answer = page.waitForResponse((response) => response.url().endsWith('/v1/app/auth/sign-in'));
        await page.getByRole('button', { name: 'Entrar' }).click();
        expect((await answer).status()).toBe(401);
        await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
        // 024/T-018: another worker starts its usual cleanup halfway through the window.
        if (index === 4) cleanup = Promise.allSettled([resetAttempts(peer)]);
      }, Promise.resolve());

      const limited = page.waitForResponse((response) => response.url().endsWith('/v1/app/auth/sign-in'));
      await page.getByRole('button', { name: 'Entrar' }).click();
      expect((await limited).status()).toBe(429);
      await expect(page.getByRole('alert')).toContainText('Muitas tentativas. Aguarde 15 minutos');
    });
    expect(await cleanup).toEqual([{ status: 'fulfilled', value: undefined }]);
  } finally {
    await peer.end();
  }
});

test('AC-021.2: clients behind one proxy have their own limit, and an undeclared header is ignored', async ({ request }) => {
  test.setTimeout(120_000);
  // The playwright config declares this header to the API, as a proxy would set it.
  const attempt = (headers: Record<string, string>) => request.post(`${api}/v1/app/auth/sign-in`, {
    headers, data: { email: `e2e-address-${randomUUID()}@example.test`, password: 'senha errada mas longa' },
  });
  const first = { 'x-e2e-client-address': '203.0.113.10' };
  await withAttemptWindow(async () => {
    // Customer sign-in allows 100 attempts per address in 15 minutes.
    await Array.from({ length: 10 }).reduce(async (previous) => {
      await previous;
      const answers = await Promise.all(Array.from({ length: 10 }, () => attempt(first)));
      expect(answers.map((answer) => answer.status())).toEqual(Array(10).fill(401));
    }, Promise.resolve());
    expect((await attempt(first)).status()).toBe(429);
    expect((await attempt({ ...first, 'x-forwarded-for': '198.51.100.7' })).status()).toBe(429);
    expect((await attempt({ 'x-e2e-client-address': '203.0.113.11' })).status()).toBe(401);
  });
});
