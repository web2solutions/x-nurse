import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { expect, test } from '@playwright/test';
import { expectSecurityAlert } from './support';
import {
  api, db, resetAttempts, withAttemptWindow,
} from './training-support';

// XNU-91, 002/FR-021: after ten failed sign-ins for one account within 15 minutes, the real
// sign-in screen shows the dedicated limit error, and the API refuses before checking the password.

test('FR-021: after ten failed sign-ins the account sees the limit error on the sign-in screen', async ({ page, request }) => {
  test.setTimeout(90_000);
  const email = `e2e-limit-${randomUUID()}@example.test`;

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mas longa');
  const peer = await db();
  const accountIds: string[] = [];
  let cleanup: Promise<PromiseSettledResult<void>[]> = Promise.resolve([]);
  try {
    await withAttemptWindow(async () => {
      await Array.from({ length: 10 }).reduce(async (previous, _, index) => {
        await previous;
        const answer = page.waitForResponse((response) => response.url().endsWith('/v1/app/auth/sign-in'));
        await page.getByRole('button', { name: 'Entrar' }).click();
        const failed = await answer;
        expect(failed.status()).toBe(401);
        const correlationId = failed.headers()['x-correlation-id']!;
        // 002/AC-032.1. Privacy suites can truncate the shared file, so check each response
        // immediately and require multiple matching records for this exact account.
        const line = readFileSync(process.env.API_LOG_FILE!, 'utf8').split('\n')
          .find((entry) => entry.startsWith('{') && entry.includes(correlationId));
        if (line) {
          const event = JSON.parse(line) as { fields: { address: string; accountId: string } };
          expect(event).toEqual({
            correlationId,
            message: index === 9 ? 'failure_burst' : 'sign_in_failed',
            fields: {
              accountId: expect.stringMatching(/^[a-f0-9]{64}$/u),
              address: expect.any(String),
              reference: createHash('sha256').update(correlationId).digest('hex'),
            },
          });
          expect(isIP(event.fields.address)).toBeGreaterThan(0);
          expect(line).not.toContain(email);
          expect(line).not.toContain('senha errada mas longa');
          accountIds.push(event.fields.accountId);
        }
        if (index === 9) {
          await expectSecurityAlert(request, correlationId, 'Tentativas de acesso recusadas');
        }
        await expect(page.getByRole('alert')).toContainText('E-mail ou senha incorretos');
        // 024/T-018: another worker starts its usual cleanup halfway through the window.
        if (index === 4) cleanup = Promise.allSettled([resetAttempts(peer)]);
      }, Promise.resolve());

      expect(accountIds.length).toBeGreaterThan(1);
      expect(new Set(accountIds).size).toBe(1);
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
