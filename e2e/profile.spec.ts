import { createHash, randomBytes } from 'node:crypto';
import {
  access, copyFile, mkdir, readFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import { expect, test } from './lake-custody';
import { member } from './nutrition-support';
import { shareGroup } from './training-support';
import { identity, projection } from './lake-projection';
import { signUpCustomer } from './support';
import choose from './choice';
// The local CLI has no package entry point; the e2e proof calls its production exporter.
// eslint-disable-next-line import/no-relative-packages, import/extensions
import LocalCatalog from '../tools/lake/src/export.ts';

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
  await choose(page.getByLabel('Sexo biológico'), 'female');
  await page.getByLabel('Data de nascimento').fill('1990-04-30');
  await choose(page.getByLabel('Nível de atividade'), 'active');
  await choose(page.getByLabel('Tipo de treino'), 'weight_training');
  await page.getByLabel('Objetivos').fill('Ganhar massa magra');
  await page.getByLabel('Observações de saúde').fill('Alergia a dipirona');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByRole('status')).toHaveText('Perfil salvo.');

  // Read back after a reload: the values came from the API, not from the form.
  await page.reload();
  await expect(page.getByLabel('Nome de exibição')).toHaveValue('Ana Lima');
  await expect(page.getByLabel('Peso (kg)')).toHaveValue('72,5');
  await expect(page.getByLabel('Altura (cm)')).toHaveValue('168');
  await expect(page.getByLabel('Sexo biológico')).toHaveValue('Feminino');
  await expect(page.getByLabel('Data de nascimento')).toHaveValue('30/04/1990');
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
  await page.goto(`${new URL(page.url()).origin}/nutricao/avaliacao`);
  await expect(page.getByTestId('data-sex')).toHaveValue('Feminino');
  await expect(page.getByTestId('data-height')).toHaveValue('168');
  await expect(page.getByTestId('settings-activity')).toHaveValue('Ativo');
  const saved = page.waitForResponse((response) => response.url().includes('/v1/app/nutrition/profile')
    && response.request().method() !== 'GET');
  await page.getByTestId('data-others').locator('summary').click();
  await choose(page.getByTestId('settings-activity'), 'athlete');
  await page.getByTestId('data-save').click();
  expect((await saved).ok()).toBe(true);
  await page.goto(`${new URL(page.url()).origin}/perfil`);
  await expect(page.getByLabel('Nível de atividade')).toHaveValue('Atleta');
  await expect(page.getByLabel('Objetivos')).toHaveValue('Ganhar massa magra');
});

// 034/T-005 AC-012.1–3. Check the actual sealed projection after each change.
test('lake consent is separate, opt-in only and revocable', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Meu perfil' }).first().click();
  const consent = page.getByRole('checkbox', { name: /Autorizo o uso/ });
  await expect(consent).not.toBeChecked();
  await page.getByLabel('Peso (kg)').fill('72,5');
  const other = await member(request, 'lake-other');
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    await shareGroup(owner, email, other.email);
    const subject = await identity(email);
    const partner = await identity(other.email);
    const save = async (enabled: boolean) => {
      await consent.setChecked(enabled);
      const submit = page.getByRole('button', { name: 'Salvar perfil' });
      if (enabled) {
        // 034/FR-012. Hold the real write open while a second submission is attempted.
        await owner.query('BEGIN');
        try {
          await owner.query('SELECT 1 FROM profiles WHERE member_id=$1 FOR UPDATE', [subject.member]);
          await submit.click();
          await expect(consent).toBeDisabled();
          await expect(submit).toBeDisabled();
          await submit.evaluate((button) => button.closest('form')?.requestSubmit());
        } finally {
          await owner.query('ROLLBACK');
        }
      } else await submit.click();
      await expect(page.getByRole('status')).toHaveText('Perfil salvo.');
      await expect(consent).toBeEnabled();
      await page.reload();
      await expect(consent).toBeChecked({ checked: enabled });
      const rows = await projection(subject);
      expect(rows).toHaveLength(enabled ? 1 : 0);
      if (enabled) expect(rows[0]?.sealed).not.toContain('72.5');
      expect(await projection(partner, subject.member)).toHaveLength(0);
    };
    await save(false);
    await save(true);
    await save(false);

    // 034/FR-012. Lose the response only after the real API commits the opt-in.
    await consent.check();
    await page.route('**/v1/app/profile', async (route) => {
      expect(route.request().method()).toBe('PUT');
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort('failed');
    }, { times: 1 });
    await page.getByRole('button', { name: 'Salvar perfil' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await projection(subject)).toHaveLength(1);
    await save(false);
    const stored = await owner.query<{ lake_consent: boolean }>('SELECT lake_consent FROM profiles WHERE member_id=$1', [subject.member]);
    expect(stored.rows[0]?.lake_consent).toBe(false);
  } finally {
    await owner.end();
  }
});

// 034/T-009 FR-012 AC-012.2. Materialize first: projection-only revocation is not erasure proof.
test('materialized lake copies are erased on withdrawal and account deletion', async ({ page, request }) => {
  test.setTimeout(180_000);
  const root = process.env.LAKE_CUSTOMER_ROOT;
  if (!root) throw new Error('Missing isolated lake customer root');
  const email = await signUpCustomer(page, request);
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  const copies: string[] = [];
  try {
    await page.getByRole('link', { name: 'Meu perfil' }).first().click();
    const consent = page.getByRole('checkbox', { name: /Autorizo o uso/ });
    await page.getByLabel('Peso (kg)').fill('72,5');
    const materialize = async () => {
      const dir = await LocalCatalog.snapshot(join(root, 'exports'), randomBytes(32), async (statement) => {
        const result = await owner.query(statement);
        return result.rows as object[];
      }, randomBytes(32));
      const source = join(dir, 'customer.sealed');
      expect((await readFile(source)).length).toBeGreaterThan(0);
      await mkdir(join(root, 'customer-zone'), { recursive: true, mode: 0o700 });
      const copy = join(root, 'customer-zone', `${createHash('sha256').update(dir).digest('hex')}.sealed`);
      await copyFile(source, copy);
      copies.push(source, copy);
      await access(source);
      await access(copy);
      expect(await readFile(join(dir, 'products.jsonl'), 'utf8')).not.toContain('72.5');
    };
    const saveConsent = async (enabled: boolean) => {
      await consent.setChecked(enabled);
      await page.getByRole('button', { name: 'Salvar perfil' }).click();
      await expect(page.getByRole('status')).toHaveText('Perfil salvo.');
      await page.reload();
      await expect(consent).toBeChecked({ checked: enabled });
    };

    await saveConsent(true);
    await materialize();
    await saveConsent(false);
    await Promise.all(copies.map((file) => expect(access(file)).rejects.toThrow()));

    await saveConsent(true);
    await materialize();
    await page.goto('/configuracoes');
    await page.getByRole('button', { name: 'Encerrar conta' }).click();
    const dialog = page.getByRole('dialog', { name: 'Encerrar a conta' });
    await dialog.getByLabel('Senha atual').fill('uma frase longa e segura');
    await dialog.getByRole('button', { name: 'Apagar a conta' }).click();
    await expect(page).toHaveURL(/\/entrar$/u);
    await Promise.all(copies.map((file) => expect(access(file)).rejects.toThrow()));
    const remaining = await owner.query(
      'SELECT 1 FROM profiles p JOIN members m ON m.id=p.member_id JOIN accounts a ON a.id=m.account_id WHERE a.email=$1',
      [email],
    );
    expect(remaining.rows).toEqual([]);
  } finally {
    await owner.end();
  }
});

// 034/T-010 FR-012. These journeys hold the custody alone (./lake-custody).
test('034/T-010 an earlier lake consent is bound by the next save, also after a refused binding', async ({ page, request }) => {
  test.setTimeout(180_000);
  const root = process.env.LAKE_CUSTOMER_ROOT;
  if (!root) throw new Error('Missing isolated lake customer root');
  const email = await signUpCustomer(page, request);
  const subject = await identity(email);
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  const bound = async () => (await owner.query<{ identity: string }>(
    'SELECT identity::text AS identity FROM lake_customer_custody',
  )).rows.map((row) => row.identity);
  const authority = async () => JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as {
    identity: string; blocked: boolean;
  };
  try {
    await page.getByRole('link', { name: 'Meu perfil' }).first().click();
    const consent = page.getByRole('checkbox', { name: /Autorizo o uso/ });
    const save = async (weight: string) => {
      await page.getByLabel('Peso (kg)').fill(weight);
      await page.getByRole('button', { name: 'Salvar perfil' }).click();
      await expect(page.getByRole('status')).toHaveText('Perfil salvo.');
      await page.reload();
      await expect(page.getByLabel('Peso (kg)')).toHaveValue(weight);
    };
    await consent.check();
    await save('72,5');
    expect(await bound()).toEqual([(await authority()).identity]);

    // The consent is older than the custody: the profile has it, and the database has no binding.
    await owner.query('DELETE FROM lake_customer_custody');
    try {
      // An interrupted run can have left it.
      await owner.query('ALTER TABLE lake_customer_custody DROP CONSTRAINT IF EXISTS e2e_refuses');
      await owner.query("ALTER TABLE lake_customer_custody ADD CONSTRAINT e2e_refuses CHECK (identity::text = '') NOT VALID");
      await save('73,5');
      expect(await bound()).toEqual([]);
      expect((await authority()).blocked).toBe(false);
    } finally {
      await owner.query('ALTER TABLE lake_customer_custody DROP CONSTRAINT IF EXISTS e2e_refuses');
    }
    await expect(consent).toBeChecked();
    await save('74,5');
    const { identity: known, blocked } = await authority();
    expect(await bound()).toEqual([known]);
    expect(blocked).toBe(false);

    // The bound consent can leave, as any other one.
    await consent.uncheck();
    await save('74,5');
    expect(await projection(subject)).toHaveLength(0);
    expect((await authority()).blocked).toBe(false);
  } finally {
    await owner.end();
  }
});

test('034/T-010 a second close of the same account leaves the custody open for the others', async ({ page, request, browser }) => {
  test.setTimeout(180_000);
  const root = process.env.LAKE_CUSTOMER_ROOT;
  if (!root) throw new Error('Missing isolated lake customer root');
  const email = await signUpCustomer(page, request);
  const blocked = async () => (JSON.parse(await readFile(join(root, 'authority.json'), 'utf8')) as { blocked: boolean }).blocked;
  // The same account is open in two tabs, and both ask for the close.
  const second = await page.context().newPage();
  const ask = async (tab: typeof page) => {
    await tab.goto('/configuracoes');
    await tab.getByRole('button', { name: 'Encerrar conta' }).click();
    const dialog = tab.getByRole('dialog', { name: 'Encerrar a conta' });
    await dialog.getByLabel('Senha atual').fill('uma frase longa e segura');
    return dialog.getByRole('button', { name: 'Apagar a conta' });
  };
  const [first, again] = [await ask(page), await ask(second)];
  await first.click();
  await expect(page).toHaveURL(/\/entrar$/u);
  await again.click();
  // The first close ended the session of both, so the second one stops at the session.
  await expect(second.getByRole('alert')).toHaveText('Sua sessão terminou. Entre de novo.');
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  try {
    expect((await owner.query('SELECT 1 FROM accounts WHERE email=$1', [email])).rows).toEqual([]);
    expect(await blocked()).toBe(false);
  } finally {
    await owner.end();
  }
  // Another person can still consent on the screen.
  const context = await browser.newContext();
  try {
    const other = await context.newPage();
    const subject = await identity(await signUpCustomer(other, request));
    await other.getByRole('link', { name: 'Meu perfil' }).first().click();
    await other.getByLabel('Peso (kg)').fill('72,5');
    await other.getByRole('checkbox', { name: /Autorizo o uso/ }).check();
    await other.getByRole('button', { name: 'Salvar perfil' }).click();
    await expect(other.getByRole('status')).toHaveText('Perfil salvo.');
    expect(await projection(subject)).toHaveLength(1);
  } finally {
    await context.close();
  }
});
