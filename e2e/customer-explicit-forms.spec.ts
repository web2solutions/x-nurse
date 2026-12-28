import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// Every customer form sends the value that is visible in the field. Empty does not become
// 08:00, zero, or today. Real screens, real API, real Postgres.

test('customer forms start empty and name every field (explicit values)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28,
  });
  await signUpCustomer(page, request);

  await page.goto('/estimativa');
  await expect(page.getByLabel('Dose')).toHaveValue('');
  await expect(page.getByRole('button', { name: '500 mcg' })).toHaveCount(0);
  await expect(page.getByText('Exemplo: 500 mcg.')).toBeVisible();

  await page.goto('/pedidos');
  await expect(page.getByLabel('mg por unidade')).toHaveValue('');

  await page.goto('/nutricao?parte=dia');
  // 014/FR-013: the product never fills in an amount of water for the member.
  await page.getByTestId('water-goal-open').click();
  await expect(page.getByTestId('water-goal')).toHaveValue('');

  await page.goto('/exames');
  await expect(page.getByLabel('Analito').first()).toBeVisible();
  await expect(page.getByLabel('Valor').first()).toBeVisible();
  await expect(page.getByLabel('Unidade').first()).toBeVisible();

  await page.goto('/perfil');
  await expect(page.getByLabel('Sexo biológico')).toHaveValue('');
  await expect(page.locator('#sexo-biologico')).toBeVisible();
  await expect(page.locator('#altura')).toBeVisible();

  await page.goto('/estoque');
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await expect(page.getByLabel('Protocolo')).toHaveValue('');
  await page.getByLabel('Protocolo').click();
  await expect(page.getByRole('option', { name: 'Abrir um ciclo avulso' })).toHaveCount(1);
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await row.getByRole('button', { name: 'Reconstituir' }).click();
  const reconstitution = page.getByRole('dialog');
  await expect(reconstitution.getByLabel('Volume do diluente (ml)')).toHaveValue('');
  await expect(reconstitution.getByLabel('Data da reconstituição')).toHaveValue('');
  await reconstitution.getByLabel('Volume do diluente (ml)').fill('2');
  await reconstitution.getByLabel('Data da reconstituição').fill('2026-12-01');
  await reconstitution.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} reconstituído.`);

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await page.getByRole('button', { name: 'Novo protocolo' }).click();
  const editor = page.getByRole('dialog');
  await expect(editor.getByLabel('Horário', { exact: true })).toHaveValue('');
  await expect(editor.getByLabel('Segundo horário')).toHaveValue('');
  await expect(editor.getByLabel('Intervalo (dias)')).toHaveValue('');
  await editor.getByRole('button', { name: 'Cancelar' }).click();

  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  await expect(page.getByRole('dialog').getByLabel('Horário', { exact: true })).toHaveValue('');
  await expect(page.getByRole('dialog').getByLabel('Dose (mg)')).toHaveValue('');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  await page.getByRole('button', { name: 'Uso avulso' }).click();
  const use = page.getByRole('dialog');
  await expect(use.getByLabel('Item em uso')).toHaveValue('');
  await expect(use.getByLabel('Dose (mg)')).toHaveValue('');
  await use.getByRole('button', { name: 'Cancelar' }).click();

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Encerrar conta' }).click();
  await expect(page.getByRole('dialog')).toContainText('Apaga a conta');
  await page.getByRole('button', { name: 'Voltar' }).click();
  await expect(page).toHaveURL(/\/configuracoes$/u);
});
