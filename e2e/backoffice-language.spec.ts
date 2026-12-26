import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';

// 003/FR-023 (AC-023.1): an operator switches the backoffice from Portuguese to English; the
// fixed texts of the sign-in, the menu, the shell, and the dashboard change, the document
// language follows, and the choice stays on this device for the next visit.

const { backoffice } = origins;

test('XNU-67 the operator switches the backoffice to English and back (AC-023.1)', async ({ page }) => {
  const finance = createOperator('affiliate finance');
  await page.goto(`${backoffice}/entrar`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrar no backoffice');
  await page.getByTestId('language-switch').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to the backoffice');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  // The choice stays for the next visit.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to the backoffice');
  await page.getByLabel('E-mail').fill(finance);
  await page.getByLabel('Password').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/painel$/u);

  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Dashboard', 'Affiliates', 'Audit']);
  await expect(nav).toContainText('Customers');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
  await expect(page.getByText('Job failures (7 days)')).toBeVisible();
  await expect(page.getByTestId('operator-roles')).toHaveText('Affiliate finance');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  // An area screen follows the switch too (XNU-159).
  await nav.getByRole('link', { name: 'Audit' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Audit trail');
  await expect(page.getByRole('button', { name: 'Export' })).toBeVisible();
  await expect(page.getByText('Changes and denials only')).toBeVisible();

  // Back on the dashboard before returning to Portuguese.
  await nav.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByTestId('language-switch').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await expect(menu.getByRole('link')).toHaveText(['Painel', 'Afiliados', 'Auditoria']);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Painel');
  await expect(page.getByTestId('operator-roles')).toHaveText('Financeiro de afiliados');

  // Back in Portuguese, the area screen returns to the Portuguese fixed texts.
  await menu.getByRole('link', { name: 'Auditoria' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auditoria');
  await expect(page.getByRole('button', { name: 'Exportar' })).toBeVisible();
  await expect(page.getByText('Só alterações e recusas')).toBeVisible();
});

test('003/T-103 AC-023.1: invitation fields and refusal follow the language switch', async ({ page }) => {
  await page.goto(`${origins.backoffice}/convite`);
  await expect(page.getByRole('alert')).toContainText('Este convite expirou');
  await page.getByTestId('language-switch').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Accept invitation');
  await expect(page.getByLabel('New password')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('This invitation has expired');
  await page.getByTestId('language-switch').click();
  await expect(page.getByLabel('Repita a senha')).toBeVisible();
});
