import { expect, test } from '@playwright/test';
import { signUpCustomer } from './support';
import choose from './choice';

// 012 (FR-010, FR-011): the Progresso screen saves one weight per day, draws the chart, and
// attaches photos that compare side by side. Real screens, real API, real Postgres.

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('AC-010.1 AC-011.1 weights, photos, and the side-by-side compare', async ({ page, request }) => {
  test.setTimeout(180_000);
  await signUpCustomer(page, request);
  const today = new Date().toLocaleDateString('en-CA');
  const earlier = new Date(Date.now() - 7 * 86_400_000).toLocaleDateString('en-CA');

  await page.getByRole('link', { name: 'Progresso' }).first().click();
  // The member picker fills itself from the group; saving before it does misses the member.
  await expect(page.getByLabel('Membro')).not.toHaveValue('');
  await page.getByLabel('Dia').fill(earlier);
  await page.getByLabel('Peso (kg)').fill('71');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.getByRole('status')).toHaveText('Peso salvo.');

  await page.getByLabel('Dia').fill(today);
  await page.getByLabel('Peso (kg)').fill('70.5');
  await page.getByLabel('Nota').fill('pós-treino');
  await page.getByRole('button', { name: 'Salvar peso' }).click();
  await expect(page.getByRole('status')).toHaveText('Peso salvo.');

  const records = page.getByTestId('record-row');
  await expect(records).toHaveCount(2);
  await expect(records.filter({ hasText: '70,5' }).getByText('pós-treino')).toBeVisible();
  await expect(page.getByTestId('weight-chart')).toBeVisible();

  // Two photos on the newest record; the compare opens once two are selected (AC-011.1).
  const record = records.filter({ hasText: '70,5' });
  const attach = async (angle: 'front' | 'side') => {
    await record.getByRole('button', { name: 'Anexar foto' }).click();
    const dialog = page.getByRole('dialog');
    await choose(dialog.getByLabel('Ângulo'), angle);
    await dialog.getByLabel('Arquivo (JPEG, PNG ou WebP, até 5 MB)').setInputFiles({
      name: `evolucao-${angle}.png`, mimeType: 'image/png', buffer: png,
    });
    await dialog.getByRole('button', { name: 'Anexar foto' }).click();
    await expect(page.getByRole('status')).toHaveText('Foto anexada.');
  };
  await attach('front');
  await attach('side');
  await expect(record.locator('img')).toHaveCount(2);

  // The checkbox is sr-only inside the photo label; clicking the photo toggles it.
  await record.getByRole('img', { name: /Foto de Frente/u }).click();
  await record.getByRole('img', { name: /Foto de Lado/u }).click();
  await expect(page.getByTestId('compare-open')).toHaveText('Comparar (2)');
  await page.getByTestId('compare-open').click();
  const compare = page.getByRole('dialog');
  await expect(compare.getByTestId('compare-grid').locator('img')).toHaveCount(2);
  await compare.getByRole('button', { name: /fechar|close/iu }).click();

  // Deleting the day removes the record and its photos (AC-010.2).
  await record.getByRole('button', { name: 'Excluir' }).click();
  await expect(page.getByRole('status')).toHaveText('Registro removido, com as fotos dele.');
  await expect(page.getByTestId('record-row')).toHaveCount(1);
});
