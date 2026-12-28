import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { lastLink, signUpCustomer } from './support';
import { origins } from './origins';
import { openNewRoutine, openTraining } from './training-support';

// 002/FR-028, FR-029, FR-031: e-mail change and group export on the real settings screen.
// Timeline notes stay the stored string, including JSON-shaped text (XNU-296, AC-031.1).

const password = 'uma frase longa e segura';
const { api } = origins;

test('AC-029.1 an e-mail change without the current password is refused on the real screen', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = await signUpCustomer(page, request);
  const signed = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password },
  });
  expect(signed.status()).toBe(200);
  const access = (await signed.json() as { accessToken: string }).accessToken;
  const refused = await request.post(`${api}/v1/app/auth/change-email`, {
    headers: { authorization: `Bearer ${access}` },
    data: { email: `api-${randomUUID()}@example.test` },
  });
  expect(refused.status()).toBe(400);
  await page.goto('/configuracoes');
  const next = `novo-${randomUUID()}@example.test`;
  await page.getByLabel('Novo e-mail').fill(next);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  const current = page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual');
  await expect(current).toHaveJSProperty('validity.valueMissing', true);
  await expect(page.getByRole('status')).toHaveCount(0);
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${next}` } });
  const { messages } = await search.json() as { messages: unknown[] };
  expect(messages).toHaveLength(0);
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('AC-029.1 the owner changes the e-mail after the current password and confirms the new address', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = await signUpCustomer(page, request);
  const next = `novo-${randomUUID()}@example.test`;
  await page.goto('/configuracoes');
  await page.getByLabel('Novo e-mail').fill(next);
  await page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual').fill(password);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('e-mail novo');
  await page.goto(await lastLink(request, next, 'confirmar-email'));
  await expect(page.getByText('E-mail alterado')).toBeVisible();
  const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, {
      params: { query: `to:${email}` },
    });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    const texts = await Promise.all(messages.map(async (message) => {
      const body = await request.get(`${mailpit}/api/v1/message/${message.ID}`);
      return (await body.json() as { Text: string }).Text;
    }));
    return texts.some((text) => text.includes('O e-mail da sua conta x-nurse foi alterado'));
  }).toBe(true);
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(next);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('FR-029 a replaced e-mail confirmation link cannot confirm the newer address', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = await signUpCustomer(page, request);
  const first = `primeiro-${randomUUID()}@example.test`;
  const second = `segundo-${randomUUID()}@example.test`;
  await page.goto('/configuracoes');
  await page.getByLabel('Novo e-mail').fill(first);
  await page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual').fill(password);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('e-mail novo');
  const stale = await lastLink(request, first, 'confirmar-email');
  await page.getByLabel('Novo e-mail').fill(second);
  await page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual').fill(password);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('e-mail novo');
  await page.goto(stale);
  await expect(page.getByText('Link inválido ou expirado')).toBeVisible();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
  await page.goto(await lastLink(request, second, 'confirmar-email'));
  await expect(page.getByText('E-mail alterado')).toBeVisible();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(second);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('FR-029 another account can claim an address after the pending request expires', async ({ page, browser, request }) => {
  test.setTimeout(180_000);
  const first = await signUpCustomer(page, request);
  const claimed = `livre-${randomUUID()}@example.test`;
  await page.goto('/configuracoes');
  await page.getByLabel('Novo e-mail').fill(claimed);
  await page.locator('form').filter({ has: page.getByLabel('Novo e-mail') })
    .getByLabel('Senha atual').fill(password);
  await page.getByRole('button', { name: 'Alterar e-mail' }).click();
  await expect(page.getByRole('status')).toContainText('e-mail novo');
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await owner.query(
      `UPDATE account_tokens
          SET expires_at = now() - interval '1 minute'
        WHERE kind = 'email_change'
          AND intended_email = $1`,
      [claimed],
    );
  } finally {
    await owner.end();
  }
  const context = await browser.newContext();
  try {
    const secondPage = await context.newPage();
    await signUpCustomer(secondPage, request);
    await secondPage.goto('/configuracoes');
    await secondPage.getByLabel('Novo e-mail').fill(claimed);
    await secondPage.locator('form').filter({ has: secondPage.getByLabel('Novo e-mail') })
      .getByLabel('Senha atual').fill(password);
    await secondPage.getByRole('button', { name: 'Alterar e-mail' }).click();
    await expect(secondPage.getByRole('status')).toContainText('e-mail novo');
    await secondPage.goto(await lastLink(request, claimed, 'confirmar-email'));
    await expect(secondPage.getByText('E-mail alterado')).toBeVisible();
    await secondPage.goto('/entrar');
    await secondPage.getByLabel('E-mail').fill(claimed);
    await secondPage.getByLabel('Senha', { exact: true }).fill(password);
    await secondPage.getByRole('button', { name: 'Entrar' }).click();
    await expect(secondPage).toHaveURL(/\/hoje$/u);
  } finally {
    await context.close();
  }
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(first);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
});

test('AC-031.1 the owner exports the group once after the current password', async ({ page, request }) => {
  test.setTimeout(180_000);
  const email = await signUpCustomer(page, request);
  await openTraining(page);
  await openNewRoutine(page);
  await page.getByTestId('routine-title-Minha rotina').click();
  await page.getByTestId('day-0-add-line').click();
  await page.getByTestId('pick-search').fill('Remada curvada');
  await page.getByTestId('pick-remada-curvada').click();
  await page.getByTestId('save-routine').click();
  await expect(page).toHaveURL(/\/treinos\/plano$/u);

  await page.getByRole('link', { name: 'Exames' }).first().click();
  await expect(page.getByLabel('Membro')).not.toHaveValue('');
  await page.getByLabel('Arquivo do exame (PDF, JPEG, PNG ou WebP, até 5 MB)').setInputFiles({
    name: 'exame.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(
      '%PDF-1.4\n1 0 obj << /Length 1 >>\nstream\n'
      + 'BT (Colesterol total: 185 mg/dL) Tj ET\nBT (Coleta 2026-12-10) Tj ET\n'
      + 'endstream\nendobj\n',
      'latin1',
    ),
  });
  await expect(page.getByRole('status'))
    .toHaveText('Proposta guardada por 5 dias. Confirme os valores para salvar o exame.');
  const proposal = page.getByTestId('proposal-row');
  await expect(proposal).toHaveCount(1);
  await proposal.getByRole('button', { name: 'Confirmar' }).click();
  const examDialog = page.getByRole('dialog');
  await examDialog.getByRole('button', { name: 'Salvar exame' }).click();
  await expect(page.getByRole('status')).toHaveText('Exame salvo.');
  await expect(page.getByTestId('exam-row')).toHaveCount(1);

  await page.getByRole('link', { name: 'Nutrição' }).first().click();
  await expect(page).toHaveURL(/\/nutricao$/u);
  await page.getByTestId('nutrition-nav-evolucao').click();
  await expect(page.getByTestId('chosen-day')).toBeVisible();
  await page.getByTestId('mark-text').fill('123');
  await page.getByTestId('mark-save').click();
  await expect(page.getByTestId('mark-note').filter({ hasText: '123' })).toBeVisible();
  const jsonNote = '{"kind":"note","text":"keep"}';
  await page.getByTestId('mark-text').fill(jsonNote);
  await page.getByTestId('mark-save').click();
  await expect(page.getByTestId('mark-note').filter({ hasText: jsonNote })).toBeVisible();
  await page.getByTestId('mark-text').fill('null');
  await page.getByTestId('mark-save').click();
  await expect(page.getByTestId('mark-note').filter({ hasText: 'null' })).toBeVisible();
  await page.getByTestId('mark-text').fill('"texto"');
  await page.getByTestId('mark-save').click();
  await expect(page.getByTestId('mark-note').filter({ hasText: '"texto"' })).toBeVisible();

  await page.getByTestId('nutrition-nav-avaliacao').click();
  await page.getByRole('tab', { name: 'Ficha' }).click();
  await page.getByTestId('assessment-open-history').click();
  await page.getByTestId('assessment-history').fill('Gastrite tratada em 2024');
  await page.getByTestId('assessment-save').click();
  await expect(page.getByText('Ficha salva')).toBeVisible();

  await page.goto('/configuracoes');
  await page.getByRole('button', { name: 'Exportar dados' }).click();
  const dialog = page.getByRole('dialog', { name: 'Exportar dados do grupo' });
  await dialog.getByLabel('Senha atual').fill(password);
  const issued = page.waitForResponse((response) => (
    response.url().includes('/v1/app/group/export') && response.request().method() === 'POST'
  ));
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Baixar' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('grupo.json');
  const path = await file.path();
  if (path === null) {
    throw new Error('export download missing');
  }
  const exported = JSON.parse(await readFile(path, 'utf8')) as {
    members: unknown[];
    files: { bytesBase64: string }[];
    records: {
      group: unknown[];
      labResults: unknown[];
      cycleEstimates: unknown[];
      routineDays: { label?: string }[];
      nutritionGrants: unknown[];
      routineWindows: unknown[];
      timelineMarks: { text?: unknown; text_sealed?: string }[];
      nutritionAssessments: { answers?: { history?: string }; answers_sealed?: string }[];
    };
  };
  expect(exported.members.length).toBeGreaterThan(0);
  expect(exported.files.length).toBeGreaterThan(0);
  expect(exported.records.group.length).toBeGreaterThan(0);
  expect(exported.records.cycleEstimates).toEqual([]);
  expect(exported.records.routineDays.length).toBeGreaterThan(0);
  expect(exported.records.routineDays.map((row) => row.label)).toContain('Dia A');
  expect(exported.records.nutritionGrants).toEqual([]);
  expect(exported.records.routineWindows.length).toBeGreaterThan(0);
  expect(exported.records.timelineMarks.map((row) => row.text)).toEqual([
    '123',
    jsonNote,
    'null',
    '"texto"',
  ]);
  expect(exported.records.timelineMarks.every((row) => row.text_sealed === undefined)).toBe(true);
  expect(exported.records.timelineMarks.every((row) => typeof row.text === 'string')).toBe(true);
  expect(exported.records.timelineMarks.every((row) => row.text_sealed === undefined)).toBe(true);
  expect(exported.records.nutritionAssessments[0]?.answers).toEqual(
    expect.objectContaining({ history: 'Gastrite tratada em 2024' }),
  );
  expect(typeof exported.records.nutritionAssessments[0]?.answers).toBe('object');
  expect(exported.records.nutritionAssessments[0]?.answers_sealed).toBeUndefined();
  await expect(page.getByRole('status')).toContainText('Exportação baixada');

  const link = await (await issued).json() as { token: string };
  const signed = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password },
  });
  expect(signed.status()).toBe(200);
  const access = (await signed.json() as { accessToken: string }).accessToken;
  const again = await request.get(`${api}/v1/app/group/export/${link.token}`, {
    headers: { authorization: `Bearer ${access}` },
  });
  expect(again.status()).toBe(404);
  const owner = new pg.Client({
    connectionString: process.env.MIGRATION_DATABASE_URL,
  });
  await owner.connect();
  try {
    const audit = await owner.query(
      "SELECT action FROM audit_events WHERE action = 'group-export'",
    );
    expect(audit.rowCount).toBeGreaterThan(0);
  } finally {
    await owner.end();
  }
});
