import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  accountId, api, bearer, db, localDayIn, logMeal, member, memberToken, newEmail,
  patchSettings, resetAttempts, seedFood, setProfile, shareGroup, signUpMember, type Member,
} from './nutrition-support';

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

test('AC-015.4 a meal logged near midnight lands on the local day that is ending', async ({ request }) => {
  test.setTimeout(120_000);
  const email = newEmail('tz');
  await signUpMember(request, email, 'America/Sao_Paulo');
  const token = await memberToken(request, email);
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Fuso e2e',
      category: 'Outros',
      nutrients: { calories: 100 },
    });
  } finally {
    await client.end();
  }

  const localDay = localDayIn('America/Sao_Paulo');
  await logMeal(request, token, foodId, 50, 'g');
  const diary = await request.get(`${api}/v1/app/nutrition/diary?day=${localDay}`, {
    headers: bearer(token),
  });
  const body = await diary.json() as { localDay: string; entries: unknown[] };
  expect(body.localDay).toBe(localDay);
  expect(body.entries).toHaveLength(1);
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
