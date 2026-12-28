import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';

import {
  api, backoffice, bearer, createOperator, db, type Db,
  memberPassword, memberToken, newEmail, signUpMember, site, totp,
} from './training-support';

// Shared helpers of the 008 end-to-end specs: food seeds, the import CLI, operator tokens.

export {
  api, backoffice, bearer, db, memberToken, newEmail, signUpMember, site,
};
export { ptSite } from './origins';
export {
  accountId, resetAttempts, shareGroup, createOperator, signInMemberUi, totp,
} from './training-support';
export type { Db } from './training-support';

export type Member = { email: string; token: string };

/** A confirmed member with its bearer token. */
export async function member(request: APIRequestContext, tag: string): Promise<Member> {
  const email = newEmail(tag);
  await signUpMember(request, email);
  return { email, token: await memberToken(request, email) };
}

/** Writes the profile inputs the target and body-fat formulas read (008/FR-005). */
export async function setProfile(
  request: APIRequestContext,
  token: string,
  profile: {
    biologicalSex?: 'male' | 'female' | 'other' | null;
    birthDay?: string | null;
    heightCm?: number | null;
    activity?: 'sedentary' | 'moderate' | 'active' | 'athlete' | null;
  },
): Promise<void> {
  const res = await request.put(`${api}/v1/app/nutrition/profile`, {
    headers: bearer(token),
    data: {
      biologicalSex: profile.biologicalSex ?? null,
      birthDay: profile.birthDay ?? null,
      heightCm: profile.heightCm ?? null,
      activity: profile.activity ?? null,
    },
  });
  expect(res.status()).toBe(200);
}

/** Logs a body weight through the training route (007), which the target reads. */
export async function logWeight(
  request: APIRequestContext,
  token: string,
  weightKg: number,
): Promise<void> {
  const res = await request.post(`${api}/v1/app/training/weight`, {
    headers: bearer(token),
    data: { weightKg },
  });
  expect(res.status()).toBe(201);
}

/** Patches the nutrition settings through the member route. */
export async function patchSettings(
  request: APIRequestContext,
  token: string,
  patch: Record<string, unknown>,
): Promise<number> {
  const res = await request.put(`${api}/v1/app/nutrition/settings`, {
    headers: bearer(token),
    data: patch,
  });
  return res.status();
}

export type SeedFoodInput = {
  namePt?: string | null;
  nameEn?: string | null;
  category?: string;
  servingUnit?: 'g' | 'scoop' | 'unit';
  servingSizeGrams?: number;
  servingMarkedDefault?: boolean;
  flags?: string[];
  retired?: boolean;
  /** Working nutrients; the snapshot starts as the same values unless given. */
  nutrients?: Record<string, number | null>;
  snapshot?: Record<string, number | null>;
  sourceId?: string;
  confirmedFields?: string[];
  /** The reviewed diets of the food; left out, the food has no review (023/FR-004). */
  diets?: string[];
};

/**
 * Picks an option of a choice of the food list (023/FR-002). A press made before React starts is
 * lost, so this one repeats until the address follows.
 */
export async function chooseFood(page: Page, label: string, option: RegExp, address: RegExp) {
  await expect(async () => {
    if (address.test(page.url())) return;
    const field = page.getByRole('combobox', { name: new RegExp(`^${label}`, 'u') });
    if (await field.getAttribute('aria-expanded') !== 'true') await field.click({ timeout: 1_000 });
    await page.getByRole('option', { name: option }).click({ timeout: 1_000 });
    await expect(page).toHaveURL(address, { timeout: 3_000 });
  }).toPass();
}

/** Inserts a shared food with its nutrient rows, as an import would; answers the food id. */
export async function seedFood(
  client: import('./training-support').Db,
  food: SeedFoodInput,
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO foods
       (id, name_pt, name_en, category, retired, flags, serving_unit, serving_size_grams,
        serving_marked_default, snapshot_serving_unit, snapshot_serving_size_grams, diets)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      id,
      food.namePt ?? null,
      food.nameEn ?? null,
      food.category ?? 'Outros',
      food.retired ?? false,
      food.flags ?? [],
      food.servingUnit ?? 'g',
      food.servingSizeGrams ?? 100,
      food.servingMarkedDefault ?? false,
      food.servingUnit ?? 'g',
      food.servingSizeGrams ?? 100,
      food.diets ?? null,
    ],
  );
  if (food.sourceId) {
    await client.query(
      'INSERT INTO food_source_ids (source_id, food_id) VALUES ($1, $2)',
      [food.sourceId, id],
    );
  }
  const working = food.nutrients ?? {};
  const snapshot = food.snapshot ?? working;
  await Object.keys({ ...snapshot, ...working }).reduce<Promise<unknown>>(
    async (chain, nutrient) => {
      await chain;
      return client.query(
        'INSERT INTO food_nutrients (food_id, nutrient, snapshot, working) VALUES ($1, $2, $3, $4)',
        [
          id,
          nutrient,
          snapshot[nutrient] ?? null,
          working[nutrient] ?? null,
        ],
      );
    },
    Promise.resolve(),
  );
  await (food.confirmedFields ?? []).reduce<Promise<unknown>>(async (chain, field) => {
    await chain;
    return client.query(
      'INSERT INTO food_confirmations (food_id, field) VALUES ($1, $2)',
      [id, field],
    );
  }, Promise.resolve());
  return id;
}

/** Logs a diary meal through the member route; answers the entry id. */
export async function logMeal(
  request: APIRequestContext,
  token: string,
  foodId: string,
  quantity: number,
  unit: 'g' | 'oz' | 'lb' | 'scoop' | 'unit',
): Promise<string> {
  const res = await request.post(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(token),
    data: { foodId, quantity, unit },
  });
  expect(res.status()).toBe(201);
  const body = await res.json() as { id: string };
  return body.id;
}

/** Support enrolls the second factor before a session token exists (003/FR-002). */
let cachedSupport: string | undefined;

export async function supportToken(request: APIRequestContext): Promise<string> {
  if (cachedSupport) return cachedSupport;
  const email = createOperator('support');
  const first = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email, password: 'operator long password' },
  });
  expect(first.status(), await first.text()).toBe(200);
  const enroll = await first.json() as { status: string; ticket: string; secret: string };
  expect(enroll.status).toBe('enroll');
  const enrolled = await request.post(`${api}/v1/admin/auth/enroll`, {
    data: { ticket: enroll.ticket, code: totp(enroll.secret) },
  });
  expect(enrolled.status(), await enrolled.text()).toBe(200);
  cachedSupport = (await enrolled.json() as { token: string }).token;
  return cachedSupport;
}

/** An operator invitation starts the professional account (025/FR-015). */
export async function inviteProfessional(
  request: APIRequestContext,
  email: string,
  name: string,
  extra: Record<string, string> = {},
): Promise<void> {
  const token = await supportToken(request);
  const invited = await request.post(`${api}/v1/admin/professional-invitations`, {
    headers: bearer(token),
    data: {
      email,
      name,
      kind: extra.kind ?? 'nutritionist',
      country: extra.country ?? 'BR',
      authority: extra.authority ?? 'CRN',
      registration: extra.registration ?? '12345',
    },
  });
  expect(invited.status()).toBe(202);
}

/** Customer account with an approved professional registration (027). */
export async function readyProfessional(
  request: APIRequestContext,
  email: string,
  name: string,
  extra: Record<string, string> = {},
): Promise<string> {
  await inviteProfessional(request, email, name, extra);
  await signUpMember(request, email);
  const client = await db();
  try {
    const approved = await client.query(
      `UPDATE professional_accounts p
          SET account_id = a.id,
              status = 'approved',
              decided_at = now()
         FROM accounts a
        WHERE a.email = p.email AND p.email = $1`,
      [email],
    );
    expect(approved.rowCount).toBe(1);
  } finally {
    await client.end();
  }
  return memberToken(request, email);
}

/** Signs a professional in on the customer screen (032/FR-001, 033). */
export async function signInProfessionalUi(page: Page, email: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel(/^(E-mail|Email)$/u).fill(email);
  await page.getByLabel(/^(Senha|Password)$/u, { exact: true }).fill(memberPassword);
  await page.getByRole('button', { name: /^(Entrar|Sign in)$/u }).click();
  // On a phone the address is inside the closed menu, so it is in the page and not visible.
  await expect(page.getByTestId('signed-in-email')).toBeAttached({ timeout: 20_000 });
}

/** The bearer token of an operator signed in through the admin route (003/FR-002). */
export async function operatorToken(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email, password: 'operator long password' },
  });
  expect(res.status()).toBe(200);
  const body = await res.json() as { status: string; token?: string };
  expect(body.status).toBe('signed_in');
  return body.token!;
}

/** Opens the member nutrition area from the shell, crossing the real navigation. */
export async function openNutrition(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Nutrição' }).first().click();
  await expect(page).toHaveURL(/\/nutricao$/u);
}

/** Signs a catalog editor in on the backoffice and opens the food screen (008/T-105). */
export async function signInCatalogEditorUi(page: Page, email: string): Promise<void> {
  await page.goto(`${backoffice}/entrar`);
  const form = page.getByLabel('E-mail');
  const desk = page.getByTestId('operator-email');
  await expect(form.or(desk)).toBeVisible();
  if (await form.isVisible()) {
    await form.fill(email);
    await page.getByLabel('Senha').fill('operator long password');
    await page.getByRole('button', { name: 'Continuar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Alimentos' }).first().click();
  await expect(page).toHaveURL(/\/nutricao\/alimentos$/u);
}

/** The food desk pages 25 rows. A named row is found by search (009/FR-019). */
export async function findFood(page: Page, name: string, foodId: string): Promise<void> {
  await page.getByLabel('Buscar', { exact: true }).fill(name);
  await expect(page.getByTestId(`food-row-${foodId}`)).toBeVisible();
}

/** Provenance and estimates sit on the opened food row. */
export async function openFoodRow(page: Page, foodId: string): Promise<void> {
  const detail = page.getByTestId(`food-detail-${foodId}`);
  if (await detail.isVisible()) return;
  await page.getByTestId(`food-row-${foodId}`)
    .getByRole('button', { name: 'Abrir linha' })
    .click();
  await expect(detail).toBeVisible();
}

const foodFactFields: Record<string, string> = {
  Calorias: 'calories',
  Proteína: 'protein',
  Cálcio: 'calcium',
  'Vitamina A': 'vitaminA',
  'Vitamina B9': 'vitaminB9',
  'Vitamina C': 'vitaminC',
  'Índice glicêmico': 'glycemicIndex',
};

/** The provenance panel shows one chosen fact. */
export async function openFoodFact(page: Page, foodId: string, factLabel: string): Promise<void> {
  const field = foodFactFields[factLabel];
  if (field === undefined) {
    throw new Error(`unknown food fact ${factLabel}`);
  }
  await openFoodRow(page, foodId);
  const panel = page.getByTestId(`provenance-panel-${foodId}`);
  if (!await panel.isVisible()) {
    await page.getByTestId(`provenance-${foodId}`).click();
  }
  await expect(panel).toBeVisible();
  await panel.getByTestId(`food-fact-${field}`).click();
  await expect(panel.locator('h2')).toContainText(factLabel);
}

// 024/T-017: the committed seed and several subsets share food source IDs.
// Serialize shared imports and temporary mutations through their restoration.
export async function withFoodCatalogWrite<T>(work: (client: Db) => T | Promise<T>): Promise<T> {
  const client = await db();
  try {
    await client.query('SELECT pg_advisory_lock($1::bigint)', [700_017]);
    const result = await work(client);
    return result;
  } finally {
    // This dedicated connection owns the session lock, including on CLI failure.
    await client.end();
  }
}

function severPgClient(client: Db): void {
  const { connection } = client as { connection?: { stream?: { destroy(): void } } };
  connection?.stream?.destroy();
  client.end().catch(() => undefined);
}

type CatalogLockPlaywrightTimeout = {
  timeout: number;
  _deadline?: () => { deadline: number };
};

/**
 * Arms abort for `holdRecipeCatalog`. In `beforeAll`, pass the same milliseconds as
 * `test.setTimeout` — Playwright 1.65 does not refresh `testInfo.timeout` or `_deadline`
 * there. In a test body, pass `test.info()` so the timer tracks the remaining test time.
 */
export function recipeCatalogLockTimeout(
  waitBudget: number | CatalogLockPlaywrightTimeout,
): {
    signal: AbortSignal;
    cancel: () => void;
  } {
  let remainingMs: number;
  if (typeof waitBudget === 'number') {
    remainingMs = waitBudget;
  } else {
    // Playwright 1.65: internal deadline = remaining test time (monotonic).
    // eslint-disable-next-line no-underscore-dangle
    const playwrightDeadline = waitBudget._deadline?.().deadline;
    remainingMs = playwrightDeadline !== undefined
      ? Math.floor(playwrightDeadline - performance.now())
      : waitBudget.timeout;
  }
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    throw new Error('Playwright left no time to wait for the recipe catalog lock.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('Recipe catalog lock wait timed out.'));
  }, remainingMs);
  return {
    signal: controller.signal,
    cancel: () => clearTimeout(timer),
  };
}

/**
 * Keeps the recipe catalog to one suite and answers how to let it go. The import retires a
 * recipe that is not in its file (029/T-022), and a recipe of another suite changes the counts.
 * The connection owns the lock, so a worker that dies releases it.
 */
export async function holdRecipeCatalog(signal?: AbortSignal): Promise<() => Promise<void>> {
  const client = await db();
  let abandoned = false;
  const abortError = () => signal?.reason ?? new Error('Recipe catalog lock wait aborted.');
  const dropSession = async (): Promise<void> => {
    try {
      await client.end();
    } catch {
      // Hook timeout may race with lock grant; ending must not throw outward.
    }
  };
  if (signal?.aborted) {
    severPgClient(client);
    throw abortError();
  }
  let lockHeld = false;
  let onAbort: (() => void) | undefined;
  const aborted = signal ? new Promise<never>((_, reject) => {
    const finish = () => {
      if (lockHeld) {
        return;
      }
      abandoned = true;
      severPgClient(client);
      reject(abortError());
    };
    onAbort = finish;
    signal.addEventListener('abort', finish, { once: true });
  }) : null;
  try {
    await (aborted
      ? Promise.race([client.query('SELECT pg_advisory_lock($1::bigint)', [700_029]), aborted])
      : client.query('SELECT pg_advisory_lock($1::bigint)', [700_029]));
    lockHeld = true;
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    if (abandoned) {
      severPgClient(client);
      throw abortError();
    }
  } catch (error) {
    if (onAbort) signal?.removeEventListener('abort', onAbort);
    if (!abandoned) severPgClient(client);
    throw error;
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    await dropSession();
  };
}

/** Writes a food snapshot file to a temp dir and answers its path (008/FR-018). */
export function foodSnapshotFile(rows: unknown[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'xn-foods-'));
  const file = join(dir, 'snapshot.json');
  writeFileSync(file, JSON.stringify(rows));
  return file;
}

/** Runs the real food import command; answers both streams plus the exit code. The summary
 * JSON goes to stderr, as the program import does. */
export function importFoods(file: string, extraEnv: Record<string, string> = {}): string {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('packages/adapters/src/import-foods-cli.ts', [file]),
    {
      cwd: root, env: { ...process.env, ...extraEnv }, stdio: 'pipe', encoding: 'utf8',
    },
  );
  return `${result.stdout ?? ''}${result.stderr ?? ''}exit:${result.status ?? '?'}`;
}

/** Reads the current nutrition local day in a time zone, as the server computes it. */
export function localDayIn(timeZone: string, at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Seeds several catalog foods over one connection; answers their ids in order. */
export async function seedFoods(foods: readonly SeedFoodInput[]): Promise<string[]> {
  const client = await db();
  try {
    return await foods.reduce<Promise<string[]>>(async (chain, food) => (
      [...await chain, await seedFood(client, food)]
    ), Promise.resolve([]));
  } finally {
    await client.end();
  }
}

export type DayBody = {
  localDay: string;
  today: string;
  entries: {
    id: string; foodName: string; grams: number; mealSlot: string | null;
    nutrients: Record<string, number>;
  }[];
  consumed: { calories: number };
  target: { calories: number } | null;
};

/** The nutrition day as the API answers it, the source every screen is compared with. */
export async function readDay(
  request: APIRequestContext,
  token: string,
  day?: string,
): Promise<DayBody> {
  const query = day === undefined ? '' : `?day=${day}`;
  const res = await request.get(`${api}/v1/app/nutrition/day${query}`, { headers: bearer(token) });
  expect(res.status()).toBe(200);
  return await res.json() as DayBody;
}

/** Logs foods into a meal of a day through the member route; answers the response status. */
export async function logInto(
  request: APIRequestContext,
  token: string,
  localDay: string,
  mealSlot: string,
  items: readonly { foodId: string; grams: number }[],
): Promise<number> {
  const res = await request.post(`${api}/v1/app/nutrition/diary/meals`, {
    headers: bearer(token),
    data: {
      localDay,
      mealSlot,
      eatenAt: null,
      items: items.map(({ foodId, grams }) => ({
        foodId, ownFoodId: null, quantity: grams, unit: 'g',
      })),
    },
  });
  return res.status();
}

/** Moves a calendar day written as YYYY-MM-DD. */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Opens one tab of a nutrition shell. */
export async function openShellTab(page: Page, name: string | RegExp): Promise<void> {
  await page.getByRole('tab', { name }).click();
}

/** Leaves the fill dialog that follows diet activation. */
export async function skipDietFill(page: Page): Promise<void> {
  const skip = page.getByTestId('diet-fill-skip');
  await skip.waitFor({ state: 'visible' });
  await skip.click();
}

/** Opens the logger from the day screen, on a wide or a narrow viewport. */
export async function openLogger(page: Page, slot: string): Promise<void> {
  const add = page.getByTestId(`meal-add-${slot}`);
  if (!(await add.isVisible())) {
    await page.getByRole('tab', { name: 'Refeições' }).click();
  }
  await add.click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

/** Finds a food by name in the open logger and adds it to the meal being written. */
export async function pickFood(page: Page, foodId: string, name: string): Promise<void> {
  await page.getByTestId('nutrition-food-search').fill(name);
  await page.getByRole('dialog').getByTestId(`nutrition-food-${foodId}`).click();
  await expect(page.getByTestId(`nutrition-item-${foodId}`)).toHaveCount(1);
}
