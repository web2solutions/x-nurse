import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';

// S1 part 2 (XNU-79, 003/FR-002, T-128): an operator created by the owner tool signs in to the
// backoffice, enrolls the second factor, receives the FR-028 notice, signs out, signs in again
// with a fresh code, and sees a reused code refused. Every attempt lands in audit_events.
// Real screen, real API, real Postgres.

const { backoffice } = origins;
const password = 'operator long password';

/** RFC 6238 code for a base32 secret, as an authenticator app computes it. */
function totp(secret: string, at = new Date()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/gu)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! % 16;
  return String((digest.readUInt32BE(offset) % 0x80000000) % 1_000_000).padStart(6, '0');
}

async function signInWithPassword(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
}

test('an operator enrolls a second factor, signs in with a fresh code, and a reused code is refused', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = `e2e-operator-${randomUUID()}@example.test`;
  execFileSync(process.execPath, new EngineeringProcess().cliArguments('packages/adapters/src/operator-cli.ts'), {
    env: {
      ...process.env, OPERATOR_EMAIL: email, OPERATOR_PASSWORD: password, OPERATOR_ROLES: 'super admin',
    },
    stdio: 'pipe',
  });

  await page.goto(`${backoffice}/painel`);
  await expect(page).toHaveURL(/\/entrar$/u);

  // 009/FR-008 and FR-009: decoration must not claim a live operational status.
  await expect(page.getByText('OPERAÇÃO · TEMPO REAL', { exact: true })).toHaveCount(0);
  await expect(page.getByText('online', { exact: true })).toHaveCount(0);

  await signInWithPassword(page, email);
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();

  await page.getByLabel('Código').fill('000000');
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByRole('alert')).toContainText('Código inválido ou já usado');

  const enrollCode = totp(secret);
  await page.getByLabel('Código').fill(enrollCode);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await expect(page.getByTestId('operator-email')).toHaveText(email);

  // 003/FR-002 and 002/FR-028: enrollment sends a notice with no secret and no sign-in link.
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    const texts = await Promise.all(messages.map(async (message) => {
      const body = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
      return (await body.json() as { Text: string }).Text;
    }));
    return texts.some((text) => text.includes('O segundo fator da sua conta x-nurse foi ativado'));
  }).toBe(true);

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);

  // The enrollment code's step is spent; the next sign-in needs the code of a later step.
  await expect.poll(() => totp(secret), { timeout: 35_000, intervals: [1_000] })
    .not.toBe(enrollCode);
  const code = totp(secret);
  await signInWithPassword(page, email);
  await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
  await page.getByLabel('Código').fill(code);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await expect(page.getByTestId('operator-email')).toHaveText(email);

  // The operator token lives only in memory: a reload ends the screen session.
  await page.reload();
  await expect(page).toHaveURL(/\/entrar$/u);

  await signInWithPassword(page, email);
  await page.getByLabel('Código').fill(code);
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page.getByRole('alert')).toContainText('Código inválido ou já usado');

  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    // The auth trail only: read actions (dashboard:read, audit:read-all) also land in
    // audit_events since XNU-94 and interleave with the sign-in events.
    const { rows } = await owner.query<{ action: string; result: string }>(
      `SELECT a.action, a.result FROM audit_events a JOIN operators o ON o.id::text = a.operator_id::text
       WHERE o.email = $1 AND a.action LIKE 'operator\\_%' ESCAPE '\\' ORDER BY a.occurred_at`,
      [email],
    );
    expect(rows).toEqual([
      { action: 'operator_sign_in', result: 'rejected' },
      { action: 'operator_second_factor_enrolled', result: 'allowed' },
      { action: 'operator_sign_in', result: 'allowed' },
      { action: 'operator_sign_out', result: 'allowed' },
      { action: 'operator_sign_in', result: 'allowed' },
      { action: 'operator_sign_in', result: 'rejected' },
    ]);
  } finally {
    await owner.end();
  }
});
