import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';
import { createOperator } from './support';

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

async function signInWithPassword(page: Page, email: string, enrollFactor = false) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  if (enrollFactor) {
    const optIn = page.getByRole('checkbox', { name: 'Ativar o segundo fator neste acesso' });
    await expect(optIn).not.toBeChecked();
    await optIn.check();
  }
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

  // A reload renews the session from the HttpOnly cookie (003/FR-033, AC-033.1).
  await page.reload();
  await expect(page).toHaveURL(/\/painel$/u);
  await expect(page.getByTestId('operator-email')).toHaveText(email);
  expect(await page.evaluate(() => document.cookie)).not.toContain('__Host-xn_op_renew');

  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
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
      { action: 'operator_sign_out', result: 'allowed' },
      { action: 'operator_sign_in', result: 'rejected' },
    ]);
  } finally {
    await owner.end();
  }
});

test('XNU-235 optional removal requires fresh proof, keeps the actor and revokes the other device', async ({
  page, request,
}) => {
  test.setTimeout(100_000);
  const { api } = origins;
  const email = createOperator('support');
  const setup = await request.post(`${api}/v1/admin/auth/sign-in`, { data: { email, password } });
  const { secret, ticket } = await setup.json() as { secret: string; ticket: string };
  // 002/T-108, FR-005. Only one confirmation may consume this ticket.
  const data = { ticket, code: totp(secret) };
  const confirm = () => request.post(`${api}/v1/admin/auth/enroll`, { data });
  const results = await Promise.all([confirm(), confirm()]);
  expect(results.map((response) => response.status()).sort()).toEqual([200, 401]);
  const enrolled = results.find((response) => response.ok())!;
  const { token } = await enrolled.json() as { token: string };
  const headers = { authorization: `Bearer ${token}` };
  const endpoint = `${api}/v1/admin/auth/remove-factor`;
  const proof = { email, password, code: totp(secret, new Date(Date.now() + 30_000)) };
  const forbidden = await request.post(endpoint, { headers, data: proof });
  expect(forbidden.status()).toBe(403);
  // 002/T-141. The denial identifies the authenticated operator without recording the credential.
  const correlation = forbidden.headers()['x-correlation-id']!;
  const denial = readFileSync(process.env.API_LOG_FILE!, 'utf8').split('\n')
    .find((line) => line.startsWith('{') && line.includes(correlation));
  expect(JSON.parse(denial ?? '{}')).toMatchObject({
    correlationId: correlation,
    message: 'access_denied',
    fields: { accountId: expect.stringMatching(/^[a-f0-9]{64}$/u) },
  });
  expect(denial).not.toContain(email);
  expect(denial).not.toContain(token);
  expect((await request.post(endpoint, { data: proof })).status()).toBe(401);
  expect((await request.post(endpoint, { headers, data: {} })).status()).toBe(400);

  // A former support operator now edits the catalog, keeping their enrolled factor.
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query("UPDATE operators SET roles = ARRAY['catalog editor'] WHERE email = $1", [email]);
    await signInWithPassword(page, email);
    const used = totp(secret, new Date(Date.now() + 30_000));
    await page.getByLabel('Código').fill(used);
    const signedIn = page.waitForResponse((response) => (
      response.url().endsWith('/v1/admin/auth/sign-in') && response.request().method() === 'POST'
    ));
    await page.getByRole('button', { name: 'Verificar' }).click();
    const actor = await (await signedIn).json() as { token: string };
    await expect(page.getByTestId('operator-email')).toHaveText(email);
    const open = page.getByRole('button', { name: 'Remover segundo fator' });
    await open.click();
    const dialog = page.getByRole('dialog');
    const submit = dialog.getByRole('button', { name: 'Confirmar remoção' });
    await dialog.getByLabel('Senha atual').fill(password);
    await dialog.getByLabel('Código do autenticador').fill(used);
    await dialog.getByLabel(/Digite para confirmar/u).fill('other@example.test');
    await expect(submit).toBeDisabled();
    await dialog.getByLabel(/Digite para confirmar/u).fill(email);
    await submit.click();
    await expect(dialog.getByRole('alert')).toBeVisible();
    const me = () => request.get(`${api}/v1/admin/me`, { headers });
    expect((await me()).status()).toBe(200);
    await expect.poll(() => totp(secret, new Date(Date.now() + 30_000)), {
      timeout: 35_000, intervals: [1000],
    }).not.toBe(used);
    await dialog.getByLabel('Senha atual').fill(password);
    await dialog.getByLabel('Código do autenticador').fill(totp(secret, new Date(Date.now() + 30_000)));
    await dialog.getByLabel(/Digite para confirmar/u).fill(email);
    await submit.click();
    await expect(page.getByText('Segundo fator removido. As outras sessões foram encerradas.')).toBeVisible();
    await expect(open).toHaveCount(0);
    expect((await me()).status()).toBe(401);
    await page.getByRole('link', { name: 'Peptídeos' }).first().click();
    await expect(page.getByTestId('operator-email')).toHaveText(email);
    const { rows } = await owner.query(
      `SELECT a.result FROM audit_events a JOIN operators o ON o.id::text = a.operator_id::text
         WHERE o.email = $1 AND a.action = 'operator_second_factor_removed' ORDER BY a.occurred_at`,
      [email],
    );
    expect(rows.map((row) => row.result)).toEqual(['rejected', 'rejected', 'allowed']);
    const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string; Subject: string }[] };
    const notice = messages.find((message) => message.Subject === 'Segundo fator removido');
    if (!notice) throw new Error('missing removal notice');
    const body = await request.get(`${mailpit}/api/v1/message/${notice.ID}`);
    const { Text } = await body.json() as { Text: string };
    expect(Text).not.toContain(secret);
    expect(Text).not.toContain(password);
    expect(Text).not.toMatch(/https?:/u);

    // AC-005.3. A promotion cannot upgrade the surviving password-only session.
    const current = () => request.get(`${api}/v1/admin/me`, {
      headers: { authorization: `Bearer ${actor.token}` },
    });
    expect((await current()).status()).toBe(200);
    await owner.query("UPDATE operators SET roles = ARRAY['support'] WHERE email = $1", [email]);
    expect((await current()).status()).toBe(401);
    await owner.query("UPDATE operators SET roles = ARRAY['catalog editor'] WHERE email = $1", [email]);
    expect((await current()).status()).toBe(401);
    // The server has ended this session. Background reads may already have opened /entrar.
    await signInWithPassword(page, email);
    await expect(page.getByTestId('operator-email')).toHaveText(email);

    // AC-005.2. After removal an editor can opt back in and must use the new factor.
    await page.getByRole('button', { name: 'Sair' }).click();
    await signInWithPassword(page, email, true);
    await expect(page.getByTestId('totp-qr')).toBeVisible();
    const replacement = (await page.getByTestId('totp-secret').innerText()).trim();
    expect(replacement).not.toBe(secret);
    await page.getByLabel('Código').fill(totp(replacement));
    await page.getByRole('button', { name: 'Verificar' }).click();
    await expect(open).toBeVisible();
    await page.getByRole('button', { name: 'Sair' }).click();
    await signInWithPassword(page, email, true);
    await expect(page.getByLabel('Código')).toBeVisible();
    await expect(page.getByTestId('totp-secret')).toHaveCount(0);
  } finally {
    await owner.end();
  }
});
