import { randomUUID } from 'node:crypto';
import {
  expect, test, type Locator, type Page,
} from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { adminSessionSchema } from '../packages/contracts/src/admin-auth';
import confirmOfficeWrite from './office-write';
import { origins } from './origins';
import { createOperator, operatorInviteLink, operatorPassword } from './support';
import { totp } from './training-support';

// 003/FR-004 (T-105, XNU-67): a super admin invites an operator by e-mail, the invite link sets
// the password, roles change with a confirmation, and deactivation ends the operator's session
// at once. Real screens, real API, real mail (Mailpit), real Postgres. AC-004.1 (the last super
// admin) is proven on Postgres in api-routes.test.ts and operator-admin-flow.test.ts: the shared
// e2e database always holds several super admins, so the last one cannot be staged here.

const { backoffice } = origins;
const invitedPassword = 'invited operator passphrase';

async function signIn(page: Page, email: string, password: string, enroll: boolean) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Continuar' }).click();
  if (enroll) {
    await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('Código').fill(totp(secret));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
}

async function firstPage(previous: Locator, left: number): Promise<void> {
  if (left === 0 || !await previous.isVisible() || !await previous.isEnabled()) {
    return;
  }
  await previous.click();
  await firstPage(previous, left - 1);
}

async function findRow(row: Locator, next: Locator, left: number): Promise<Locator> {
  if (await row.count() > 0 || left === 0) {
    await expect(row).toBeVisible();
    return row;
  }
  await expect(next).toBeEnabled();
  await next.click();
  return findRow(row, next, left - 1);
}

/** The operators table pages at 25. Other specs leave rows behind, so walk the pages. */
async function showOperator(page: Page, email: string): Promise<Locator> {
  const table = page.getByTestId('operators-table');
  // The pager is absent while the list is still loading, and also when one page holds every row.
  await expect(page.getByRole('heading', { name: 'Operadores' }).locator('..').locator('p'))
    .toHaveText(/^\d+ operadores?$/u);
  const row = table.getByTestId(`operator-row-${email}`);
  await firstPage(table.getByRole('button', { name: 'Anterior' }), 10);
  return findRow(row, table.getByRole('button', { name: 'Próxima' }), 10);
}

test('XNU-67 the super admin invites, regrants and deactivates', async ({ browser, page, request }) => {
  test.setTimeout(180_000);
  const root = createOperator('super admin');
  await signIn(page, root, operatorPassword, true);
  // 003/FR-033, T-050: another tab for this operator resumes the real shared credential.
  const resumedAdmin = await page.context().newPage();
  try {
    await resumedAdmin.goto(`${backoffice}/entrar`);
    await expect(resumedAdmin).toHaveURL(/\/painel$/u);
    await expect(resumedAdmin.getByRole('banner')).toContainText(root);
  } finally {
    await resumedAdmin.close();
  }
  // Renewal replaces the in-memory bearer; the original tab reloads its current credential.
  await page.reload();
  await expect(page).toHaveURL(/\/painel$/u);
  await expect(page.getByRole('banner')).toContainText(root);
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await menu.getByRole('link', { name: 'Operadores' }).click();
  await expect(page).toHaveURL(/\/operadores$/u);
  await showOperator(page, root);

  // Invite with one role; the row shows the pending invite.
  const email = `e2e-invite-${randomUUID()}@example.test`;
  await page.getByRole('button', { name: 'Convidar operador' }).click();
  const drawer = page.getByTestId('invite-drawer');
  await drawer.getByLabel('E-mail do operador').fill(email);
  await drawer.getByLabel('Suporte').uncheck();
  await drawer.getByLabel('Editor de catálogo').check();
  await drawer.getByRole('button', { name: 'Enviar convite' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId('operators-notice')).toHaveText(`Convite enviado para ${email}.`);
  const row = await showOperator(page, email);
  await expect(row).toContainText('Convite pendente');
  await expect(row).toContainText('Editor de catálogo');

  const inviteeContext = await browser.newContext();
  try {
    // The invitee is another person, with an independent browser session.
    const invitee = await inviteeContext.newPage();
    await invitee.goto(await operatorInviteLink(request, email));
    await invitee.getByLabel('Nova senha').fill(invitedPassword);
    await invitee.getByLabel('Repita a senha').fill(invitedPassword);
    await invitee.getByRole('button', { name: 'Definir senha' }).click();
    await confirmOfficeWrite(invitee);
    await expect(invitee.getByTestId('invite-accepted')).toBeVisible();
    expect(new URL(invitee.url()).hash).toBe('');
    await invitee.getByRole('link', { name: 'Ir para a entrada' }).click();
    await signIn(invitee, email, invitedPassword, false);
    await expect(invitee.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Operadores' }))
      .toHaveCount(0);

    const reuseContext = await browser.newContext();
    try {
      // A used link is refused.
      const reuse = await reuseContext.newPage();
      await reuse.goto(await operatorInviteLink(request, email));
      await reuse.getByLabel('Nova senha').fill(invitedPassword);
      await reuse.getByLabel('Repita a senha').fill(invitedPassword);
      await reuse.getByRole('button', { name: 'Definir senha' }).click();
      await confirmOfficeWrite(reuse);
      await expect(reuse.getByRole('alert')).toContainText('expirou ou já foi usado');
    } finally {
      await reuseContext.close();
    }

    // The administrator reloads the list while retaining their own operator session.
    await menu.locator('a[href="/painel"]').click();
    await menu.getByRole('link', { name: 'Operadores' }).click();
    await showOperator(page, email);
    await expect(row).toContainText('Ativo');

    // Grant support as well, after a confirmation.
    await row.click();
    const detail = page.getByTestId('operator-detail');
    await detail.getByLabel('Suporte').check();
    await detail.getByRole('button', { name: 'Salvar papéis' }).click();
    await page.getByRole('dialog', { name: 'Salvar os papéis?' })
      .getByRole('button', { name: 'Salvar papéis' }).click();
    await expect(page.getByTestId('operators-notice')).toHaveText('Papéis salvos.');
    await expect(row).toContainText('Editor de catálogo, Suporte');

    // Support now requires its own real second-factor enrollment before revocation is tested.
    const enrollment = invitee.waitForResponse((answer) => new URL(answer.url()).pathname === '/v1/admin/auth/enroll' && answer.request().method() === 'POST');
    await signIn(invitee, email, invitedPassword, true);
    const enrolled = await enrollment;
    expect(enrolled.status()).toBe(200);
    const liveSession = adminSessionSchema.parse(await enrolled.json());
    expect(liveSession.email).toBe(email);
    expect(liveSession.roles).toContain('support');

    // 003/FR-004, 009/T-050: a live credential must work before revocation is tested.
    const authorization = `Bearer ${liveSession.token}`;
    const active = await invitee.request.get(`${origins.api}/v1/admin/audit`, { headers: { authorization } });
    expect(active.status()).toBe(200);

    // Deactivation asks for the e-mail, then the invitee's next action is refused.
    await detail.getByRole('button', { name: 'Desativar' }).click();
    const confirm = page.getByRole('dialog', { name: 'Desativar este operador?' });
    await expect(confirm.getByRole('button', { name: 'Desativar' })).toBeDisabled();
    await confirm.getByLabel(/Digite para confirmar/u).fill(email);
    await confirm.getByRole('button', { name: 'Desativar' }).click();
    await expect(page.getByTestId('operators-notice')).toHaveText('Operador desativado; as sessões dele terminaram.');
    await expect(detail.getByTestId('operator-status')).toHaveText('Desativado');

    const revoked = await invitee.request.get(`${origins.api}/v1/admin/audit`, { headers: { authorization } });
    expect(revoked.status()).toBe(401);
    await invitee.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Auditoria' }).click();
    await expect(invitee).toHaveURL(/\/entrar$/u);

    // The super admin's own row offers no deactivation.
    await detail.getByRole('button', { name: 'Fechar' }).click();
    await (await showOperator(page, root)).click();
    await expect(detail.getByRole('button', { name: 'Desativar' })).toHaveCount(0);
    await expect(detail).toContainText('Esta é a sua conta');
  } finally {
    await inviteeContext.close();
  }
});

test('XNU-67 only the super admin sees and calls operator administration', async ({ page, request }) => {
  test.setTimeout(120_000);
  const editor = createOperator('catalog editor');
  await signIn(page, editor, operatorPassword, false);
  await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Operadores' }))
    .toHaveCount(0);
  await page.evaluate(() => {
    window.history.pushState({}, '', '/operadores');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(page.getByTestId('area-denied')).toBeVisible();

  const signedIn = await request.post(`${origins.api}/v1/admin/auth/sign-in`, {
    data: { email: editor, password: operatorPassword },
  });
  const { token } = await signedIn.json() as { token: string };
  const denied = await request.get(`${origins.api}/v1/admin/operators`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(denied.status()).toBe(403);
});
