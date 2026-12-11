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

  await page.getByTestId('language-switch').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  const menu = page.getByRole('navigation', { name: 'Principal' });
  await expect(menu.getByRole('link')).toHaveText(['Painel', 'Afiliados', 'Auditoria']);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Painel');
  await expect(page.getByTestId('operator-roles')).toHaveText('Financeiro de afiliados');
});
