import { spawnSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';

import { origins, ptSite } from './origins';

// Shared helpers of the 007 end-to-end specs: real screens, real API, real Postgres.

const { api, backoffice, site } = origins;
export {
  api, backoffice, site, ptSite,
};
export const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
export const memberPassword = 'uma frase longa e segura';
export const operatorPassword = 'operator long password';
export const jobSecret = process.env.JOB_SECRET ?? '';

export type Db = pg.Client;

export function newEmail(tag: string): string {
  return `e2e-${tag}-${randomUUID()}@example.test`;
}

/** A connection as the migration owner, for seeds and assertions the API never exposes. */
export async function db(): Promise<Db> {
  const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await client.connect();
  return client;
}

// 024/T-018, 002/FR-021. All workers in this slice use one loopback address.
// Coordinate fixture resets with rate-limit assertions, without locking API writes.
const ATTEMPT_LOCK_KEY = 700_021;

export async function resetAttempts(client: Db, verify?: () => Promise<void>): Promise<void> {
  await client.query('SELECT pg_advisory_lock($1::bigint)', [ATTEMPT_LOCK_KEY]);
  try {
    await client.query('DELETE FROM auth_attempts');
    await verify?.();
  } finally {
    await client.query('SELECT pg_advisory_unlock($1::bigint)', [ATTEMPT_LOCK_KEY]);
  }
}

export async function withAttemptWindow(verify: () => Promise<void>): Promise<void> {
  const client = await db();
  try {
    await resetAttempts(client, verify);
  } finally {
    await client.end();
  }
}

/**
 * 007/FR-009: product_launch is ONE row every public training and food page reads, and CI
 * runs the suite on parallel workers, so one spec flipping the switch can land in the middle
 * of another spec's page load. A launch-dependent test holds this advisory lock for its whole
 * body and sets the state it needs inside the critical section, serializing the switch across
 * workers; the state returns to off when the section ends, the resting state every suite
 * expects. Every product_launch write in the e2e suites goes through this helper — an
 * unlocked write would interleave into another worker's critical section.
 */
const LAUNCH_LOCK_KEY = 700_009;

export async function withLaunchState<T>(launched: boolean, work: () => Promise<T>): Promise<T> {
  const client = await db();
  try {
    await client.query('SELECT pg_advisory_lock($1::bigint)', [LAUNCH_LOCK_KEY]);
    await client.query('UPDATE product_launch SET launched = $1', [launched]);
    return await work();
  } finally {
    await client.query('UPDATE product_launch SET launched = false').catch(() => undefined);
    await client.query('SELECT pg_advisory_unlock($1::bigint)', [LAUNCH_LOCK_KEY]).catch(() => undefined);
    await client.end().catch(() => undefined);
  }
}

/** Signs a member up through the API and confirms the account from the real Mailpit e-mail. */
export async function signUpMember(
  request: APIRequestContext,
  email: string,
  timeZone = 'America/Sao_Paulo',
): Promise<void> {
  const up = await request.post(`${api}/v1/app/auth/sign-up`, {
    data: { email, password: memberPassword, timeZone },
  });
  expect(up.status()).toBe(202);
  let token = '';
  await expect.poll(async () => {
    const search = await request.get(`${mailpit}/api/v1/search`, { params: { query: `to:${email}` } });
    const { messages } = await search.json() as { messages: { ID: string }[] };
    if (messages.length === 0) {
      return '';
    }
    const message = await request.get(`${mailpit}/api/v1/message/${messages[0]!.ID}`);
    const { Text } = await message.json() as { Text: string };
    token = /\/confirmar#([\w-]+)/u.exec(Text)?.[1] ?? '';
    return token;
  }, { timeout: 15_000 }).not.toBe('');
  const confirm = await request.post(`${api}/v1/app/auth/confirm`, { data: { token } });
  expect(confirm.status()).toBe(200);
}

/** The bearer credential of a confirmed member, for API-level setup and assertions. */
export async function memberToken(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password: memberPassword },
  });
  expect(res.status()).toBe(200);
  const body = await res.json() as { accessToken: string };
  return body.accessToken;
}

export function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

/** Signs the member in on the real screen so the app holds the session in memory. */
export async function signInMemberUi(page: Page, email: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel(/^(E-mail|Email)$/u).fill(email);
  await page.getByLabel(/^(Senha|Password)$/u, { exact: true }).fill(memberPassword);
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/u }).click();
  await expect(page).toHaveURL(/\/hoje$/u);
}

/** Opens the training area from the shell, so every screen test crosses the real navigation. */
export async function openTraining(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Treinos' }).first().click();
  await expect(page).toHaveURL(/\/treinos$/u);
}

/** Opens the routine builder from Meus planos (016/FR-020), where every plan starts. */
export async function openNewRoutine(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Seções de treino' }).getByRole('link', { name: 'Meus planos' }).click();
  await expect(page).toHaveURL(/\/treinos\/planos$/u);
  await page.getByTestId('plans-own').click();
  await expect(page).toHaveURL(/\/treinos\/rotinas\/nova$/u);
}

export async function accountId(client: Db, email: string): Promise<string> {
  const { rows } = await client.query<{ id: string }>('SELECT id FROM accounts WHERE email = $1', [email]);
  expect(rows).toHaveLength(1);
  return rows[0]!.id;
}

/**
 * Puts the second account in the first one's group, as accepting an invite would (001).
 * The member row moves with the account and stops being owner, so the one-owner index holds
 * and the legal gate can resolve the customer in the new group (003/FR-024).
 */
export async function shareGroup(
  client: Db,
  ownerEmail: string,
  memberEmail: string,
): Promise<void> {
  await client.query(
    `UPDATE members
     SET group_id = (SELECT group_id FROM accounts WHERE email = $1),
         role = 'partner'
     WHERE account_id = (SELECT id FROM accounts WHERE email = $2)`,
    [ownerEmail, memberEmail],
  );
  await client.query(
    'UPDATE accounts SET group_id = (SELECT group_id FROM accounts WHERE email = $1) WHERE email = $2',
    [ownerEmail, memberEmail],
  );
}

export function createOperator(roles: string): string {
  const email = `e2e-training-${randomUUID()}@example.test`;
  const created = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('packages/adapters/src/operator-cli.ts'),
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: {
        ...process.env,
        OPERATOR_EMAIL: email,
        OPERATOR_PASSWORD: operatorPassword,
        OPERATOR_ROLES: roles,
      },
      stdio: 'pipe',
      encoding: 'utf8',
    },
  );
  expect(created.status, created.stderr ?? '').toBe(0);
  return email;
}

/** Signs a role without a second factor in on the backoffice and opens the training screen. */
export async function signInOperatorUi(page: Page, email: string): Promise<void> {
  await page.goto(`${backoffice}/entrar`);
  const form = page.getByLabel('E-mail');
  const desk = page.getByTestId('operator-email');
  await expect(form.or(desk)).toBeVisible();
  if (await form.isVisible()) {
    await form.fill(email);
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Exercícios' }).first().click();
  await expect(page).toHaveURL(/\/medicina-esportiva\/exercicios$/u);
}

/** RFC 6238 code for a base32 secret, as an authenticator app computes it. */
export function totp(secret: string, at = new Date()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/gu)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! % 16;
  return String((digest.readUInt32BE(offset) % 0x80000000) % 1_000_000).padStart(6, '0');
}

/**
 * Signs a super admin in on the backoffice: password, second-factor enrollment with a fresh
 * code, then the training screen (003/FR-002).
 */
export async function signInSuperAdminUi(page: Page, email: string): Promise<void> {
  await page.goto(`${backoffice}/entrar`);
  const form = page.getByLabel('E-mail');
  const desk = page.getByTestId('operator-email');
  await expect(form.or(desk)).toBeVisible();
  if (await form.isVisible()) {
    await form.fill(email);
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('heading', { name: 'Ative a verificação em duas etapas' })).toBeVisible();
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('Código').fill(totp(secret));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Exercícios' }).first().click();
  await expect(page).toHaveURL(/\/medicina-esportiva\/exercicios$/u);
}

export type SeedLine = {
  exerciseName: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  restSeconds?: number | null;
};
export type SeedDay = { label: string; lines: SeedLine[] };

/** Inserts a catalog program with days and lines, as an import would. */
export async function seedProgram(
  client: Db,
  program: { title: string; sourceKey?: string; externalId?: string; days: SeedDay[] },
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO programs (id, title, source_key, external_id)
     VALUES ($1, $2, $3, $4)`,
    [id, program.title, program.sourceKey ?? 'e2e', program.externalId ?? randomUUID()],
  );
  await program.days.reduce<Promise<unknown>>(async (chain, day, dayAt) => {
    await chain;
    const dayId = randomUUID();
    await client.query(
      'INSERT INTO program_days (id, program_id, position, label) VALUES ($1, $2, $3, $4)',
      [dayId, id, dayAt, day.label],
    );
    return day.lines.reduce<Promise<unknown>>(async (lineChain, line, lineAt) => {
      await lineChain;
      await client.query(
        `INSERT INTO program_exercises
           (id, day_id, position, exercise_name, set_count, rep_low, rep_high, rest_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          randomUUID(), dayId, lineAt, line.exerciseName, line.setCount,
          line.repLow, line.repHigh, line.restSeconds ?? null,
        ],
      );
      return undefined;
    }, Promise.resolve());
  }, Promise.resolve());
  return id;
}

/** Inserts a library exercise; the muscle is what a work set snapshots for the volume. The
 * shared database keeps earlier runs, so an existing row with the same name answers its id;
 * a catalog row (016) keeps its own muscle. */
export async function seedExercise(
  client: Db,
  exercise: { name: string; muscle?: string | null; confirmed?: boolean },
): Promise<string> {
  const id = randomUUID();
  const normalized = exercise.name.trim().toLowerCase().replace(/-/gu, ' ').replace(/\s+/gu, ' ');
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO library_exercises (id, name, normalized_name, primary_muscle, muscle_confirmed)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (normalized_name) DO UPDATE SET
       primary_muscle = EXCLUDED.primary_muscle, muscle_confirmed = EXCLUDED.muscle_confirmed
     WHERE library_exercises.slug IS NULL
     RETURNING id`,
    [id, exercise.name, normalized, exercise.muscle ?? null, exercise.confirmed ?? false],
  );
  if (rows[0]) return rows[0].id;
  // A catalog exercise (016) is never rewritten by a test; its id is answered as it is.
  const kept = await client.query<{ id: string }>(
    'SELECT id FROM library_exercises WHERE normalized_name = $1',
    [normalized],
  );
  return kept.rows[0]!.id;
}

/** Runs the draft-sweep job through its route, as the scheduler does (007/AC-003.5). */
export async function sweepDrafts(request: APIRequestContext): Promise<number> {
  const res = await request.post(`${api}/v1/jobs/training-drafts`, {
    headers: { authorization: `Bearer ${jobSecret}` },
  });
  expect(res.status()).toBe(200);
  const body = await res.json() as { swept: number };
  return body.swept;
}

/** Opens a draft through the API and answers its id, for tests whose focus is elsewhere. */
export async function openDraft(request: APIRequestContext, token: string): Promise<string> {
  const res = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(token),
    data: {},
  });
  expect(res.status()).toBe(201);
  const body = await res.json() as { id: string };
  return body.id;
}

/** Logs one set through the API, for sessions a test needs but does not inspect. */
export async function logSet(
  request: APIRequestContext,
  token: string,
  sessionId: string,
  set: Record<string, unknown>,
): Promise<void> {
  const res = await request.post(`${api}/v1/app/training/sessions/${sessionId}/sets`, {
    headers: bearer(token),
    data: set,
  });
  expect(res.status()).toBe(201);
}

/** Completes a session through the API. */
export async function completeSession(
  request: APIRequestContext,
  token: string,
  sessionId: string,
): Promise<void> {
  const res = await request.post(`${api}/v1/app/training/sessions/${sessionId}/complete`, {
    headers: bearer(token),
    data: {},
  });
  expect(res.status()).toBe(200);
}

/** Writes a program change set to a temp file and answers its path. */
export function changeSetFile(programs: unknown[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'xn-import-'));
  const file = join(dir, 'change-set.json');
  writeFileSync(file, JSON.stringify({ programs }));
  return file;
}

/** Runs the real import command against the real database; answers both output streams — the
 * CLI writes its summary to stderr. Bun invokes the locked CLI directly. */
export function importPrograms(file: string, extraEnv: Record<string, string> = {}): string {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('packages/adapters/src/import-programs-cli.ts', [file]),
    {
      cwd: root, env: { ...process.env, ...extraEnv }, stdio: 'pipe', encoding: 'utf8',
    },
  );
  return `${result.stdout ?? ''}${result.stderr ?? ''}exit:${result.status ?? '?'}`;
}

type CatalogFile = { exercises: { slug: string; namePt: string; primaryMuscle: string }[] };
const catalogFile = JSON.parse(readFileSync(
  fileURLToPath(new URL('../packages/adapters/data/exercises.json', import.meta.url)),
  'utf8',
)) as CatalogFile;

/** The catalog row of an exercise, by slug, as the migration loads it (016/FR-001). */
export function catalogEntry(slug: string): CatalogFile['exercises'][number] {
  const entry = catalogFile.exercises.find((one) => one.slug === slug);
  if (!entry) throw new Error(`no catalog exercise ${slug}`);
  return entry;
}

const kilos = (text: string): number => Number(text.replace(/\s*kg$/u, '').replace(/\./gu, '').replace(',', '.'));

/** Moves a stepper to a value by its buttons, the only way the screen takes a number. */
type BigStep = { up: string; down: string; by: number };

async function stepTo(page: Page, testId: string, target: number, big?: BigStep): Promise<void> {
  const read = async () => kilos(await page.getByTestId(testId).innerText());
  /* eslint-disable no-await-in-loop -- each tap waits for the value it changes */
  for (let guard = 0; guard < 400; guard += 1) {
    const now = await read();
    if (Math.abs(now - target) < 1e-9) return;
    if (big && target - now >= big.by) await page.getByTestId(big.up).click();
    else if (big && now - target >= big.by) await page.getByTestId(big.down).click();
    else await page.getByTestId(`${testId}-${now < target ? 'up' : 'down'}`).click();
    await expect.poll(read).not.toBe(now);
  }
  /* eslint-enable no-await-in-loop */
  throw new Error(`stepper ${testId} did not reach ${target}`);
}

/**
 * Logs one extra set on the session screen by taps only (016/FR-012): the exercise from the
 * catalog picker, the load and reps by steppers, the kind, RPE, and bi-set by chips.
 */
export async function composeSet(page: Page, set: {
  slug: string; loadKg: number; reps: number; kind?: string; rpe?: number; superset?: string;
}): Promise<void> {
  const entry = catalogEntry(set.slug);
  await page.getByTestId('set-exercise').click();
  await page.getByTestId(`pick-muscle-${entry.primaryMuscle}`).click();
  await page.getByTestId(`pick-${set.slug}`).click();
  await expect(page.getByTestId('set-exercise-chosen')).toContainText(entry.namePt);
  await stepTo(page, 'set-load', set.loadKg, { up: 'set-load-plus10', down: 'set-load-minus10', by: 10 });
  await stepTo(page, 'set-reps', set.reps);
  await page.getByTestId(`set-kind-${set.kind ?? 'work'}`).click();
  if (set.rpe !== undefined) await page.getByTestId(`set-rpe-${set.rpe}`).click();
  if (set.superset !== undefined) await page.getByTestId(`set-superset-${set.superset}`).click();
}
