import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { origins } from './origins';
import { createOperator, operatorPassword, signUpCustomer } from './support';

// 003/FR-016, FR-017 (T-114, AC-017.1): affiliate finance lists an affiliate with clicks,
// commissions and balance on the real screen, cannot reject a payout without a reason, rejects
// it with one, marks an approved payout as paid with a date and a reference, and approves a
// commission; the decisions stay after leaving and coming back. The affiliate's own rows are
// written by the test, because the affiliate side of 002/FR-020 is tracked apart (XNU-157).

const { backoffice, api } = origins;

test('XNU-67 affiliate finance decides commissions and payouts (AC-017.1)', async ({ page, request, browser }) => {
  test.setTimeout(180_000);
  const customer = await browser.newPage();
  const email = await signUpCustomer(customer, request);
  await customer.close();
  const code = `e2e-${randomUUID().slice(0, 8)}`;
  const ids = {
    affiliate: randomUUID(),
    commission: randomUUID(),
    requested: randomUUID(),
    approved: randomUUID(),
  };
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `INSERT INTO affiliates (id, account_id, code, created_at)
         SELECT $1, id, $2, now() FROM accounts WHERE email = $3`,
      [ids.affiliate, code, email],
    );
    await owner.query(
      `INSERT INTO affiliate_clicks (id, affiliate_id, clicked_at)
         VALUES ($1, $3, now()), ($2, $3, now())`,
      [randomUUID(), randomUUID(), ids.affiliate],
    );
    await owner.query(
      `INSERT INTO affiliate_commissions (id, affiliate_id, amount_cents, created_at)
         VALUES ($1, $2, 2000, now())`,
      [ids.commission, ids.affiliate],
    );
    await owner.query(
      `INSERT INTO affiliate_payouts (id, affiliate_id, amount_cents, requested_at, state)
         VALUES ($1, $3, 1500, now(), 'requested'), ($2, $3, 3000, now(), 'approved')`,
      [ids.requested, ids.approved, ids.affiliate],
    );
  } finally {
    await owner.end();
  }

  const finance = createOperator('affiliate finance');
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(finance);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await nav.getByRole('link', { name: 'Afiliados' }).click();
  const row = page.getByTestId(`affiliate-row-${code}`);
  await expect(row).toContainText(email);
  await row.click();
  const detail = page.getByTestId('affiliate-detail');
  await expect(detail).toContainText(`/criar-conta?ref=${code}`);
  await expect(detail).toContainText('Cliques');

  // AC-017.1: no reason, no rejection.
  const requested = detail.getByTestId(`payout-${ids.requested}`);
  await requested.getByRole('button', { name: 'Rejeitar' }).click();
  const reject = page.getByRole('dialog', { name: 'Rejeitar saque?' });
  await expect(reject.getByRole('button', { name: 'Rejeitar' })).toBeDisabled();
  await reject.getByLabel('Motivo da rejeição').fill('Conta bancária divergente');
  await reject.getByRole('button', { name: 'Rejeitar' }).click();
  await expect(requested).toContainText('Rejeitado');
  await expect(requested).toContainText('Motivo: Conta bancária divergente');

  const approved = detail.getByTestId(`payout-${ids.approved}`);
  await approved.getByRole('button', { name: 'Marcar como pago' }).click();
  const pay = page.getByRole('dialog', { name: 'Marcar saque como pago?' });
  await expect(pay.getByRole('button', { name: 'Marcar como pago' })).toBeDisabled();
  await expect(pay.getByLabel('Data do pagamento')).toHaveValue('');
  const paidOn = new Date().toISOString().slice(0, 10);
  await pay.getByLabel('Data do pagamento').fill(paidOn);
  await pay.getByLabel('Referência externa').fill('PIX-E2E-0001');
  await pay.getByRole('button', { name: 'Marcar como pago' }).click();
  await expect(approved).toContainText('Pago');
  await expect(approved).toContainText('ref. PIX-E2E-0001');

  await detail.getByRole('tab', { name: /Comissões/u }).click();
  const commission = detail.getByTestId(`commission-${ids.commission}`);
  await commission.getByRole('button', { name: 'Aprovar' }).click();
  await page.getByRole('dialog', { name: 'Aprovar comissão?' }).getByRole('button', { name: 'Aprovar' }).click();
  await expect(commission).toContainText('Aprovado');
  await expect(detail.getByTestId('affiliate-balance')).toHaveText(/20,00/u);

  // The decisions are stored: leave and come back.
  await page.keyboard.press('Escape');
  await nav.getByRole('link', { name: 'Painel' }).click();
  await nav.getByRole('link', { name: 'Afiliados' }).click();
  await page.getByTestId(`affiliate-row-${code}`).click();
  await expect(page.getByTestId(`payout-${ids.requested}`)).toContainText('Motivo: Conta bancária divergente');

  // The API refuses the same rejection without a reason.
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: finance, password: operatorPassword },
  });
  const { token } = await signIn.json() as { token: string };
  const refused = await request.post(
    `${api}/v1/admin/affiliates/${ids.affiliate}/payouts/${ids.requested}`,
    { headers: { authorization: `Bearer ${token}` }, data: { action: 'reject', reason: '' } },
  );
  expect(refused.status()).toBe(400);
});
