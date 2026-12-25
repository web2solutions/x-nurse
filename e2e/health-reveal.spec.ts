import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { createOperator, operatorPassword, signUpCustomer } from './support';
import { db, totp } from './training-support';

// 003/FR-012 (T-110, AC-012.1, T-131): a member saves sealed health notes on the real customer
// screen; support finds the account, sees the item masked, reveals it with a justification,
// reads it, and the screen masks it again when the reveal runs out. The audit detail and CSV
// keep that justification. The server side of the expiry (a read after the window answers 410
// and returns no row to app_reveal) is proven on Postgres in health-reveal-flow.test.ts; here
// the browser clock moves past the window.

const { backoffice } = origins;

test('XNU-67 support reveals sealed health notes with a justification, then they mask again', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  const displayName = `Ana Lima ${randomUUID().slice(0, 8)}`;
  await page.getByLabel('Nome de exibição').fill(displayName);
  await page.getByLabel('Observações de saúde').fill('Alergia a dipirona');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');

  const office = await (await browser.newContext()).newPage();
  await office.clock.install();
  const agent = createOperator('support');
  await office.goto(`${backoffice}/entrar`);
  await office.getByLabel('E-mail').fill(agent);
  await office.getByLabel('Senha').fill(operatorPassword);
  await office.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await office.getByTestId('totp-secret').textContent())!.trim();
  await office.getByLabel('Código').fill(totp(secret));
  await office.getByRole('button', { name: 'Verificar' }).click();
  await expect(office).toHaveURL(/\/painel$/u);

  await office.getByRole('link', { name: 'Contas', exact: true }).click();
  // AC-011.1: the name identifies the account but no health value reaches this response.
  const query = displayName.toLowerCase();
  const search = office.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/v1/admin/accounts' && url.searchParams.get('q') === query;
  });
  await office.getByLabel('Buscar contas').fill(query);
  await office.getByRole('button', { name: 'Buscar' }).click();
  const summary = await (await search).json() as { accounts: { email: string }[]; total: number };
  expect(summary.total).toBe(1);
  expect(summary.accounts.map((account) => account.email)).toEqual([email]);
  expect(JSON.stringify(summary)).not.toContain('dipirona');
  await office.getByRole('row', { name: new RegExp(email) }).click();
  const panel = office.getByTestId('health-reveal');
  await expect(panel).toContainText('Perfil de saúde');
  await expect(panel).not.toContainText('dipirona');

  await panel.getByRole('button', { name: 'Revelar' }).click();
  const dialog = office.getByRole('dialog', { name: 'Revelar este dado de saúde?' });
  await dialog.getByLabel('Motivo da revelação').fill('curto');
  await expect(dialog.getByRole('button', { name: 'Revelar' })).toBeDisabled();
  await dialog.getByLabel('Motivo da revelação').fill('Cliente pediu revisão no chamado 4821');
  await dialog.getByRole('button', { name: 'Revelar' }).click();
  await expect(panel.getByTestId('revealed-content')).toContainText('Alergia a dipirona');
  await expect(panel.getByTestId('reveal-notice')).toContainText('A leitura ficou registrada na auditoria.');
  await expect(panel).toContainText('Visível até');

  // The window is 15 minutes by default; past it the screen drops the content.
  await office.clock.fastForward('16:00');
  await expect(panel.getByTestId('revealed-content')).toHaveCount(0);
  await expect(panel).not.toContainText('dipirona');
  await expect(panel.getByTestId('reveal-notice')).toHaveText('A revelação expirou; o conteúdo voltou a ficar oculto.');

  // XNU-168: on the real Postgres the audit keeps the typed justification on the reveal opening
  // and NULL on the plain reads of the open reveal.
  const client = await db();
  try {
    const { rows } = await client.query<{ target: string; justification: string | null }>(
      `SELECT a.target, a.justification FROM audit_events a
       JOIN operators o ON o.id::text = a.operator_id::text
       WHERE o.email = $1 AND a.action = 'health:reveal' AND a.result = 'allowed'
       ORDER BY a.occurred_at`,
      [agent],
    );
    expect(rows.length).toBeGreaterThan(0);
    const opened = rows.filter((row) => row.target.endsWith(':opened'));
    expect(opened).toHaveLength(1);
    expect(opened[0]!.justification).toBe('Cliente pediu revisão no chamado 4821');
    rows.filter((entry) => !entry.target.endsWith(':opened')).forEach((row) => {
      expect(row.justification).toBeNull();
    });
  } finally {
    await client.end();
  }

  // T-131: the same justification appears on the audit detail and in the CSV export.
  // The account drawer covers the nav until it is closed.
  await office.getByTestId('account-detail').getByRole('button', { name: 'Fechar' }).click();
  await expect(office.getByTestId('account-detail')).toHaveCount(0);
  await office.getByRole('link', { name: 'Auditoria', exact: true }).click();
  await expect(office).toHaveURL(/\/auditoria$/u);
  await office.getByLabel('Ação').fill('health:reveal');
  await office.getByLabel('Alvo').fill(':opened');
  await office.getByRole('button', { name: 'Aplicar' }).click();
  const opened = office.getByRole('row').filter({ hasText: ':opened' });
  await expect(opened).toHaveCount(1);
  await opened.getByRole('button', { name: /Detalhes/u }).click();
  await expect(office.getByTestId('audit-justification'))
    .toHaveText('Cliente pediu revisão no chamado 4821');
  await office.getByRole('button', { name: 'Fechar' }).click();
  const download = office.waitForEvent('download');
  await office.getByRole('button', { name: 'Exportar' }).click();
  const file = await download;
  const path = await file.path();
  if (path === null) {
    throw new Error('audit CSV download path missing');
  }
  const csv = await readFile(path, 'utf8');
  expect(csv).toContain('justificativa');
  expect(csv).toContain('Cliente pediu revisão no chamado 4821');
});
