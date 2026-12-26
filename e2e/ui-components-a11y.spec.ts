import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import {
  expect, test, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins } from './origins';
import { createOperator, operatorPassword, signUpCustomer } from './support';
import { totp } from './training-support';

// 009/FR-012, FR-008 (XNU-45): the shared components are checked with axe against the real
// screens — the typed-confirmation dialog and the data table on the categories screen, the
// toast that follows the operator to the sign-in screen, and the masked field of the sealed
// health data. WCAG 2.1 AA tags; a violation fails with its rule id and target.

const { backoffice } = origins;

async function axe(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const summary = results.violations.map((violation) => (
    `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`
  ));
  expect(summary).toEqual([]);
}

async function editorSignIn(page: Page, roles: string): Promise<void> {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator(roles));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

test('XNU-45 typed confirmation, data table, and toast pass axe (009/FR-012, 003/FR-022)', async ({ page }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  // The list is ordered by the Portuguese name and the table pages at 25 rows, so a name that
  // starts with a digit keeps the new row on the first page no matter how full the suite's
  // shared database already is.
  const name = `0 Axe ${suffix}`;
  await editorSignIn(page, 'catalog editor');

  // DataTable + dialog: a category is created on the real screen. The operator session lives
  // in memory only, so navigation goes through the shell — a full reload lands on /entrar.
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Categorias' }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  const editor = page.getByRole('dialog', { name: 'Nova categoria' });
  await editor.getByLabel('Nome em português').fill(name);
  await editor.getByLabel('Nome em inglês').fill(`Axe category ${suffix}`);
  await axe(page);
  await editor.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId('categories-notice')).toBeVisible();

  // TypeToConfirmDialog: the delete button stays disabled until the name is typed (003/FR-022).
  await page.getByTestId(`category-row-0-axe-${suffix}`).getByRole('button', { name: 'Excluir' }).click();
  const confirm = page.getByRole('dialog', { name: 'Excluir esta categoria?' });
  await expect(confirm.getByRole('button', { name: 'Excluir categoria' })).toBeDisabled();
  await confirm.getByLabel(/Digite para confirmar/u).fill(name);
  const remove = confirm.getByRole('button', { name: 'Excluir categoria' });
  await expect(remove).toBeEnabled();
  await axe(page);
  await remove.click();
  await expect(confirm).toHaveCount(0);

  // Toast (009/FR-008): signing out leaves a notice that survives the route change.
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/entrar$/u);
  const toast = page.getByRole('status').filter({ hasText: 'Sessão encerrada.' });
  await expect(toast).toBeVisible();
  await axe(page);
  await toast.getByRole('button', { name: 'Dispensar aviso' }).click();
  await expect(toast).toHaveCount(0);
});

test('XNU-45 the masked field of the sealed health data passes axe (003/FR-011, FR-012)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  await page.getByLabel('Nome de exibição').fill('Ana Lima');
  await page.getByLabel('Observações de saúde').fill('Alergia a dipirona');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');

  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('support'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);

  await page.getByRole('link', { name: 'Contas', exact: true }).click();
  await page.getByLabel('Buscar contas').fill(email);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('row', { name: new RegExp(email, 'u') }).click();
  const panel = page.getByTestId('health-reveal');
  await expect(panel).toContainText('Perfil de saúde');
  // The value stays masked: bullets with an accessible name, never the sealed text.
  await expect(panel.getByLabel('Conteúdo oculto').first()).toBeVisible();
  expect(await panel.textContent()).not.toContain('dipirona');
  await axe(page);
});
