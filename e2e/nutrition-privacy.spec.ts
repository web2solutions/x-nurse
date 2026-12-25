import { randomUUID } from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type APIRequestContext } from '@playwright/test';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import {
  accountId, api, bearer, db, localDayIn, logMeal, member, memberToken, newEmail,
  patchSettings, resetAttempts, seedFood, setProfile, shareGroup, signInMemberUi,
  type Member,
} from './nutrition-support';
import { origins } from './origins';

// 008/T-116: privacy — the owner share, refusals, the local day, clean logs, export,
// and deletion. Real API, real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

/** Owner and member of one group, with a seeded food and the member's account id. */
async function groupPair(request: APIRequestContext): Promise<{
  owner: Member;
  a: Member;
  aId: string;
  foodId: string;
}> {
  const owner = await member(request, 'priv-owner');
  const a = await member(request, 'priv-a');
  const client = await db();
  let aId = '';
  let foodId = '';
  try {
    await shareGroup(client, owner.email, a.email);
    aId = await accountId(client, a.email);
    foodId = await seedFood(client, {
      namePt: 'Privacidade e2e',
      category: 'Outros',
      nutrients: { calories: 100, protein: 10 },
    });
  } finally {
    await client.end();
  }
  return {
    owner, a, aId, foodId,
  };
}

test('AC-015.1 sharing off: the owner is denied the diary and no meal leaks', async ({ request }) => {
  test.setTimeout(120_000);
  const {
    owner, a, aId, foodId,
  } = await groupPair(request);
  await logMeal(request, a.token, foodId, 100, 'g');

  const denied = await request.get(
    `${api}/v1/app/nutrition/shared/${aId}/diary?day=${localDayIn('America/Sao_Paulo')}`,
    { headers: bearer(owner.token) },
  );
  expect(denied.status()).toBe(403);
  const body = await denied.text();
  expect(body).not.toContain('entries');
  expect(body).not.toContain('Privacidade e2e');
});

test('AC-015.2 sharing on: the diary is visible and measurements stay out of reach', async ({ request }) => {
  test.setTimeout(120_000);
  const {
    owner, a, aId, foodId,
  } = await groupPair(request);
  await logMeal(request, a.token, foodId, 100, 'g');
  const share = await request.put(`${api}/v1/app/training/share`, {
    headers: bearer(a.token),
    data: { shareWithOwner: true },
  });
  expect(share.status()).toBe(200);

  const allowed = await request.get(
    `${api}/v1/app/nutrition/shared/${aId}/diary?day=${localDayIn('America/Sao_Paulo')}`,
    { headers: bearer(owner.token) },
  );
  expect(allowed.status()).toBe(200);
  const diary = await allowed.json() as { entries: { foodName: string }[] };
  expect(diary.entries).toHaveLength(1);
  expect(diary.entries[0]!.foodName).toBe('Privacidade e2e');

  // No shared-measurements route exists; the member route serves only the caller.
  const measurements = await request.get(
    `${api}/v1/app/nutrition/shared/${aId}/measurements`,
    { headers: bearer(owner.token) },
  );
  expect(measurements.status()).toBeGreaterThanOrEqual(400);
});

test('AC-015.3 nobody logs a meal for a member without an account', async ({ request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'ghost');
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Fantasma e2e',
      category: 'Outros',
      nutrients: { calories: 100 },
    });
  } finally {
    await client.end();
  }

  const attempt = await request.post(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(a.token),
    data: {
      foodId, quantity: 100, unit: 'g', memberId: 'membro-sem-conta',
    },
  });
  expect(attempt.status()).toBe(403);

  const diary = await request.get(`${api}/v1/app/nutrition/diary`, { headers: bearer(a.token) });
  const { entries } = await diary.json() as { entries: unknown[] };
  expect(entries).toHaveLength(0);
});

const memberPassword = 'uma frase longa e segura';
const mailpit = process.env.MAILPIT_URL ?? 'http://127.0.0.1:8025';
const frozenApiStopMs = 5_000;

/** Instant at 02:30 UTC that is already in the past, so tokens stay usable on the live API. */
function pastHalfPastTwoUtc(now = Date.now()): string {
  const today = new Date(now).toISOString().slice(0, 10);
  const todayAt = `${today}T02:30:00.000Z`;
  if (Date.parse(todayAt) <= now) {
    return todayAt;
  }
  const yesterday = new Date(now - 86_400_000).toISOString().slice(0, 10);
  return `${yesterday}T02:30:00.000Z`;
}

function signalFrozenApiTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) {
    return;
  }
  try {
    if (process.platform === 'win32') {
      child.kill(signal);
      return;
    }
    process.kill(-child.pid, signal);
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ESRCH') {
      throw error;
    }
  }
}

async function stopFrozenApi(child: ChildProcess, origin: string): Promise<void> {
  signalFrozenApiTree(child, 'SIGTERM');
  await new Promise<void>((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signalFrozenApiTree(child, 'SIGKILL');
      resolve();
    }, frozenApiStopMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  const deadline = Date.now() + frozenApiStopMs;
  /* eslint-disable no-await-in-loop -- poll until the frozen API port is free */
  while (Date.now() < deadline) {
    try {
      await fetch(`${origin}/v1/health`);
    } catch {
      return;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }
  throw new Error(`frozen API still answered at ${origin} after cleanup`);
}

const e2eSiteRefreshSecret = process.env.SITE_REFRESH_SECRET
  ?? 'e2e-local-only-site-refresh-secret-0123456789abcdef';

function collectFrozenApiOutput(child: ChildProcess): () => string {
  let output = '';
  child.stdout?.resume();
  child.stderr?.setEncoding('utf8');
  child.stderr?.on('data', (chunk: string) => {
    output += chunk;
  });
  return () => output;
}

async function waitForHealth(
  origin: string,
  child: ChildProcess,
  output: () => string,
): Promise<void> {
  const deadline = Date.now() + 45_000;
  /* eslint-disable no-await-in-loop -- poll until the frozen API answers */
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`frozen API exited before becoming healthy at ${origin}: ${output()}`);
    }
    try {
      const response = await fetch(`${origin}/v1/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // The process is still starting.
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
  }
  throw new Error(`frozen API did not become healthy at ${origin}: ${output()}`);
}

async function withFrozenApi<T>(at: string, work: (origin: string) => Promise<T>): Promise<T> {
  const tooling = new EngineeringProcess();
  const port = 3216 + Number(process.env.E2E_PORT_OFFSET ?? '0');
  const origin = `http://127.0.0.1:${port}`;
  const frozen = fileURLToPath(new URL('./frozen-clock.mjs', import.meta.url));
  const launched = tooling.api({
    ...process.env,
    API_PORT: String(port),
    API_ORIGIN: origin,
    APP_ORIGIN: origins.web,
    BACKOFFICE_ORIGIN: origins.backoffice,
    APP_URL: origins.web,
    SITE_URL: origins.site,
    ALLOWED_ORIGINS: [origins.web, origins.backoffice, origins.site].join(','),
    ATTEMPT_LIMIT_SCALE: '50',
    GUIDE_SEED: 'off',
    E2E_FROZEN_NOW: at,
    NODE_OPTIONS: `--import ${frozen}`,
    MAILPIT_URL: mailpit,
    // Playwright injects this default into the main API because CI has no .env.
    // The frozen API is a second process and must receive the same secret, or boot fails.
    SITE_REFRESH_SECRET: e2eSiteRefreshSecret,
  });
  const child: ChildProcess = spawn(launched.command, {
    cwd: launched.cwd,
    env: launched.env,
    shell: true,
    detached: process.platform !== 'win32',
    stdio: 'pipe',
  });
  const output = collectFrozenApiOutput(child);
  try {
    await test.step('AC-015.4/frozen-time', () => waitForHealth(origin, child, output));
    return await work(origin);
  } finally {
    await stopFrozenApi(child, origin);
  }
}

async function signUpOn(request: APIRequestContext, origin: string, email: string): Promise<void> {
  const up = await request.post(`${origin}/v1/app/auth/sign-up`, {
    data: { email, password: memberPassword, timeZone: 'America/Sao_Paulo' },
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
  const confirm = await request.post(`${origin}/v1/app/auth/confirm`, { data: { token } });
  expect(confirm.status()).toBe(200);
}

async function tokenOn(request: APIRequestContext, origin: string, email: string): Promise<string> {
  const res = await request.post(`${origin}/v1/app/auth/sign-in`, {
    data: { email, password: memberPassword },
  });
  expect(res.status()).toBe(200);
  return (await res.json() as { accessToken: string }).accessToken;
}

test('AC-015.4 a meal logged near midnight lands on the local day that is ending', async ({ page, request }) => {
  test.setTimeout(180_000);
  const at = pastHalfPastTwoUtc();
  const ending = localDayIn('America/Sao_Paulo', new Date(at));
  const nextLocal = localDayIn('America/Sao_Paulo', new Date(Date.parse(at) + 30 * 60_000));
  expect(ending).not.toBe(nextLocal);
  expect(new Date(at).getUTCHours()).toBe(2);
  expect(new Date(at).getUTCMinutes()).toBe(30);

  const foodName = `Fuso e2e ${randomUUID()}`;
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: foodName,
      category: 'Outros',
      nutrients: { calories: 100 },
    });
  } finally {
    await client.end();
  }

  const email = newEmail('tz');
  await withFrozenApi(at, (origin) => test.step('AC-015.4/write', async () => {
    await signUpOn(request, origin, email);
    const token = await tokenOn(request, origin, email);
    const log = await request.post(`${origin}/v1/app/nutrition/diary`, {
      headers: bearer(token),
      data: { foodId, quantity: 50, unit: 'g' },
    });
    expect(log.status()).toBe(201);
  }));

  await test.step('AC-015.4/storage', async () => {
    const stored = await db();
    try {
      const account = await accountId(stored, email);
      const rows = await stored.query<{ local_day: string }>(
        'SELECT local_day::text FROM diary_entries WHERE account_id = $1',
        [account],
      );
      expect(rows.rows).toHaveLength(1);
      expect(rows.rows[0]!.local_day.slice(0, 10)).toBe(ending);
    } finally {
      await stored.end();
    }
  });
  await test.step('AC-015.4/sign-in', () => signInMemberUi(page, email));
  await test.step('AC-015.4/screen', async () => {
    await page.goto(`/nutricao?dia=${ending}`);
    await expect(page.getByText(foodName)).toBeVisible();
  });
  await test.step('AC-015.4/read', async () => {
    const live = await memberToken(request, email);
    const endingDay = await request.get(`${api}/v1/app/nutrition/diary?day=${ending}`, {
      headers: bearer(live),
    });
    expect((await endingDay.json() as { entries: unknown[] }).entries).toHaveLength(1);
    const nextDay = await request.get(`${api}/v1/app/nutrition/diary?day=${nextLocal}`, {
      headers: bearer(live),
    });
    expect((await nextDay.json() as { entries: unknown[] }).entries).toHaveLength(0);
  });
});

test('AC-015.5 the request log of a meal has neither the food name nor a nutrient amount', async ({ request }) => {
  test.setTimeout(120_000);
  const logFile = process.env.API_LOG_FILE ?? '';
  expect(logFile).not.toBe('');
  writeFileSync(logFile, '');

  const a = await member(request, 'logless');
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Nome secreto e2e 987',
      category: 'Outros',
      nutrients: { calories: 987, protein: 654 },
    });
  } finally {
    await client.end();
  }
  await logMeal(request, a.token, foodId, 100, 'g');

  await expect.poll(() => readFileSync(logFile, 'utf8')).toContain('/v1/app/nutrition/diary 201');
  const log = readFileSync(logFile, 'utf8');
  expect(log).not.toContain('Nome secreto e2e 987');
  // Whole-word amounts: a bare substring can appear inside a request-id UUID (hex), which made
  // this assertion flaky — the privacy rule is about the nutrient amount, never the request id.
  expect(log).not.toMatch(/\b987\b/u);
  expect(log).not.toMatch(/\b654\b/u);
});

test('AC-015.6 the export carries the diary; deleting the account removes it', async ({ request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'export');
  const client = await db();
  let foodId = '';
  let aId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Export e2e',
      category: 'Outros',
      nutrients: { calories: 100 },
    });
    aId = await accountId(client, a.email);
  } finally {
    await client.end();
  }
  await logMeal(request, a.token, foodId, 100, 'g');

  const exported = await request.get(`${api}/v1/app/nutrition/export`, { headers: bearer(a.token) });
  const data = await exported.json() as { diary: unknown[] };
  expect(data.diary).toHaveLength(1);

  const wipe = await db();
  try {
    await wipe.query('DELETE FROM accounts WHERE id = $1', [aId]);
    const { rows } = await wipe.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM diary_entries WHERE account_id = $1',
      [aId],
    );
    expect(rows[0]!.n).toBe(0);
  } finally {
    await wipe.end();
  }
});

test('AC-015.7 deleting A removes its rows and keeps B and the group', async ({ request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'del-a');
  const b = await member(request, 'del-b');
  const client = await db();
  let aId = '';
  let bId = '';
  let foodId = '';
  try {
    await shareGroup(client, a.email, b.email);
    aId = await accountId(client, a.email);
    bId = await accountId(client, b.email);
    foodId = await seedFood(client, {
      namePt: 'Casca e2e',
      category: 'Outros',
      nutrients: { calories: 100 },
    });
  } finally {
    await client.end();
  }
  await logMeal(request, a.token, foodId, 100, 'g');
  await logMeal(request, b.token, foodId, 100, 'g');
  expect(await patchSettings(request, a.token, { factor: 1.5 })).toBe(200);
  await setProfile(request, a.token, { heightCm: 180 });

  const wipe = await db();
  try {
    await wipe.query('DELETE FROM accounts WHERE id = $1', [aId]);
    const gone = await wipe.query<{ diary: number; settings: number; measurements: number }>(
      `SELECT
         (SELECT count(*)::int FROM diary_entries WHERE account_id = $1) AS diary,
         (SELECT count(*)::int FROM nutrition_settings WHERE account_id = $1) AS settings,
         (SELECT count(*)::int FROM measurements WHERE account_id = $1) AS measurements`,
      [aId],
    );
    expect(gone.rows[0]!.diary).toBe(0);
    expect(gone.rows[0]!.settings).toBe(0);
    expect(gone.rows[0]!.measurements).toBe(0);
    const kept = await wipe.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM diary_entries WHERE account_id = $1',
      [bId],
    );
    expect(kept.rows[0]!.n).toBe(1);
    const group = await wipe.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM groups
       WHERE id = (SELECT group_id FROM accounts WHERE id = $1)`,
      [bId],
    );
    expect(group.rows[0]!.n).toBe(1);
  } finally {
    await wipe.end();
  }
});
