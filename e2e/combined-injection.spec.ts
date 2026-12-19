import { expect, test, type Page } from '@playwright/test';
import { member, signInMemberUi } from './nutrition-support';
import { api, publishProduct } from './support';
import choose from './choice';

// 001/FR-039 (AC-039.1, XNU-199): several uses of the same member at the same time form one
// combined injection — one shot, several products, one deduction per product, one site, one
// note, and both entries point to the same group. Real screens, real API, real Postgres.

const addLiquid = async (page: Page, productName: string, batch: string) => {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: productName });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill(batch);
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
};

const openItem = async (page: Page, productName: string) => {
  const item = page.getByTestId('inventory-row').filter({ hasText: productName });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();
};

const setTimes = async (page: Page, productName: string, time: string) => {
  const protocol = page.getByTestId('protocol-row').filter({ hasText: productName });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill(time);
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
};

test('AC-039.1 two doses of the same member at the same time confirm as one combined injection', async ({ page, request }) => {
  test.setTimeout(180_000);
  const first = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const second = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  const who = await member(request, 'combined-injection');
  await signInMemberUi(page, who.email);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, first.name, 'L-1');
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  await openItem(page, first.name);
  await addLiquid(page, second.name, 'L-2');
  await openItem(page, second.name);

  // Two protocols at the same time: two pending doses of the same member at 08:00.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await setTimes(page, first.name, '08:00');
  await setTimes(page, second.name, '08:00');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const morning = page.getByTestId('window-section').filter({ hasText: 'Manhã' });
  await expect(morning.getByTestId('dose-row')).toHaveCount(2);

  // The confirmation dialog offers the other dose of the same time as one shot.
  await morning.getByRole('button', { name: `Confirmar ${first.name} às 08:00` }).click();
  const dialog = page.getByRole('dialog');
  const shot = dialog.getByTestId('combine-shot');
  await expect(shot.getByText(`${second.name} · 0,5 mg`)).toBeVisible();
  await shot.getByRole('checkbox').check();
  await dialog.getByLabel('Nota da aplicação').fill('primeira dupla');
  await dialog.getByRole('button', { name: 'Confirmar aplicação (2)' }).click();
  await expect(page.getByRole('status')).toHaveText('Aplicação combinada confirmada: 2 doses.');

  // Both doses are taken and name the same shot.
  await expect(morning.getByText('Feita')).toHaveCount(2);
  await expect(morning.getByText('Aplicação combinada')).toHaveCount(2);

  // Over the API, each product deducted its own quantity and both entries point to the
  // same group (AC-039.1).
  const today = await request.get(`${api}/v1/app/today`, {
    headers: { authorization: `Bearer ${who.token}` },
  });
  expect(today.status(), await today.text()).toBe(200);
  const { doses } = await today.json() as {
    doses: { state: string; injectionGroupId: string | null }[];
  };
  expect(doses.map((dose) => dose.state)).toEqual(['taken', 'taken']);
  expect(doses[0]!.injectionGroupId).not.toBeNull();
  expect(doses[1]!.injectionGroupId).toBe(doses[0]!.injectionGroupId);
  const stock = await request.get(`${api}/v1/app/inventory`, {
    headers: { authorization: `Bearer ${who.token}` },
  });
  expect((await stock.json() as { items: { remainingMg: number }[] }).items
    .map((item) => item.remainingMg)).toEqual([9.5, 9.5]);

  // Undoing one dose of the shot removes its entry and its badge; the other keeps the group.
  await morning.getByRole('button', { name: `Desfazer ${first.name} às 08:00` }).click();
  await expect(morning.getByText('Feita')).toHaveCount(1);
  await expect(morning.getByText('Aplicação combinada')).toHaveCount(1);
  const after = await request.get(`${api}/v1/app/today`, {
    headers: { authorization: `Bearer ${who.token}` },
  });
  const { doses: rest } = await after.json() as {
    doses: { state: string; injectionGroupId: string | null }[];
  };
  const undone = rest.find((dose) => dose.state === 'pending')!;
  const kept = rest.find((dose) => dose.state === 'taken')!;
  expect(undone.injectionGroupId).toBeNull();
  expect(kept.injectionGroupId).not.toBeNull();
});
