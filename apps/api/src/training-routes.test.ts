import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import {
  hashPassword, migrateUp, migrationsDirectory, PostgresFeedStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import type { Sequelize } from 'sequelize';
import Application from './application';
import listenForTest from './listen-for-test';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

const PROGRAM_ID = '00000000-0000-4000-8000-000000000701';
const DAY_ID = '00000000-0000-4000-8000-000000000702';
const EXERCISE_ID = '00000000-0000-4000-8000-000000000703';

/** RFC 6238 code for a base32 secret, as an authenticator app computes it. */
function totp(secret: string, at: Date): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/gu)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1]! % 16;
  return String((digest.readUInt32BE(offset) % 0x80000000) % 1_000_000).padStart(6, '0');
}

type Rig = {
  base: string;
  database: Sequelize;
  application: Application;
  sent: string[];
};

async function startRig(): Promise<Rig> {
  const database = await dryRunDatabase();
  await migrateUp(database, migrationsDirectory);
  const sent: string[] = [];
  const application = new Application(env, {
    open: () => database,
    fetch: async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    },
  });
  const base = await listenForTest(application);
  return {
    base, database, application, sent,
  };
}

async function stopRig(rig: Rig): Promise<void> {
  await rig.application.stop();
}

type Caller = (method: string, path: string, token?: string, body?: unknown) => Promise<Response>;

function callerOf(base: string): Caller {
  return (method, path, token, body) => fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Signs a member up, confirms the e-mail, and returns the access token. */
async function member(call: Caller, sent: string[], email: string): Promise<string> {
  const before = sent.length;
  const credentials = { email, password: 'correct horse battery', timeZone: 'UTC' };
  expect((await call('POST', '/v1/app/auth/sign-up', undefined, credentials)).status).toBe(202);
  const link = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[before]!).Text as string);
  expect((await call('POST', '/v1/app/auth/confirm', undefined, { token: link![1] })).status).toBe(200);
  const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
  return (await signed.json() as { accessToken: string }).accessToken;
}

/** Seeds one shared program with one day and one line, plus one library exercise. */
async function seedCatalog(database: Sequelize): Promise<void> {
  await database.query(
    `INSERT INTO programs (id, title, source_key, external_id) VALUES
     ('${PROGRAM_ID}', 'Força 5x5', 'seed', 'p1')`,
  );
  await database.query(
    `INSERT INTO program_days (id, program_id, position, label) VALUES
     ('${DAY_ID}', '${PROGRAM_ID}', 1, 'Dia A')`,
  );
  await database.query(
    `INSERT INTO program_exercises
       (id, day_id, position, exercise_name, set_count, rep_low, rep_high, rest_seconds)
     VALUES ('${EXERCISE_ID}', '${DAY_ID}', 1, 'Supino', 5, 5, 5, 180)`,
  );
  await database.query(
    `INSERT INTO library_exercises (id, name, normalized_name, primary_muscle)
     VALUES ('00000000-0000-4000-8000-000000000704', 'Supino', 'supino', 'peito')`,
  );
}

/** Opens a draft, logs one work set of Supino, and completes the session. */
async function completeSession(call: Caller, token: string): Promise<string> {
  const opened = await call('POST', '/v1/app/training/sessions', token, {});
  expect(opened.status).toBe(201);
  const draft = await opened.json() as { id: string };
  const logged = await call('POST', `/v1/app/training/sessions/${draft.id}/sets`, token, {
    exerciseName: 'Supino', loadKg: 60, reps: 5, kind: 'work',
  });
  expect(logged.status).toBe(201);
  const done = await call('POST', `/v1/app/training/sessions/${draft.id}/complete`, token, {});
  expect(done.status).toBe(200);
  return draft.id;
}

describe('training routes (007/T-103)', () => {
  it('runs the member flow: catalog, start, session, history, and insights', async () => {
    const rig = await startRig();
    await seedCatalog(rig.database);
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'ana@example.com');
      expect((await call('GET', '/v1/app/training/programs')).status).toBe(401);

      const catalog = await call('GET', '/v1/app/training/programs', token);
      expect(catalog.status).toBe(200);
      const { programs } = await catalog.json() as { programs: Record<string, unknown>[] };
      expect(programs).toHaveLength(1);
      expect(programs[0]).toMatchObject({ id: PROGRAM_ID, title: 'Força 5x5' });
      expect(JSON.stringify(programs[0])).not.toContain('sourceKey');

      const started = await call('POST', `/v1/app/training/programs/${PROGRAM_ID}/start`, token, {});
      expect(started.status).toBe(201);
      const routine = await started.json() as {
        id: string;
        days: { id: string; lines: { targetLoadKg: number | null }[] }[];
      };
      expect(routine.days[0]!.lines[0]!.targetLoadKg).toBeNull();
      expect((await call('GET', '/v1/app/training/routines', token)).status).toBe(200);

      const invalid = await call('POST', '/v1/app/training/routines', token, { title: '', days: [] });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ code: 'validation_failed', fields: ['title', 'days'] });

      const built = await call('POST', '/v1/app/training/routines', token, {
        title: 'Meu treino',
        days: [{
          label: 'Segunda',
          lines: [{
            exerciseName: 'Supino', setCount: 3, repLow: 8, repHigh: 10, restSeconds: 90,
          }],
        }],
      });
      expect(built.status).toBe(201);

      const sessionId = await completeSession(call, token);
      const history = await call('GET', '/v1/app/training/history', token);
      const { sessions } = await history.json() as { sessions: { id: string; status: string }[] };
      expect(sessions.map((entry) => entry.id)).toEqual([sessionId]);
      expect(sessions[0]!.status).toBe('completed');

      const volume = await call('GET', '/v1/app/training/volume', token);
      expect(await volume.json()).toEqual({
        volume: [{ muscle: 'peito', workSets: 1 }],
        unclassifiedWorkSets: 0,
      });
      const records = await call('GET', '/v1/app/training/records', token);
      expect(await records.json()).toMatchObject({
        records: [{ exerciseName: 'Supino', bestLoadKg: 60, label: 'estimated' }],
      });
      const previous = await call('GET', '/v1/app/training/previous-set?exercise=Supino', token);
      expect(await previous.json()).toMatchObject({
        previous: { loadKg: 60, reps: 5, label: 'history' },
      });

      const suggestions = await call('GET', `/v1/app/training/sessions/${sessionId}/suggestions`, token);
      const { suggestions: offered } = await suggestions.json() as {
        suggestions: { exerciseName: string; suggestedLoadKg: number; label: string }[];
      };
      expect(offered).toHaveLength(1);
      expect(offered[0]!.label).toBe('suggestion');
      const accepted = await call(
        'POST',
        `/v1/app/training/sessions/${sessionId}/suggestions/accept`,
        token,
        { exerciseName: 'Supino' },
      );
      expect(accepted.status).toBe(404);
      const dismissed = await call(
        'POST',
        `/v1/app/training/sessions/${sessionId}/suggestions/dismiss`,
        token,
        { exerciseName: 'Supino' },
      );
      expect(dismissed.status).toBe(200);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('accepts a suggestion into the routine line of a routine session', async () => {
    const rig = await startRig();
    await seedCatalog(rig.database);
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'bia@example.com');
      const started = await call('POST', `/v1/app/training/programs/${PROGRAM_ID}/start`, token, {});
      const routine = await started.json() as { id: string; days: { id: string }[] };
      const opened = await call('POST', '/v1/app/training/sessions', token, {
        routineDayId: routine.days[0]!.id,
      });
      expect(opened.status).toBe(201);
      const draft = await opened.json() as { id: string; routineTitle: string };
      expect(draft.routineTitle).toBe('Força 5x5');
      await call('POST', `/v1/app/training/sessions/${draft.id}/sets`, token, {
        exerciseName: 'Supino', loadKg: 60, reps: 5, kind: 'work',
      });
      await call('POST', `/v1/app/training/sessions/${draft.id}/complete`, token, {});
      const accepted = await call(
        'POST',
        `/v1/app/training/sessions/${draft.id}/suggestions/accept`,
        token,
        { exerciseName: 'Supino' },
      );
      expect(accepted.status).toBe(200);
      const { targetLoadKg } = await accepted.json() as { targetLoadKg: number };
      expect(targetLoadKg).toBeGreaterThan(60);
      const reloaded = await call('GET', `/v1/app/training/routines/${routine.id}`, token);
      const after = await reloaded.json() as {
        days: { lines: { targetLoadKg: number | null }[] }[];
      };
      expect(after.days[0]!.lines[0]!.targetLoadKg).toBe(targetLoadKg);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('manages preferences, plates, weight, share, export, and deletion', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'cai@example.com');
      const defaults = await call('GET', '/v1/app/training/preferences', token);
      expect(await defaults.json()).toMatchObject({
        barKg: 10, loadStepKg: 2.5, shareWithOwner: false, followCode: null,
      });
      expect((await call('PUT', '/v1/app/training/preferences', token, { loadStepKg: -1 })).status)
        .toBe(400);
      const updated = await call('PUT', '/v1/app/training/preferences', token, { barKg: 20 });
      expect((await updated.json() as { barKg: number }).barKg).toBe(20);

      const plates = await call('GET', '/v1/app/training/plates?loadKg=60', token);
      expect(await plates.json()).toEqual({
        plates: { barKg: 20, platesKg: [20], remainderKg: 0 },
      });

      expect((await call('POST', '/v1/app/training/weight', token, { weightKg: 800 })).status).toBe(400);
      const logged = await call('POST', '/v1/app/training/weight', token, { weightKg: 82 });
      expect(logged.status).toBe(201);
      expect(await logged.json()).toMatchObject({ weightKg: 82 });

      expect(await (await call('GET', '/v1/app/training/share', token)).json())
        .toEqual({ shareWithOwner: false });
      expect(await (await call('PUT', '/v1/app/training/share', token, { shareWithOwner: true })).json())
        .toEqual({ shareWithOwner: true });

      await completeSession(call, token);
      const exported = await call('GET', '/v1/app/training/export', token);
      const data = await exported.json() as {
        sessions: unknown[];
        preferences: { shareWithOwner: boolean };
      };
      expect(data.sessions).toHaveLength(1);
      expect(data.preferences.shareWithOwner).toBe(true);

      expect((await call('DELETE', '/v1/app/training/data', token)).status).toBe(204);
      const history = await call('GET', '/v1/app/training/history', token);
      expect(await history.json()).toEqual({ sessions: [] });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('runs the follow-only feed with blocks, escapes, and denials', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const author = await member(call, rig.sent, 'duda@example.com');
      const follower = await member(call, rig.sent, 'elis@example.com');
      const outsider = await member(call, rig.sent, 'fabi@example.com');

      expect((await call('POST', '/v1/app/training/follows/requests', follower, { code: 'nope' })).status)
        .toBe(403);
      const issued = await call('POST', '/v1/app/training/follows/code', author, {});
      expect(issued.status).toBe(201);
      const { code } = await issued.json() as { code: string };

      const requested = await call('POST', '/v1/app/training/follows/requests', follower, { code });
      expect(requested.status).toBe(201);
      const follow = await requested.json() as { id: string; status: string; followerId: string };
      expect(follow.status).toBe('pending');
      const again = await call('POST', '/v1/app/training/follows/requests', follower, { code });
      expect(again.status).toBe(201);

      const follows = await call('GET', '/v1/app/training/follows', author);
      expect(await follows.json()).toMatchObject({ follows: [{ id: follow.id }] });
      const answered = await call(
        'POST',
        `/v1/app/training/follows/${follow.id}/answer`,
        author,
        { verdict: 'accepted' },
      );
      expect((await answered.json() as { status: string }).status).toBe('accepted');

      const sessionId = await completeSession(call, author);
      const published = await call('POST', '/v1/app/training/posts', author, { sessionId });
      expect(published.status).toBe(201);
      const publishedText = await published.text();
      expect(publishedText).not.toContain('loadKg');
      expect(publishedText).not.toContain('rpe');
      expect(publishedText).not.toContain('plates');
      const post = JSON.parse(publishedText) as { id: string; authorId: string };
      const { authorId } = post;
      expect((await call('POST', '/v1/app/training/posts', author, { sessionId })).status).toBe(409);

      const feed = await call('GET', `/v1/app/training/feed/${authorId}`, follower);
      expect(feed.status).toBe(200);
      expect(await feed.json()).toMatchObject({ posts: [{ id: post.id }] });
      const deniedFeed = await call('GET', `/v1/app/training/feed/${authorId}`, outsider);
      expect(deniedFeed.status).toBe(403);

      const commented = await call(
        'POST',
        `/v1/app/training/posts/${post.id}/comments`,
        follower,
        { body: '<b>bom treino</b>' },
      );
      expect(commented.status).toBe(201);
      const comment = await commented.json() as { id: string; html: string };
      // 007/AC-008.12. Exhausting a member's comment budget leaves the thread unchanged.
      const action = `comment:address:${follow.followerId}`;
      await rig.database.query(
        `INSERT INTO auth_attempts (key_hash, attempted_at)
         SELECT :hash, now() FROM generate_series(1, 99)`,
        { replacements: { hash: createHash('sha256').update(action).digest('hex') } },
      );
      const limited = await call('POST', `/v1/app/training/posts/${post.id}/comments`, follower, {
        body: 'Outra mensagem',
      });
      expect(limited.status).toBe(429);
      expect(await limited.json()).toEqual({ code: 'rate_limited', fields: [] });
      expect(comment.html).toBe('&lt;b&gt;bom treino&lt;/b&gt;');
      expect((await call('POST', `/v1/app/training/posts/${post.id}/comments`, follower, {
        body: 'x'.repeat(281),
      })).status).toBe(400);
      expect((await call(
        'POST',
        `/v1/app/training/posts/${post.id}/comments`,
        outsider,
        { body: 'oi' },
      )).status).toBe(403);

      expect((await call('PUT', `/v1/app/training/posts/${post.id}/reaction`, follower, {
        kind: 'clap',
      })).status).toBe(200);
      const viewed = await call('GET', `/v1/app/training/posts/${post.id}`, follower);
      expect(await viewed.json()).toMatchObject({
        reacted: true, comments: [{ id: comment.id }],
      });
      // 007/T-101. Removal in the follower's scope changes the persisted feed.
      await expect(new PostgresFeedStore(rig.database).reactionCount(post.id))
        .rejects.toThrow('feed store without an account scope');
      const reactions = new PostgresFeedStore(rig.database, follow.followerId);
      expect(await reactions.reactionCount(post.id)).toBe(1);
      await reactions.deleteReaction(post.id, follow.followerId);
      expect(await reactions.reactionCount(post.id)).toBe(0);
      const removed = await call('GET', `/v1/app/training/posts/${post.id}`, follower);
      expect(await removed.json()).toMatchObject({ reacted: false });
      expect((await call('GET', `/v1/app/training/posts/${post.id}`, outsider)).status).toBe(403);

      expect((await call('DELETE', `/v1/app/training/comments/${comment.id}`, follower)).status).toBe(403);
      expect((await call('DELETE', `/v1/app/training/comments/${comment.id}`, author)).status).toBe(200);

      expect((await call('POST', `/v1/app/training/posts/${post.id}/withdraw`, follower, {})).status)
        .toBe(404);
      expect((await call('POST', `/v1/app/training/posts/${post.id}/withdraw`, author, {})).status)
        .toBe(200);
      expect((await call('GET', `/v1/app/training/posts/${post.id}`, follower)).status).toBe(403);

      const revoked = await call(
        'POST',
        `/v1/app/training/follows/${follow.followerId}/revoke`,
        author,
        {},
      );
      expect(revoked.status).toBe(200);
      expect((await call('GET', `/v1/app/training/feed/${authorId}`, follower)).status).toBe(403);
      expect((await call('POST', '/v1/app/training/follows/requests', follower, { code })).status)
        .toBe(403);
      expect((await call(
        'POST',
        `/v1/app/training/follows/${follow.followerId}/lift-block`,
        author,
        {},
      )).status).toBe(200);
      expect((await call('POST', '/v1/app/training/follows/requests', follower, { code })).status)
        .toBe(201);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('keeps accounts apart and sweeps stale drafts behind the job secret', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const first = await member(call, rig.sent, 'gabi@example.com');
      const second = await member(call, rig.sent, 'helo@example.com');
      const sessionId = await completeSession(call, first);
      expect(await (await call('GET', '/v1/app/training/history', second)).json())
        .toEqual({ sessions: [] });
      expect((await call('GET', `/v1/app/training/sessions/${sessionId}`, second)).status).toBe(404);

      const drafted = await call('POST', '/v1/app/training/sessions', first, {});
      const draft = await drafted.json() as { id: string };
      await rig.database.query(
        "UPDATE training_sessions SET updated_at = now() - interval '25 hours' WHERE id = :id",
        { replacements: { id: draft.id } },
      );

      expect((await call('POST', '/v1/jobs/training-drafts')).status).toBe(401);
      expect((await call('POST', '/v1/jobs/training-drafts', 'wrong-secret')).status).toBe(401);
      const swept = await call('POST', '/v1/jobs/training-drafts', env.JOB_SECRET, {});
      expect(await swept.json()).toEqual({ swept: 1 });
      expect((await call('GET', `/v1/app/training/sessions/${draft.id}`, first)).status).toBe(404);
      expect((await call('GET', `/v1/app/training/sessions/${sessionId}`, first)).status).toBe(200);
      const [runs] = await rig.database.query(
        "SELECT job, affected FROM scheduled_runs WHERE job = 'training-drafts'",
      );
      expect(runs).toEqual([{ job: 'training-drafts', affected: 1 }]);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('runs the backoffice routes behind the role gate, and the launch switch', async () => {
    const rig = await startRig();
    await seedCatalog(rig.database);
    const call = callerOf(rig.base);
    const hash = await hashPassword('operator long password');
    await rig.database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
       ('00000000-0000-4000-8000-000000000711', 'editor@example.com', :hash, ARRAY['catalog editor']),
       ('00000000-0000-4000-8000-000000000712', 'finance@example.com', :hash, ARRAY['affiliate finance']),
       ('00000000-0000-4000-8000-000000000713', 'root@example.com', :hash, ARRAY['super admin'])`,
      { replacements: { hash } },
    );
    const signIn = async (email: string) => {
      const answer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email, password: 'operator long password',
      });
      return (await answer.json() as { token: string }).token;
    };
    try {
      const token = await member(call, rig.sent, 'ivan@example.com');
      const editor = await signIn('editor@example.com');
      const finance = await signIn('finance@example.com');

      expect((await call('GET', '/v1/admin/training/programs', token)).status).toBe(401);
      expect((await call('GET', '/v1/admin/training/programs', finance)).status).toBe(403);
      const programs = await call('GET', '/v1/admin/training/programs', editor);
      expect(await programs.json()).toMatchObject({
        programs: [{ id: PROGRAM_ID, sourceKey: 'seed', externalId: 'p1' }],
      });

      expect((await call('PUT', `/v1/admin/training/programs/${PROGRAM_ID}`, editor, {})).status).toBe(400);
      const edited = await call('PUT', `/v1/admin/training/programs/${PROGRAM_ID}`, editor, {
        title: 'Força 5x5 Rev',
      });
      expect(edited.status).toBe(200);
      expect(await edited.json()).toMatchObject({ title: 'Força 5x5 Rev' });

      expect((await call('POST', `/v1/admin/training/programs/${PROGRAM_ID}/confirm`, editor, {
        fields: ['nope'],
      })).status).toBe(400);
      const confirmed = await call('POST', `/v1/admin/training/programs/${PROGRAM_ID}/confirm`, editor, {
        fields: ['title', 'days'],
      });
      expect(await confirmed.json()).toMatchObject({ confirmedFields: ['title', 'days'] });

      const exercises = await call('GET', '/v1/admin/training/exercises', editor);
      const { exercises: library } = await exercises.json() as { exercises: { id: string }[] };
      const exerciseId = library[0]!.id;
      const muscle = await call('PUT', `/v1/admin/training/exercises/${exerciseId}`, editor, {
        primaryMuscle: 'peito',
      });
      expect(await muscle.json()).toMatchObject({ muscleConfirmed: true, conflictingMuscle: null });

      expect(await (await call('GET', '/v1/admin/training/launch', editor)).json())
        .toEqual({ launched: false });
      const roleDenied = await call('PUT', '/v1/admin/training/launch', editor, {
        password: 'operator long password', launched: true,
      });
      expect(roleDenied.status).toBe(403);
      expect(await roleDenied.json()).toEqual({ code: 'role_denied', fields: [] });
      expect(await (await call('GET', '/v1/admin/training/launch', editor)).json())
        .toEqual({ launched: false });

      const enroll = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'root@example.com', password: 'operator long password',
      });
      const ticket = await enroll.json() as { status: string; ticket: string; secret: string };
      expect(ticket.status).toBe('enroll');
      const enrolled = await call('POST', '/v1/admin/auth/enroll', undefined, {
        ticket: ticket.ticket, code: totp(ticket.secret, new Date()),
      });
      const root = (await enrolled.json() as { token: string }).token;
      const confirmationFailed = await call('PUT', '/v1/admin/training/launch', root, {
        password: 'wrong password!!', launched: true,
      });
      expect(confirmationFailed.status).toBe(403);
      expect(await confirmationFailed.json()).toEqual({ code: 'confirmation_failed', fields: [] });
      expect(await (await call('GET', '/v1/admin/training/launch', root)).json())
        .toEqual({ launched: false });
      const changed = await call('PUT', '/v1/admin/training/launch', root, {
        password: 'operator long password', launched: true,
      });
      expect(await changed.json()).toEqual({ launched: true });
      const [audit] = await rig.database.query(
        "SELECT action, target FROM audit_events WHERE action = 'launch:write'",
      );
      expect(audit).toEqual([{ action: 'launch:write', target: 'product_launch' }]);

      const retired = await call('POST', `/v1/admin/training/programs/${PROGRAM_ID}/retire`, editor, {});
      expect(retired.status).toBe(200);
      expect(await (await call('GET', '/v1/app/training/programs', token)).json())
        .toEqual({ programs: [] });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('serves the public pages with robots and the sitemap follows the switch', async () => {
    const rig = await startRig();
    await seedCatalog(rig.database);
    const call = callerOf(rig.base);
    try {
      const page = await call('GET', `/v1/public/programas/${PROGRAM_ID}`);
      expect(page.status).toBe(200);
      expect(await page.json()).toMatchObject({
        robots: 'noindex',
        values: [
          { field: 'title', label: 'working', value: 'Força 5x5' },
          { field: 'days', label: 'working', value: 'Dia A' },
        ],
        structure: [{ label: 'Dia A' }],
      });
      const exercise = await call('GET', '/v1/public/exercicios/supino');
      expect(await exercise.json()).toMatchObject({
        robots: 'noindex',
        values: [
          { field: 'name', value: 'Supino' },
          { field: 'primaryMuscle', value: 'peito' },
        ],
      });
      expect((await call('GET', '/v1/public/exercicios/desconhecido')).status).toBe(404);
      expect((await call('GET', `/v1/public/programas/${'0'.repeat(8)}-0000-4000-8000-000000000000`)).status)
        .toBe(404);
      // 007/AC-015.1 and AC-015.4: real summaries, no source identifiers or member fields.
      expect(await (await call('GET', '/v1/public/programas')).json()).toEqual({
        robots: 'noindex',
        programs: [{ id: PROGRAM_ID, title: 'Força 5x5', volume: { days: 1, sets: 5 } }],
      });
      const listed = await (await call('GET', '/v1/public/exercicios')).json() as {
        robots: string; exercises: {
          name: string; normalizedName: string; primaryMuscle: string | null;
          equipment: string | null;
        }[];
      };
      expect(listed.robots).toBe('noindex');
      // The spec 016 catalog joins the library, so the list holds it too.
      expect(listed.exercises.length).toBeGreaterThanOrEqual(150);
      expect(listed.exercises).toContainEqual({
        name: 'Supino', normalizedName: 'supino', primaryMuscle: 'peito', equipment: null,
      });
      expect(await (await call('GET', '/v1/public/training/sitemap')).json()).toEqual({ entries: [] });

      await rig.database.query(
        'UPDATE product_launch SET launched = true, changed_at = now() WHERE id = true',
      );
      const hidden = await call('GET', `/v1/public/programas/${PROGRAM_ID}`);
      expect(hidden.status).toBe(404);
      await rig.database.query(
        `UPDATE programs SET confirmed_fields = ARRAY['title', 'days'] WHERE id = '${PROGRAM_ID}'`,
      );
      const shown = await call('GET', `/v1/public/programas/${PROGRAM_ID}`);
      expect(await shown.json()).toMatchObject({ robots: 'index' });
      expect(await (await call('GET', '/v1/public/programas')).json()).toEqual({
        robots: 'index',
        programs: [{ id: PROGRAM_ID, title: 'Força 5x5', volume: { days: 1, sets: 5 } }],
      });
      const launchedList = await (await call('GET', '/v1/public/exercicios')).json() as {
        robots: string; exercises: {
          name: string; normalizedName: string; primaryMuscle: string | null;
          equipment: string | null;
        }[];
      };
      expect(launchedList.robots).toBe('index');
      expect(launchedList.exercises).toContainEqual({
        name: 'Supino', normalizedName: 'supino', primaryMuscle: null, equipment: null,
      });
      // A catalog row is written by the product, so its muscle counts as confirmed.
      expect(launchedList.exercises).toContainEqual({
        name: 'Supino reto', normalizedName: 'supino reto', primaryMuscle: 'chest', equipment: null,
      });
      const sitemap = await (await call('GET', '/v1/public/training/sitemap')).json() as {
        entries: string[];
      };
      expect(sitemap.entries.slice(0, 3)).toEqual(['/programas', `/programas/${PROGRAM_ID}`, '/exercicios']);
      expect(sitemap.entries).toContain('/exercicios/supino');
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('maps validation failures and the remaining edge branches to status codes', async () => {
    const rig = await startRig();
    await seedCatalog(rig.database);
    const call = callerOf(rig.base);
    const hash = await hashPassword('operator long password');
    await rig.database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
       ('00000000-0000-4000-8000-000000000711', 'editor@example.com', :hash, ARRAY['catalog editor'])`,
      { replacements: { hash } },
    );
    try {
      const ana = await member(call, rig.sent, 'ana@example.com');
      const bia = await member(call, rig.sent, 'bia@example.com');
      const plan = {
        title: 'Casa',
        days: [{
          label: 'A',
          lines: [{
            exerciseName: 'Supino', setCount: 3, repLow: 6, repHigh: 8, restSeconds: 90,
          }],
        }],
      };
      const routine = await (await call('POST', '/v1/app/training/routines', ana, plan))
        .json() as { id: string };

      // Routine update: bad body, bad rep range, unknown id, and the happy path.
      expect((await call('PUT', `/v1/app/training/routines/${routine.id}`, ana, {})).status).toBe(400);
      const badLine = { ...plan.days[0]!, lines: [{ ...plan.days[0]!.lines[0]!, repLow: 12 }] };
      const badRange = { ...plan, days: [badLine] };
      expect((await call('PUT', `/v1/app/training/routines/${routine.id}`, ana, badRange)).status)
        .toBe(400);
      expect((await call(
        'PUT',
        '/v1/app/training/routines/00000000-0000-4000-8000-0000000000aa',
        ana,
        plan,
      )).status).toBe(404);
      expect((await call('PUT', `/v1/app/training/routines/${routine.id}`, ana, plan)).status).toBe(200);

      // Sessions and sets: bad bodies, an empty draft, a bad load, unknown sessions.
      expect((await call('POST', '/v1/app/training/sessions', ana, { routineDayId: 42 })).status)
        .toBe(400);
      const draft = await (await call('POST', '/v1/app/training/sessions', ana, {}))
        .json() as { id: string };
      expect((await call('POST', `/v1/app/training/sessions/${draft.id}/complete`, ana, {})).status)
        .toBe(400);
      expect((await call('POST', `/v1/app/training/sessions/${draft.id}/sets`, ana, {
        exerciseName: '', loadKg: 60, reps: 5, kind: 'work',
      })).status).toBe(400);
      expect((await call('POST', `/v1/app/training/sessions/${draft.id}/sets`, ana, {
        exerciseName: 'Supino', loadKg: 60.1234, reps: 5, kind: 'work',
      })).status).toBe(400);
      expect((await call(
        'POST',
        '/v1/app/training/sessions/00000000-0000-4000-8000-0000000000aa/sets',
        ana,
        {
          exerciseName: 'Supino', loadKg: 60, reps: 5, kind: 'work',
        },
      )).status).toBe(404);
      expect((await call('POST', `/v1/app/training/sessions/${draft.id}/suggestions/accept`, ana, {}))
        .status).toBe(400);
      expect((await call('POST', `/v1/app/training/sessions/${draft.id}/suggestions/dismiss`, ana, {}))
        .status).toBe(400);

      // Follows: bad bodies, the withdraw both ways, and the request rate limit.
      expect((await call('POST', '/v1/app/training/follows/requests', ana, {})).status).toBe(400);
      expect((await call('POST', '/v1/app/training/follows/x/answer', ana, {})).status).toBe(400);
      const anaId = (await (await call('GET', '/v1/app/training/preferences', ana))
        .json() as { memberId: string }).memberId;
      const { code } = (await (await call('POST', '/v1/app/training/follows/code', ana, {}))
        .json() as { code: string });
      expect((await call('POST', '/v1/app/training/follows/requests', bia, { code })).status).toBe(201);
      expect((await call('POST', `/v1/app/training/follows/${anaId}/withdraw`, bia, {})).status).toBe(200);
      expect((await call('POST', `/v1/app/training/follows/${anaId}/withdraw`, bia, {})).status).toBe(404);
      const caio = await member(call, rig.sent, 'caio@example.com');
      for (let attempt = 0; attempt < 20; attempt += 1) {
        // eslint-disable-next-line no-await-in-loop
        expect((await call('POST', '/v1/app/training/follows/requests', caio, { code: 'nope' })).status)
          .toBe(403);
      }
      expect((await call('POST', '/v1/app/training/follows/requests', caio, { code: 'nope' })).status)
        .toBe(429);

      // Posts: bad body, unknown session, and a bad reaction body.
      expect((await call('POST', '/v1/app/training/posts', ana, {})).status).toBe(400);
      expect((await call('POST', '/v1/app/training/posts', ana, {
        sessionId: '00000000-0000-4000-8000-0000000000aa',
      })).status).toBe(404);
      expect((await call('PUT', '/v1/app/training/posts/nope/reaction', ana, {})).status).toBe(400);

      // Share: bad body, then the same-group reads behind the flag.
      expect((await call('PUT', '/v1/app/training/share', ana, {})).status).toBe(400);
      expect((await call('GET', `/v1/app/training/shared/${anaId}/sessions`, ana)).status).toBe(403);
      expect((await call(
        'GET',
        '/v1/app/training/shared/00000000-0000-4000-8000-0000000000ff/sessions',
        ana,
      )).status).toBe(403);
      expect((await call('PUT', '/v1/app/training/share', ana, { shareWithOwner: true })).status).toBe(200);
      const shared = await call('GET', `/v1/app/training/shared/${anaId}/sessions`, ana);
      expect(shared.status).toBe(200);
      const sharedBody = await shared.json() as { sessions: { id: string; status: string }[] };
      expect(sharedBody.sessions.map((session) => session.id)).toEqual([draft.id]);
      expect(sharedBody.sessions[0]?.status).toBe('draft');

      // Backoffice: bad bodies, the exercise retire both ways, and the launch read.
      const signIn = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'editor@example.com', password: 'operator long password',
      });
      const editor = (await signIn.json() as { token: string }).token;
      expect((await call('POST', `/v1/admin/training/programs/${PROGRAM_ID}/confirm`, editor, {}))
        .status).toBe(400);
      expect((await call('PUT', `/v1/admin/training/exercises/${EXERCISE_ID}`, editor, { name: '' }))
        .status).toBe(400);
      expect((await call(
        'POST',
        '/v1/admin/training/exercises/00000000-0000-4000-8000-000000000704/retire',
        editor,
        {},
      )).status).toBe(200);
      expect((await call(
        'POST',
        '/v1/admin/training/exercises/00000000-0000-4000-8000-0000000000aa/retire',
        editor,
        {},
      )).status).toBe(404);
      expect((await call('PUT', '/v1/admin/training/launch', editor, {})).status).toBe(400);
      expect(await (await call('GET', '/v1/admin/training/launch', editor)).json())
        .toEqual({ launched: false });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('writes the request log to the configured file', async () => {
    const logFile = `/tmp/x-nurse-route-test-${process.pid}.log`;
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const application = new Application({ ...env, API_LOG_FILE: logFile }, {
      open: () => database,
      fetch: async () => new Response('{}', { status: 200 }),
    });
    const base = await listenForTest(application);
    try {
      expect((await fetch(`${base}/v1/health`)).status).toBe(200);
      const { readFileSync } = await import('node:fs');
      expect(readFileSync(logFile, 'utf8')).toContain('GET /v1/health 200');
    } finally {
      await application.stop();
    }
  });
});
