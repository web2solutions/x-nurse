import { expect, test } from '@playwright/test';
import pg from 'pg';
import { signUpCustomer } from './support';

// T-104 (XNU-98, 001/FR-002, AC-002.1, NFR-001, NFR-005, decision 0012): a member saves their
// own profile and reads it back; out-of-range values are refused and nothing changes; the
// health fields reach Postgres sealed. Real screen, real API, real Postgres.

test('AC-002.1 NFR-005 a member saves the profile, reads it back, and out-of-range values are refused', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  await page.getByLabel('Nome de exibição').fill('Ana Lima');
  await page.getByLabel('Celular').fill('+55 11 98888-7777');
  await page.getByLabel('Peso (kg)').fill('72,5');
  await page.getByLabel('Altura (cm)').fill('168');
  await page.getByLabel('Sexo biológico').selectOption('female');
  await page.getByLabel('Data de nascimento').fill('1990-04-30');
  await page.getByLabel('Nível de atividade').selectOption('active');
  await page.getByLabel('Tipo de treino').selectOption('weight_training');
  await page.getByLabel('Objetivos').fill('Ganhar massa magra');
  await page.getByLabel('Observações de saúde').fill('Alergia a dipirona');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');

  // Read back after a reload: the values came from the API, not from the form.
  await page.reload();
  await expect(page.getByLabel('Nome de exibição')).toHaveValue('Ana Lima');
  await expect(page.getByLabel('Peso (kg)')).toHaveValue('72,5');
  await expect(page.getByLabel('Altura (cm)')).toHaveValue('168');
  await expect(page.getByLabel('Sexo biológico')).toHaveValue('female');
  await expect(page.getByLabel('Data de nascimento')).toHaveValue('1990-04-30');
  await expect(page.getByLabel('Objetivos')).toHaveValue('Ganhar massa magra');
  await expect(page.getByLabel('Observações de saúde')).toHaveValue('Alergia a dipirona');

  // Out of range: weight above 700 kg, goals above 500 and notes above 1000 characters.
  await page.getByLabel('Peso (kg)').fill('700,1');
  await page.getByLabel('Objetivos').fill('g'.repeat(501));
  await page.getByLabel('Observações de saúde').fill('n'.repeat(1001));
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Revise: peso (acima de 0 e até 700 kg); objetivos (até 500 caracteres); observações de saúde (até 1000 caracteres).',
  );
  await page.reload();
  await expect(page.getByLabel('Peso (kg)')).toHaveValue('72,5');
  await expect(page.getByLabel('Objetivos')).toHaveValue('Ganhar massa magra');

  // The member list shows the display name, and Postgres holds only ciphertext for health fields.
  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await expect(page.getByTestId('member-row').first()).toContainText('Ana Lima');
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    const { rows } = await owner.query<{ sealed: string; mobile_phone: string }>(
      `SELECT p.sealed::text AS sealed, p.mobile_phone FROM profiles p
         JOIN members m ON m.id = p.member_id JOIN accounts a ON a.id = m.account_id
       WHERE a.email = $1`,
      [email],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.mobile_phone).toBe('+55 11 98888-7777');
    expect(rows[0]!.sealed).toMatch(/^v1\./u);
    expect(rows[0]!.sealed).not.toMatch(/72\.5|168|female|1990|massa|dipirona/u);
  } finally {
    await owner.end();
  }

  // Decision 0012: nutrition reads the same sealed profile, and a change made there shows here.
  await page.goto(`${new URL(page.url()).origin}/nutricao/ajustes`);
  const nutritionProfile = page.getByRole('region', { name: 'Perfil' });
  await expect(nutritionProfile).toContainText('Sexo: Feminino');
  await expect(nutritionProfile).toContainText('Altura: 168 cm');
  await expect(page.getByTestId('settings-activity')).toHaveValue('active');
  const saved = page.waitForResponse((response) => response.url().includes('/v1/app/nutrition/profile')
    && response.request().method() !== 'GET');
  await page.getByTestId('settings-activity').selectOption('athlete');
  expect((await saved).ok()).toBe(true);
  await page.goto(`${new URL(page.url()).origin}/perfil`);
  await expect(page.getByLabel('Nível de atividade')).toHaveValue('athlete');
  await expect(page.getByLabel('Objetivos')).toHaveValue('Ganhar massa magra');
});
