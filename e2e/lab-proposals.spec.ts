import { expect, test } from '@playwright/test';
import { db } from './training-support';
import { api, signUpCustomer } from './support';

// 001/FR-040, AC-040.2, AC-040.3 (XNU-176): the sealed lab result proposal — the upload keeps
// the reading for 5 days, the confirm records the proposal origin, and the scheduled expiry
// deletes what expired. Real screens, real API, real Postgres.

const jobSecret = process.env.JOB_SECRET ?? '';

const report = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Length 1 >>\nstream\n'
  + 'BT (Colesterol total: 185 mg/dL) Tj ET\nBT (Coleta 2026-12-10) Tj ET\n'
  + 'endstream\nendobj\n',
  'latin1',
);

const uploadReport = async (page: import('@playwright/test').Page) => {
  await page.getByLabel('Arquivo do exame (PDF, JPEG, PNG ou WebP, até 5 MB)').setInputFiles({
    name: 'exame.pdf', mimeType: 'application/pdf', buffer: report,
  });
  await expect(page.getByRole('status'))
    .toHaveText('Proposta guardada por 5 dias. Confirme os valores para salvar o exame.');
};

test('AC-040.2 upload keeps the sealed proposal and the confirm records the origin', async ({ page, request }) => {
  test.setTimeout(180_000);
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Exames' }).first().click();
  await expect(page.getByLabel('Membro')).not.toHaveValue('');

  await uploadReport(page);
  const proposal = page.getByTestId('proposal-row');
  await expect(proposal).toHaveCount(1);
  await expect(proposal).toContainText('Colesterol total 185 mg/dL');
  await expect(proposal).toContainText('vale até');
  // Nothing became a result yet (AC-040.1).
  await expect(page.getByTestId('exam-row')).toHaveCount(0);

  await proposal.getByRole('button', { name: 'Confirmar' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Data de coleta')).toHaveValue('10/12/2026');
  await expect(dialog.getByLabel('Analito')).toHaveValue('Colesterol total');
  await dialog.getByRole('button', { name: 'Salvar exame' }).click();
  await expect(page.getByRole('status')).toHaveText('Exame salvo.');
  const saved = page.getByTestId('exam-row');
  await expect(saved).toHaveCount(1);
  await expect(saved).toContainText('Proposta');
  await expect(saved).toContainText('Colesterol total 185 mg/dL');
  await expect(page.getByTestId('proposal-row')).toHaveCount(0);
});

test('AC-040.3 the scheduled expiry deletes the expired proposal and its file', async ({ page, request }) => {
  test.setTimeout(180_000);
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Exames' }).first().click();
  await expect(page.getByLabel('Membro')).not.toHaveValue('');

  await uploadReport(page);
  await expect(page.getByTestId('proposal-row')).toHaveCount(1);

  // Five days pass: the proposal expires, and pg_cron's sweep runs (here driven directly).
  // Only this spec writes proposals, so every row in the table belongs to this run.
  const client = await db();
  let remainingFiles = 1;
  try {
    const before = await client.query('SELECT file_id FROM lab_result_proposals');
    const fileIds = before.rows.map((row: { file_id: string }) => row.file_id);
    await client.query(
      "UPDATE lab_result_proposals SET expires_at = now() - interval '1 hour'",
    );
    const sweep = await request.post(`${api}/v1/jobs/exam-proposal-expiry`, {
      headers: { authorization: `Bearer ${jobSecret}` },
      data: {},
    });
    expect(sweep.status()).toBe(200);
    const body = await sweep.json() as { affected: number; failures: number };
    expect(body.failures).toBe(0);
    expect(body.affected).toBeGreaterThanOrEqual(1);
    const proposals = await client.query('SELECT id FROM lab_result_proposals');
    expect(proposals.rowCount).toBe(0);
    const files = await client.query('SELECT id FROM group_files WHERE id = ANY($1::uuid[])', [fileIds]);
    remainingFiles = files.rowCount ?? 0;
  } finally {
    await client.end();
  }
  expect(remainingFiles).toBe(0);
  await page.reload();
  await expect(page.getByTestId('proposal-row')).toHaveCount(0);
  await expect(page.getByTestId('exam-row')).toHaveCount(0);
});
