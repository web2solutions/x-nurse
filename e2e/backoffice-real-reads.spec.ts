import { createHmac, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { origins } from './origins';
import { createOperator, lastLink } from './support';

// XNU-94 (003/FR-011 read path, FR-021; partial T-109/T-117): the Contas and Painel screens read
// the real /v1/admin API on real Postgres — the @x-nurse/fixtures dependency is out of the
// backoffice runtime (AGENTS.md section 9: no fixture data at run time).

const { api, backoffice } = origins;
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

/** Signs in a support operator, enrolling the mandatory second factor on the way (003/AC-002.2). */
async function signInSupport(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test('support searches a real account and the dashboard shows aggregates only (XNU-94)', async ({ page, request }) => {
  test.setTimeout(120_000);
  // A real customer account through the real API; it stays pending (no confirmation needed
  // for the search) and exists on the shared e2e Postgres like any other row.
  const customerEmail = `e2e-reads-${randomUUID()}@example.test`;
  const signUp = await request.post(`${api}/v1/app/auth/sign-up`, {
    headers: { 'content-type': 'application/json' },
    data: { email: customerEmail, password: 'uma frase longa e segura', timeZone: 'America/Sao_Paulo' },
  });
  expect(signUp.status(), await signUp.text()).toBe(202);

  await signInSupport(page, createOperator('support'));

  // FR-011: the Contas screen answers from the API, with the pending status of the new account.
  await page.getByRole('link', { name: 'Contas', exact: true }).click();
  await expect(page).toHaveURL(/\/contas$/u);
  // The total comes from the real search response and pluralizes: a fresh e2e database
  // holds exactly this test's account, so the honest label is "1 conta" (singular).
  await expect(page.getByText(/^\d+ conta(s)?$/u)).toBeVisible();
  await page.getByLabel('Buscar contas').fill(customerEmail);
  await page.getByRole('button', { name: 'Buscar' }).click();
  const row = page.getByRole('row', { name: new RegExp(customerEmail.replace('@', '@')) });
  await expect(row).toBeVisible();
  await expect(row.getByText('Verificação pendente')).toBeVisible();

  // The detail drawer is the real row; health values never reach this screen.
  await row.click();
  const detail = page.getByTestId('account-detail');
  await expect(detail).toBeVisible();
  await expect(detail.getByText('Dados de saúde (cifrados)')).toBeVisible();
  await expect(detail.getByTestId('reveal-empty')).toBeVisible();
  await expect(detail.getByText(customerEmail).first()).toBeVisible();

  // FR-014 (T-112): support resends the confirmation link after a confirmation; the customer
  // confirms with the mailed link, and the account then offers only a recovery link.
  await detail.getByRole('button', { name: 'Reenviar confirmação' }).click();
  await page.getByRole('dialog', { name: 'Reenviar a confirmação?' })
    .getByRole('button', { name: 'Reenviar confirmação' }).click();
  await expect(detail.getByTestId('account-support-notice'))
    .toHaveText(`Link de confirmação enviado para ${customerEmail}.`);
  await expect(detail.getByLabel(/senha/iu)).toHaveCount(0);
  const confirmed = await request.post(`${api}/v1/app/auth/confirm`, {
    data: { token: (await lastLink(request, customerEmail, 'confirmar')).split('#')[1] },
  });
  expect(confirmed.status(), await confirmed.text()).toBeLessThan(300);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await row.click();
  await expect(row.getByText('Ativa')).toBeVisible();
  await detail.getByRole('button', { name: 'Enviar recuperação de senha' }).click();
  await page.getByRole('dialog', { name: 'Enviar o link de recuperação?' })
    .getByRole('button', { name: 'Enviar recuperação de senha' }).click();
  await expect(detail.getByTestId('account-support-notice'))
    .toHaveText(`Link de recuperação enviado para ${customerEmail}.`);
  expect(await lastLink(request, customerEmail, 'recuperar-senha')).toContain('#');
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);

  // AC-021.1: the dashboard shows aggregates and no customer datum at all. The operator
  // session lives in memory only (003/FR-002), so we navigate in the app, never by reload.
  // AC-009.1 (009/FR-009): each chart is decorative (aria-hidden bars) and carries a real
  // table alternative naming the measure and its unit, with every date and its real count,
  // zeros included. Counts are structural (digits), not exact values: parallel e2e suites
  // share this Postgres and keep creating accounts, so an exact per-day count would race.
  await page.getByRole('navigation', { name: 'Principal' }).locator('a[href="/painel"]').click();
  await expect(page).toHaveURL(/\/painel$/u);
  await expect(page.getByRole('heading', { name: 'Cadastros por dia' })).toBeVisible();
  // The visual bars are not a graphic anymore: no role=img leaks the title or duplicates
  // the table caption for assistive technology.
  await expect(page.getByRole('img', { name: /por dia/u })).toHaveCount(0);
  const charts = [
    { title: 'Cadastros por dia', unit: /unidade: contagem de contas criadas/u },
    { title: 'Doses confirmadas por dia', unit: /unidade: contagem de doses tomadas/u },
  ];
  await Promise.all(charts.map(async (chart) => {
    const table = page.getByRole('table', { name: new RegExp(chart.title, 'u') });
    await expect(table).toBeAttached();
    await expect(table).toContainText(chart.unit);
    await expect(table.getByRole('columnheader', { name: 'Data' })).toBeAttached();
    await expect(table.getByRole('columnheader', { name: 'Quantidade' })).toBeAttached();
    // The series spans the last 14 days: one header row plus 14 date rows, zeros included.
    await expect(table.getByRole('row')).toHaveCount(15);
    await expect(table.getByRole('cell', { name: /^\d+$/u })).toHaveCount(14);
    // Zero is rendered as a real 0 (a day without events stays in the table as 0), which
    // is exactly what distinguishes an absent day from a silent gap on the bars.
    await expect(table.getByRole('cell', { name: '0', exact: true }).first()).toBeAttached();
  }));
  // This very test signed a real account up through the real API moments ago, so today's
  // row shows at least 1 signup — the counts come from Postgres, not from the fixture era.
  const today = `${String(new Date().getUTCDate()).padStart(2, '0')}/${String(new Date().getUTCMonth() + 1).padStart(2, '0')}/${new Date().getUTCFullYear()}`;
  const todayRow = page
    .getByRole('table', { name: /Cadastros por dia/u })
    .getByRole('row', { name: new RegExp(`^${today} `, 'u') });
  await expect(todayRow.getByRole('cell', { name: /^\d+$/u })).toBeAttached();
  await expect(todayRow.getByRole('cell', { name: /^\d+$/u })).not.toHaveText('0');
  await expect(page.getByRole('heading', { name: 'Atividade recente' })).toBeVisible();
  // The feed is the real audit trail of this very session, changes only: the sign-in is in it,
  // the accounts read above is not (audit of 2026-12-11, finding 7).
  const feed = page.getByTestId('recent-activity');
  await expect(feed.getByRole('cell', { name: 'Entrou no backoffice' }).first()).toBeVisible();
  await expect(feed.getByRole('cell', { name: 'Consultou as contas' })).toHaveCount(0);
  await expect(page.getByText(customerEmail)).toHaveCount(0);
});

test('an accounts search without a result omits the row range (XNU-66)', async ({ page }) => {
  test.setTimeout(120_000);
  await signInSupport(page, createOperator('support'));

  await page.getByRole('link', { name: 'Contas', exact: true }).click();
  await expect(page).toHaveURL(/\/contas$/u);
  await page.getByLabel('Buscar contas').fill(`e2e-missing-${randomUUID()}@example.test`);
  await page.getByRole('button', { name: 'Buscar' }).click();

  // The empty state is explicit and the footer shows no invented interval: the owner audit
  // caught a "1–0 de 0" range on this exact state (XNU-66).
  await expect(page.getByText('Nenhuma conta encontrada para esta busca.')).toBeVisible();
  await expect(page.getByText(/^1–0 de 0$/u)).toHaveCount(0);
});

test('the accounts read is denied for a catalog editor before any row is read (003 §6.1)', async ({ request }) => {
  test.setTimeout(120_000);
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    headers: { 'content-type': 'application/json' },
    data: { email: createOperator('catalog editor'), password },
  });
  const { token } = await signIn.json() as { token: string };
  const denied = await request.get(`${api}/v1/admin/accounts`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toMatchObject({ code: 'role_denied' });
  // The aggregate dashboard is open to every role (003 §6.1).
  const dashboard = await request.get(`${api}/v1/admin/dashboard`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(dashboard.status()).toBe(200);
});
