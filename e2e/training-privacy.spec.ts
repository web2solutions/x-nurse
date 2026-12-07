import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  accountId, api, bearer, completeSession, db, logSet, memberToken, newEmail, openDraft,
  resetAttempts, shareGroup, signInMemberUi, signUpMember,
} from './training-support';

// 007/T-117: privacy — member isolation, the owner share, export, deletion, and clean logs.
// Real screens, real API, real Postgres.

type Member = { email: string; token: string };

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function member(request: APIRequestContext, tag: string): Promise<Member> {
  const email = newEmail(tag);
  await signUpMember(request, email);
  return { email, token: await memberToken(request, email) };
}

async function completedWithLoad(request: APIRequestContext, token: string): Promise<string> {
  const sessionId = await openDraft(request, token);
  await logSet(request, token, sessionId, {
    exerciseName: 'Supino reto', loadKg: 100, reps: 6, kind: 'work',
  });
  await completeSession(request, token, sessionId);
  return sessionId;
}

test('AC-011.1 another member is denied the session and no load is returned', async ({ request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'iso-a');
  const b = await member(request, 'iso-b');
  const sessionId = await completedWithLoad(request, a.token);

  const denied = await request.get(`${api}/v1/app/training/sessions/${sessionId}`, {
    headers: bearer(b.token),
  });
  expect([403, 404]).toContain(denied.status());
  const body = await denied.text();
  expect(body).not.toContain('100');
  expect(body).not.toContain('loadKg');
});

test('AC-011.2 with sharing off the owner is denied and the response has no count', async ({ request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'share-owner');
  const a = await member(request, 'share-a');
  const client = await db();
  let aId = '';
  try {
    await shareGroup(client, owner.email, a.email);
    aId = await accountId(client, a.email);
  } finally {
    await client.end();
  }
  await completedWithLoad(request, a.token);

  const denied = await request.get(`${api}/v1/app/training/shared/${aId}/sessions`, {
    headers: bearer(owner.token),
  });
  expect(denied.status()).toBe(403);
  const body = await denied.text();
  expect(body).not.toContain('sessions');
  expect(body).not.toContain('count');
  expect(body).not.toContain('100');
});

test('AC-011.3 turning the share on shows the owner the loads; turning it off denies again', async ({ page, request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'toggle-owner');
  const a = await member(request, 'toggle-a');
  const client = await db();
  let aId = '';
  try {
    await shareGroup(client, owner.email, a.email);
    aId = await accountId(client, a.email);
  } finally {
    await client.end();
  }
  await completedWithLoad(request, a.token);

  await signInMemberUi(page, a.email);
  await page.goto('/treinos/ajustes');
  await expect(page.getByTestId('share-state')).toContainText('desativado');
  await page.getByTestId('toggle-share').click();
  await expect(page.getByTestId('share-state')).toContainText('ativo');

  const allowed = await request.get(`${api}/v1/app/training/shared/${aId}/sessions`, {
    headers: bearer(owner.token),
  });
  expect(allowed.status()).toBe(200);
  expect(await allowed.text()).toContain('"loadKg":100');

  await page.getByTestId('toggle-share').click();
  await expect(page.getByTestId('share-state')).toContainText('desativado');
  const denied = await request.get(`${api}/v1/app/training/shared/${aId}/sessions`, {
    headers: bearer(owner.token),
  });
  expect(denied.status()).toBe(403);
});

test('AC-011.4 nobody creates a training log for a member without an account', async ({ request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'dependent-owner');
  const ghost = newEmail('ghost'); // never signed up: no account, no training rows

  const created = await request.post(`${api}/v1/app/training/sessions`, {
    headers: bearer(owner.token),
    data: { memberId: ghost },
  });
  expect(created.status()).toBe(201);
  const session = await created.json() as { memberId: string };
  const client = await db();
  try {
    const ownerId = await accountId(client, owner.email);
    expect(session.memberId).toBe(ownerId);
    const { rows } = await client.query('SELECT count(*)::int AS n FROM accounts WHERE email = $1', [ghost]);
    expect(rows[0]!.n).toBe(0);
  } finally {
    await client.end();
  }
});

test('AC-011.5 the export carries sessions and posts; the deletion removes them', async ({ page, request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'export-a');
  const sessionId = await completedWithLoad(request, a.token);
  const posted = await request.post(`${api}/v1/app/training/posts`, {
    headers: bearer(a.token),
    data: { sessionId },
  });
  expect(posted.status()).toBe(201);

  const exported = await request.get(`${api}/v1/app/training/export`, { headers: bearer(a.token) });
  const data = await exported.json() as { sessions: unknown[]; posts: unknown[] };
  expect(data.sessions).toHaveLength(1);
  expect(data.posts).toHaveLength(1);

  await signInMemberUi(page, a.email);
  await page.goto('/treinos/ajustes');
  await page.getByTestId('delete-training').click();
  await page.getByTestId('confirm-delete-training').click();
  await expect(page.getByRole('status')).toContainText('Dados de treino apagados');

  const client = await db();
  try {
    const id = await accountId(client, a.email);
    const sessions = await client.query('SELECT count(*)::int AS n FROM training_sessions WHERE account_id = $1', [id]);
    const posts = await client.query('SELECT count(*)::int AS n FROM session_posts WHERE author_id = $1', [id]);
    expect(sessions.rows[0]!.n).toBe(0);
    expect(posts.rows[0]!.n).toBe(0);
  } finally {
    await client.end();
  }
});

test('AC-011.6 the request log of a 100 kg set with 90 seconds of rest has neither 100 nor 90', async ({ request }) => {
  test.setTimeout(120_000);
  const logFile = process.env.API_LOG_FILE ?? '';
  expect(logFile).not.toBe('');
  writeFileSync(logFile, '');

  const a = await member(request, 'logs-a');
  const sessionId = await openDraft(request, a.token);
  const logged = await request.post(`${api}/v1/app/training/sessions/${sessionId}/sets`, {
    headers: bearer(a.token),
    data: {
      exerciseName: 'Supino reto', loadKg: 100, reps: 6, kind: 'work', restSeconds: 90,
    },
  });
  expect(logged.status()).toBe(201);

  await expect.poll(() => readFileSync(logFile, 'utf8')).toContain(`/v1/app/training/sessions/${sessionId}/sets 201`);
  const log = readFileSync(logFile, 'utf8');
  expect(log).not.toMatch(/\b100\b/u);
  expect(log).not.toMatch(/\b90\b/u);
});

test('AC-011.7 deleting one account removes its training rows and keeps the other member and the group', async ({ request }) => {
  test.setTimeout(120_000);
  const a = await member(request, 'cascade-a');
  const b = await member(request, 'cascade-b');
  const client = await db();
  let aId = '';
  let bId = '';
  try {
    await shareGroup(client, a.email, b.email);
    aId = await accountId(client, a.email);
    bId = await accountId(client, b.email);
  } finally {
    await client.end();
  }
  await completedWithLoad(request, a.token);
  await completedWithLoad(request, b.token);

  const wipe = await db();
  try {
    // The account deletion of 001 cascades: every training row of the account goes with it.
    await wipe.query('DELETE FROM accounts WHERE id = $1', [aId]);
    const gone = await wipe.query('SELECT count(*)::int AS n FROM training_sessions WHERE account_id = $1', [aId]);
    expect(gone.rows[0]!.n).toBe(0);
    const kept = await wipe.query('SELECT count(*)::int AS n FROM training_sessions WHERE account_id = $1', [bId]);
    expect(kept.rows[0]!.n).toBe(1);
    const bStays = await wipe.query('SELECT count(*)::int AS n FROM accounts WHERE id = $1', [bId]);
    expect(bStays.rows[0]!.n).toBe(1);
    const groupStays = await wipe.query(
      'SELECT count(*)::int AS n FROM groups WHERE id = (SELECT group_id FROM accounts WHERE id = $1)',
      [bId],
    );
    expect(groupStays.rows[0]!.n).toBe(1);
  } finally {
    await wipe.end();
  }
});
