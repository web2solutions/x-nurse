import { expect, test } from '@playwright/test';
import { signUpCustomer } from './support';

// 009/FR-008: visual follow-ups for the training screens (007). A fresh account sees
// designed empty states (ListEmpty + EmptyArt) instead of bare text or a premature
// empty state during load. Real screen, real API, real Postgres, on the ports of
// e2e/origins.ts (E2E_PORT_OFFSET moves the whole stack).
// Routines and sessions are member-scoped, so a fresh account always sees them empty;
// the programs catalog is shared, so its empty state is not deterministic in e2e.

test('training hub: designed empty state for the routines of a fresh account', async ({ page, request }) => {
  test.setTimeout(90_000);
  await signUpCustomer(page, request);

  await page.goto('/treinos');
  await expect(page.getByTestId('empty-routines')).toBeVisible();
  await expect(page.getByTestId('empty-routines')).toContainText('Nenhuma rotina própria');

  // The illustrated empty state is a labelled image, not a bare paragraph.
  await expect(page.getByTestId('empty-routines').getByRole('img')).toBeVisible();

  // The "Nova rotina" call to action stays available next to the empty state.
  await page.getByTestId('new-routine').click();
  await expect(page).toHaveURL(/\/treinos\/rotinas\/nova$/u);
  await expect(page.getByRole('group', { name: 'Nome da rotina' })).toBeVisible();
});

test('training history: designed empty state for an account without sessions', async ({ page, request }) => {
  test.setTimeout(90_000);
  await signUpCustomer(page, request);

  await page.goto('/treinos/historico');
  await expect(page.getByTestId('empty-sessions')).toBeVisible();
  await expect(page.getByTestId('empty-sessions')).toContainText('Nenhuma sessão registrada');
  await expect(page.getByTestId('empty-sessions').getByRole('img')).toBeVisible();

  // Records and weekly volume keep their inline hints on a fresh account.
  await expect(page.getByText('Sem recordes ainda — conclua uma sessão.')).toBeVisible();
  await expect(page.getByText('Nenhuma série de trabalho registrada.')).toBeVisible();
});
