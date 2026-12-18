import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';

// S3 part 1 (XNU-81, 001/FR-007..FR-009, FR-020, FR-046): a customer records a vial of a
// published product, reconstitutes it, logs use, and finishes it. Real screens, real API, real
// Postgres; the remaining quantity is always derived from the usage entries.

test('AC-008.1 AC-020.1 AC-046.1 AC-009.1 a vial is reconstituted, used, and archived', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 60,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(page).toHaveURL(/\/estoque$/u);
  await expect(page.getByText('Nenhum item')).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Lote').fill('L-42');
  await page.getByLabel('Protocolo').selectOption('ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(row.getByText('Lacrado')).toBeVisible();
  await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  await row.getByRole('button', { name: 'Reconstituir' }).click();
  await page.getByLabel('Volume do diluente (ml)').fill('2');
  await page.getByLabel('Data da reconstituição').fill('2026-12-01');
  await page.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} reconstituído.`);
  await expect(row.getByText('Em uso')).toBeVisible();
  await expect(row.getByTestId('concentration')).toHaveText('5 mg/ml');
  await expect(row.getByTestId('expires')).toHaveText('30/01/2027');
  await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  await row.getByRole('button', { name: 'Registrar uso' }).click();
  await page.getByLabel('Quantidade usada (mg)').fill('0,5');
  await page.getByRole('button', { name: 'Registrar uso' }).last().click();
  await expect(page.getByRole('status')).toHaveText('Uso registrado.');
  await expect(row.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  // The remaining is derived from the entries, so it survives a reload from the database.
  await page.reload();
  await expect(row.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');

  await row.getByRole('button', { name: 'Registrar uso' }).click();
  await page.getByLabel('Quantidade usada (mg)').fill('20');
  await page.getByRole('button', { name: 'Registrar uso' }).last().click();
  await expect(page.getByRole('alert')).toHaveText('A quantidade passa do que resta no item.');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await row.getByRole('button', { name: 'Finalizar' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} finalizado.`);
  await expect(page.getByText('Nenhum item')).toBeVisible();
  await page.getByRole('tab', { name: 'Arquivo' }).click();
  await expect(row.getByText('Finalizado')).toBeVisible();
  await expect(row.getByTestId('remaining')).toHaveText('9,5 mg de 10 mg');
});

test('AC-007.1 a liquid item is concentration times volume and opens without reconstitution', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Estoque' }).first().click();

  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Forma').selectOption('liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Protocolo').selectOption('ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await expect(row.getByTestId('remaining')).toHaveText('10 mg de 10 mg');
  await expect(row.getByTestId('concentration')).toHaveText('2,5 mg/ml');
  await expect(row.getByRole('button', { name: 'Reconstituir' })).toHaveCount(0);
  await row.getByRole('button', { name: 'Abrir' }).click();
  await expect(row.getByText('Em uso')).toBeVisible();
});

// XNU-57 (001/FR-009, AC-009.2): edit the item's nickname and batch, duplicate it into a
// pre-filled draft that saves only on confirmation (and is refused while it would open a second
// cycle of the product, FR-013), and discard the copy into the archive.
test('AC-009.2 an item is edited, duplicated on confirmation only, and discarded', async ({ page, request }) => {
  test.setTimeout(120_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 60,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await page.getByLabel('Produto').selectOption({ label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Protocolo').selectOption('ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const rows = page.getByTestId('inventory-row');
  await expect(rows).toHaveCount(1);

  await rows.getByRole('button', { name: `Editar ${product.name}` }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Apelido').fill('Frasco A');
  await editor.getByLabel('Lote').fill('L-7');
  await editor.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Item atualizado.');
  await expect(rows).toContainText('Frasco A · Lote L-7');
  await expect(rows.getByTestId('remaining')).toHaveText('10 mg de 10 mg');

  // The copy is a pre-filled draft; while it would open a second cycle nothing is created.
  await rows.getByRole('button', { name: `Duplicar ${product.name}` }).click();
  const draft = page.getByRole('dialog');
  await expect(draft.getByRole('heading', { name: 'Duplicar item' })).toBeVisible();
  await expect(draft.getByLabel('Quantidade total (mg)')).toHaveValue('10');
  await expect(draft.getByLabel('Lote')).toHaveValue('L-7');
  await draft.getByLabel('Protocolo').selectOption('ad-hoc');
  await draft.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('alert')).toHaveText('Já existe um protocolo aberto para este produto. Escolha-o para ligar o item.');
  await draft.getByRole('button', { name: 'Cancelar' }).click();
  await expect(rows).toHaveCount(1);

  await rows.getByRole('button', { name: `Duplicar ${product.name}` }).click();
  await draft.getByLabel('Lote').fill('L-8');
  await draft.getByLabel('Protocolo').selectOption({ label: product.name });
  await draft.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  await expect(rows).toHaveCount(2);

  const copy = rows.filter({ hasText: 'Lote L-8' });
  await copy.getByRole('button', { name: `Descartar ${product.name}` }).click();
  await expect(page.getByRole('dialog')).toContainText('Não dá para desfazer.');
  await page.getByRole('button', { name: 'Descartar item' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} descartado.`);
  await expect(rows).toHaveCount(1);
  await page.getByRole('tab', { name: 'Arquivo' }).click();
  await expect(rows.filter({ hasText: 'Lote L-8' }).getByText('Descartado')).toBeVisible();
});
