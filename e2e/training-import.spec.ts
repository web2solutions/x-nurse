import { expect, test } from '@playwright/test';
import withImportDatabase from './import-database';
import {
  accountId, api, bearer, changeSetFile, completeSession, db, importPrograms, logSet,
  memberToken, newEmail, openDraft, resetAttempts, signUpMember,
} from './training-support';

// 007/T-116: the program import command against the real database — upsert, operator-edit
// skip, session-row rejection, the deny list, and muscle-less exercises. Real CLI, real API,
// real Postgres.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('AC-010.1 the same source key and external id imported twice updates and keeps the identifier', async () => {
  test.setTimeout(120_000);
  const row = {
    sourceKey: 'e2e-source',
    externalId: `twice-${Date.now()}`,
    title: 'Versão um',
    days: [{
      label: 'Dia A',
      exercises: [{
        name: 'Supino', sets: 3, repLow: 6, repHigh: 8,
      }],
    }],
  };
  expect(importPrograms(changeSetFile([row]))).toContain('"applied":1');
  expect(importPrograms(changeSetFile([{ ...row, title: 'Versão dois' }]))).toContain('"updated":1');

  const client = await db();
  try {
    const { rows } = await client.query<{ id: string; title: string }>(
      'SELECT id, title FROM programs WHERE external_id = $1',
      [row.externalId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.title).toBe('Versão dois');
  } finally {
    await client.end();
  }
});

test('AC-010.2 an operator-edited program is skipped by the next import', async () => {
  test.setTimeout(120_000);
  const row = {
    sourceKey: 'e2e-source',
    externalId: `edited-${Date.now()}`,
    title: 'Antes da edição',
    days: [{
      label: 'Dia A',
      exercises: [{
        name: 'Remada', sets: 3, repLow: 8, repHigh: 10,
      }],
    }],
  };
  expect(importPrograms(changeSetFile([row]))).toContain('"applied":1');

  const client = await db();
  try {
    await client.query(
      "UPDATE programs SET title = 'Editado pelo operador', operator_edited_at = now() WHERE external_id = $1",
      [row.externalId],
    );
  } finally {
    await client.end();
  }
  const out = importPrograms(changeSetFile([{ ...row, title: 'Sobrescreve?' }]));
  expect(out).toContain('"skipped":1');

  const check = await db();
  try {
    const { rows } = await check.query<{ title: string }>(
      'SELECT title FROM programs WHERE external_id = $1',
      [row.externalId],
    );
    expect(rows[0]!.title).toBe('Editado pelo operador');
  } finally {
    await check.end();
  }
});

test('007/AC-010.3 a row marked as a logged session is rejected and no session is created', async ({ request }) => {
  test.setTimeout(120_000);
  const email = newEmail('unrelated-import');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const row = {
    kind: 'session',
    sourceKey: 'e2e-source',
    externalId: `session-${Date.now()}`,
    title: 'Sessão disfarçada',
    days: [{
      label: 'Dia A',
      exercises: [{
        name: 'Supino', sets: 3, repLow: 6, repHigh: 8,
      }],
    }],
  };
  const shared = await db();
  let isolatedName = '';
  try {
    await withImportDatabase(async (client, env) => {
      isolatedName = new URL(env.DATABASE_URL).pathname.slice(1);
      const before = await client.query('SELECT count(*)::int AS n FROM training_sessions');
      expect(before.rows[0]!.n).toBe(0);

      // XNU-142: another worker may legitimately create a session in the suite database.
      // Keep that real write inside the observation window; the rejected import alone
      // targets the disposable database, so unrelated activity cannot falsify its proof.
      const unrelatedId = await openDraft(request, token);
      const out = importPrograms(changeSetFile([row]), env);
      expect(out).toContain('"rejected":1');
      expect(out).toContain('"applied":0');
      expect(out).toContain('exit:0');
      const programs = await client.query(
        'SELECT id FROM programs WHERE source_key = $1 AND external_id = $2',
        [row.sourceKey, row.externalId],
      );
      expect(programs.rows).toHaveLength(0);
      const programCount = await client.query('SELECT count(*)::int AS n FROM programs');
      expect(programCount.rows[0]!.n).toBe(0);
      const after = await client.query('SELECT count(*)::int AS n FROM training_sessions');
      expect(after.rows[0]!.n).toBe(0);

      const unrelated = await shared.query('SELECT id FROM training_sessions WHERE id = $1', [unrelatedId]);
      expect(unrelated.rows).toHaveLength(1);
    });
    const removed = await shared.query('SELECT datname FROM pg_database WHERE datname = $1', [isolatedName]);
    expect(removed.rows).toHaveLength(0);
  } finally {
    await shared.end();
  }
});

test('007/FR-010 an empty change set creates neither a program nor a session', async () => {
  test.setTimeout(120_000);
  await withImportDatabase(async (client, env) => {
    const out = importPrograms(changeSetFile([]), env);
    expect(out).toContain('"applied":0');
    expect(out).toContain('"rejected":0');
    expect(out).toContain('exit:0');
    const programs = await client.query('SELECT count(*)::int AS n FROM programs');
    const sessions = await client.query('SELECT count(*)::int AS n FROM training_sessions');
    expect(programs.rows[0]!.n).toBe(0);
    expect(sessions.rows[0]!.n).toBe(0);
  });
});

test('XNU-142 the disposable import database is removed when an observation fails', async () => {
  test.setTimeout(120_000);
  let isolatedName = '';
  await expect(withImportDatabase(async (_client, env) => {
    isolatedName = new URL(env.DATABASE_URL).pathname.slice(1);
    throw new Error('deliberate observation failure');
  })).rejects.toThrow('deliberate observation failure');

  const client = await db();
  try {
    expect(isolatedName).toMatch(/^xnurse_e2e_import_[a-f0-9]+$/u);
    const removed = await client.query('SELECT datname FROM pg_database WHERE datname = $1', [isolatedName]);
    expect(removed.rows).toHaveLength(0);
  } finally {
    await client.end();
  }
});

test('AC-010.4 a file matching the deny list writes nothing and names the field, not the term', async () => {
  test.setTimeout(120_000);
  const term = `termo-proibido-${Date.now()}`;
  const row = {
    sourceKey: 'e2e-source',
    externalId: `deny-${Date.now()}`,
    title: `Programa ${term}`,
    days: [{
      label: 'Dia A',
      exercises: [{
        name: 'Supino', sets: 3, repLow: 6, repHigh: 8,
      }],
    }],
  };
  const out = importPrograms(changeSetFile([row]), { NAME_GUARD_PATTERNS: term });
  expect(out).toContain('exit:2');
  expect(out).toContain('programs[0].title');
  const shown = out.replace(term, '');
  expect(shown).toContain('blocked name');

  const client = await db();
  try {
    const { rows } = await client.query('SELECT id FROM programs WHERE external_id = $1', [row.externalId]);
    expect(rows).toHaveLength(0);
  } finally {
    await client.end();
  }
});

test('AC-010.5 a new exercise without a muscle joins the library and adds nothing to volume', async ({ request }) => {
  test.setTimeout(120_000);
  const name = `Exercício importado ${Date.now()}`;
  const row = {
    sourceKey: 'e2e-source',
    externalId: `lib-${Date.now()}`,
    title: 'Programa da biblioteca',
    days: [{
      label: 'Dia A',
      exercises: [{
        name, sets: 3, repLow: 6, repHigh: 8,
      }],
    }],
  };
  expect(importPrograms(changeSetFile([row]))).toContain('"applied":1');

  const client = await db();
  try {
    const { rows } = await client.query<{ primary_muscle: string | null }>(
      'SELECT primary_muscle FROM library_exercises WHERE name = $1',
      [name],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.primary_muscle).toBeNull();
  } finally {
    await client.end();
  }

  const email = newEmail('lib');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const sessionId = await openDraft(request, token);
  await logSet(request, token, sessionId, {
    exerciseName: name, loadKg: 50, reps: 8, kind: 'work',
  });
  await completeSession(request, token, sessionId);
  const volume = await request.get(`${api}/v1/app/training/volume`, { headers: bearer(token) });
  expect((await volume.json() as { volume: unknown[] }).volume).toHaveLength(0);
});

test('AC-010.6 a member cannot publish a routine to the catalog', async ({ request }) => {
  test.setTimeout(120_000);
  const email = newEmail('nocatalog');
  await signUpMember(request, email);
  const token = await memberToken(request, email);
  const account = await (await request.get(`${api}/v1/app/training/preferences`, { headers: bearer(token) })).json() as { memberId: string };

  const attempt = await request.post(`${api}/v1/admin/training/programs`, {
    headers: bearer(token),
    data: { title: 'Rotina do membro', days: [] },
  });
  expect(attempt.status()).toBeGreaterThanOrEqual(400);
  expect(attempt.status()).toBeLessThan(500);

  const client = await db();
  try {
    const id = await accountId(client, email);
    expect(id).toBe(account.memberId);
    const { rows } = await client.query('SELECT count(*)::int AS n FROM programs WHERE title = $1', ['Rotina do membro']);
    expect(rows[0]!.n).toBe(0);
  } finally {
    await client.end();
  }
});
