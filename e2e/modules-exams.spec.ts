import { expect, test } from '@playwright/test';
import { api, signUpCustomer } from './support';
import choose from './choice';

// 012 (FR-020, FR-021): the Exames screen files typed and PDF results by hand, checks the
// testosterone unit, and downloads the stored file through the signed grant. Real screens, real
// API, real Postgres.

const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n', 'utf8');

test('AC-020.1 AC-020.2 AC-020.3 typed and PDF results, unit check, edit, download, delete', async ({ page, request }) => {
  test.setTimeout(180_000);
  await signUpCustomer(page, request);
  const today = new Date().toLocaleDateString('en-CA');

  await page.getByRole('link', { name: 'Exames' }).first().click();
  // The member picker fills itself from the group; saving before it does misses the member.
  await expect(page.getByLabel('Membro')).not.toHaveValue('');
  await page.getByLabel('Data de coleta').fill(today);
  await page.getByLabel('Analito').fill('Testosterona total');
  await page.getByLabel('Valor').fill('612');
  await page.getByLabel('Unidade').fill('ng/dL');
  await page.getByRole('button', { name: 'Salvar exame' }).click();
  await expect(page.getByRole('status')).toHaveText('Exame salvo.');
  const typed = page.getByTestId('exam-row').filter({ hasText: 'Testosterona total' });
  await expect(typed).toContainText('612');
  await expect(typed).toContainText('Digitado');

  // Testosterone in a unit the table does not know is refused at the screen (AC-020.2).
  await page.getByLabel('Data de coleta').fill(today);
  await page.getByLabel('Analito').fill('Testosterona total');
  await page.getByLabel('Valor').fill('6');
  await page.getByLabel('Unidade').fill('mg/dL');
  await page.getByRole('button', { name: 'Salvar exame' }).click();
  await expect(page.getByRole('alert')).toHaveText('Testosterona total aceita só ng/dL, ng/mL ou nmol/L.');

  // A PDF result carries its file, downloaded through the one-hour grant (decision 0025).
  await choose(page.getByLabel('Origem'), 'pdf');
  await page.getByLabel('Data de coleta').fill(today);
  await page.getByLabel('Analito').fill('Colesterol total');
  await page.getByLabel('Valor').fill('185');
  await page.getByLabel('Unidade').fill('mg/dL');
  await page.getByLabel('Arquivo PDF (até 5 MB)').setInputFiles({
    name: 'exame.pdf', mimeType: 'application/pdf', buffer: pdf,
  });
  await page.getByRole('button', { name: 'Salvar exame' }).click();
  await expect(page.getByRole('status')).toHaveText('Exame salvo.');
  const scanned = page.getByTestId('exam-row').filter({ hasText: 'Colesterol total' });
  await expect(scanned).toHaveCount(1);
  await scanned.getByRole('button', { name: 'Abrir' }).click();
  const detail = page.getByRole('dialog');
  const href = await detail.getByTestId('exam-file').getAttribute('href');
  expect(href).toContain('/v1/app/files/');
  expect(href).toContain('grant=');
  const url = href!.startsWith('http') ? href! : `${api}${href}`;
  const file = await request.get(url);
  expect(file.status()).toBe(200);
  expect(await file.body()).toEqual(pdf);

  // Editing replaces the analytes; deleting removes the result and its file (AC-020.3).
  await detail.getByRole('button', { name: /fechar|close/iu }).click();
  await typed.getByRole('button', { name: 'Abrir' }).click();
  await detail.getByRole('button', { name: 'Editar valores' }).click();
  await detail.getByLabel('Valor').fill('648');
  await detail.getByRole('button', { name: 'Salvar valores' }).click();
  await expect(page.getByRole('status')).toHaveText('Valores atualizados.');
  await expect(detail).toContainText('648');
  await detail.getByRole('button', { name: /fechar|close/iu }).click();
  await scanned.getByRole('button', { name: 'Abrir' }).click();
  await detail.getByRole('button', { name: 'Excluir exame' }).click();
  await expect(page.getByRole('status')).toHaveText('Exame removido, com o arquivo dele.');
  await expect(page.getByTestId('exam-row')).toHaveCount(1);

  // The grant of the deleted PDF no longer opens anything.
  const gone = await request.get(url);
  expect(gone.status()).toBe(404);
});
