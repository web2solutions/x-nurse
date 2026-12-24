import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory, PostgresAuthStore } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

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
  API_LOG_FILE: join(tmpdir(), `xnurse-sessions-${randomUUID()}.log`),
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

function sessionHeaders(response: Response): Record<string, string> {
  const set = response.headers.getSetCookie();
  const renew = set.find((cookie) => cookie.startsWith('__Host-xn_renew='))?.split(';')[0] ?? '';
  const marker = set.find((cookie) => cookie.startsWith('__Host-xn_csrf='))?.split(';')[0] ?? '';
  return { cookie: `${renew}; ${marker}`, 'x-csrf-token': marker.split('=')[1] ?? '' };
}

type SessionRow = {
  id: string;
  device: string;
  signedInAt: string;
  lastUsedAt: string;
  current: boolean;
};

describe('account sessions (018)', () => {
  it('002/FR-021 enforces exhausted address budgets before mail or account changes', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    try {
      // Persist the last 15 minutes of attempts in the same format as PostgresAttemptStore.
      const limits = [
        ['confirm', 100], ['sign_in', 100], ['sign_up', 20], ['recovery', 20],
        ['professional_sign_in', 50], ['operator_sign_in', 50],
      ] as const;
      await limits.reduce(async (previous, [action, count]) => {
        await previous;
        const hash = createHash('sha256').update(`${action}:address:127.0.0.1`).digest('hex');
        await database.query(
          `INSERT INTO auth_attempts (key_hash, attempted_at)
           SELECT :hash, now() FROM generate_series(1, :count)`,
          { replacements: { hash, count } },
        );
      }, Promise.resolve());
      const email = 'budget@example.test';
      const password = 'correct horse battery';
      const token = 'unused-token';
      const enrollment = { ticket: token, code: '123456' };
      const attempts: [string, object][] = [
        ['/v1/app/auth/sign-up', { email, password, timeZone: 'UTC' }],
        ['/v1/app/auth/confirm', { token }],
        ['/v1/app/auth/confirm-email-change', { token }],
        ['/v1/app/auth/google', { idToken: token, timeZone: 'UTC' }],
        ['/v1/app/auth/forgot-password', { email }],
        ['/v1/app/auth/reset-password', { token, password }],
        ['/v1/professional/password-link', { email }],
        ['/v1/professional/password', { token, password }],
        ['/v1/professional/auth/enroll', enrollment],
        ['/v1/admin/auth/enroll', enrollment],
        ['/v1/admin/auth/invite/accept', { token, password }],
      ];
      await attempts.reduce(async (previous, [path, body]) => {
        await previous;
        const response = await fetch(base + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        expect({ path, status: response.status }).toEqual({ path, status: 429 });
        expect(response.headers.get('retry-after')).toBe('900');
        expect(await response.json()).toEqual({ code: 'rate_limited', fields: [] });
      }, Promise.resolve());
      expect(sent).toEqual([]);
      expect(await new PostgresAuthStore(database).findAccountByEmail(email)).toBeNull();
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);

  it('lists own sessions, ends one or all after the password, and hides another account', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(
      `${base}${path}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      },
    );
    const get = (path: string, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      headers,
    });
    const open = async (email: string, password: string, agent: string) => {
      const before = sent.length;
      expect((await post('/v1/app/auth/sign-up', { email, password, timeZone: 'UTC' })).status)
        .toBe(202);
      const link = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[before] ?? '{}').Text as string);
      expect((await post('/v1/app/auth/confirm', { token: link?.[1] ?? '' })).status).toBe(200);
      const signed = await post('/v1/app/auth/sign-in', { email, password }, { 'user-agent': agent });
      expect(signed.status).toBe(200);
      const body = await signed.json() as { accessToken: string };
      return { signed, token: body.accessToken, headers: sessionHeaders(signed) };
    };
    try {
      const password = 'correct horse battery';
      const before = sent.length;
      expect((await post('/v1/app/auth/sign-up', {
        email: 'ana@example.com', password, timeZone: 'UTC',
      })).status).toBe(202);
      const link = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[before] ?? '{}').Text as string);
      expect((await post('/v1/app/auth/confirm', { token: link?.[1] ?? '' })).status).toBe(200);
      const phone = await post(
        '/v1/app/auth/sign-in',
        { email: 'ana@example.com', password },
        { 'user-agent': 'Mozilla/5.0 (iPhone)' },
      );
      const desktop = await post(
        '/v1/app/auth/sign-in',
        { email: 'ana@example.com', password },
        { 'user-agent': 'Mozilla/5.0 (Macintosh)' },
      );
      expect(phone.status).toBe(200);
      expect(desktop.status).toBe(200);
      const desktopBody = await desktop.json() as { accessToken: string };
      const desktopHeaders: Record<string, string> = {
        ...sessionHeaders(desktop),
        authorization: `Bearer ${desktopBody.accessToken}`,
      };
      const phoneHeaders = sessionHeaders(phone);
      // 002/FR-029. A password change needs a session and both password fields.
      const change = '/v1/app/auth/change-password';
      expect((await post(change, { currentPassword: password, password })).status).toBe(401);
      expect((await post(change, { password }, phoneHeaders)).status).toBe(400);

      const listed = await get('/v1/app/auth/sessions', desktopHeaders);
      expect(listed.status).toBe(200);
      const { sessions } = await listed.json() as { sessions: SessionRow[] };
      expect(sessions).toHaveLength(2);
      expect(sessions.filter((row) => row.current)).toHaveLength(1);
      expect(sessions.some((row) => row.device.includes('Mac') && row.current)).toBe(true);
      expect(sessions.every((row) => (
        row.lastUsedAt.length > 0 && row.device.length > 0
      ))).toBe(true);
      const phoneId = sessions.find((row) => !row.current && row.device.includes('iPhone'))?.id;
      expect(phoneId).toBeTruthy();

      const other = await open('bia@example.com', password, 'Mozilla/5.0 (X11; Linux)');
      const foreignList = await get('/v1/app/auth/sessions', {
        ...other.headers,
        authorization: `Bearer ${other.token}`,
      });
      const foreign = (await foreignList.json() as { sessions: SessionRow[] }).sessions;
      expect(foreign).toHaveLength(1);
      expect(foreign[0]?.id).not.toBe(phoneId);

      const wrong = await post(
        `/v1/app/auth/sessions/${phoneId}/end`,
        { password: 'not the current password' },
        desktopHeaders,
      );
      expect(wrong.status).toBe(403);
      expect(await wrong.json()).toEqual({ code: 'reauth_failed', fields: [] });
      expect(readFileSync(env.API_LOG_FILE, 'utf8')).not.toContain('not the current password');
      expect((await get('/v1/app/auth/sessions')).status).toBe(401);
      expect((await get('/v1/app/auth/sessions', {
        authorization: desktopHeaders.authorization ?? '',
        cookie: '__Host-xn_renew=missing',
      })).status).toBe(401);
      expect((await get('/v1/app/auth/sessions', desktopHeaders)).status).toBe(200);
      expect(((await (await get('/v1/app/auth/sessions', desktopHeaders)).json()) as {
        sessions: SessionRow[];
      }).sessions).toHaveLength(2);

      const stolen = await post(
        `/v1/app/auth/sessions/${phoneId}/end`,
        { password },
        { ...other.headers, authorization: `Bearer ${other.token}` },
      );
      expect(stolen.status).toBe(404);

      const noMarker = await post(
        `/v1/app/auth/sessions/${phoneId}/end`,
        { password },
        {
          cookie: desktopHeaders.cookie?.split(';')[0] ?? '',
          authorization: desktopHeaders.authorization ?? '',
        },
      );
      expect(noMarker.status).toBe(403);
      expect(await noMarker.json()).toEqual({ code: 'csrf_mismatch', fields: [] });

      const renewedPhone = await post('/v1/app/auth/renew', {}, phoneHeaders);
      expect(renewedPhone.status).toBe(200);
      const renewedPhoneHeaders = sessionHeaders(renewedPhone);

      const ended = await post(
        `/v1/app/auth/sessions/${phoneId}/end`,
        { password },
        desktopHeaders,
      );
      expect(ended.status).toBe(204);
      const after = ((await (await get('/v1/app/auth/sessions', desktopHeaders)).json()) as {
        sessions: SessionRow[];
      }).sessions;
      expect(after).toHaveLength(1);
      expect(after.some((row) => row.id === phoneId)).toBe(false);
      const phoneRenew = await post('/v1/app/auth/renew', {}, renewedPhoneHeaders);
      expect(phoneRenew.status).toBe(401);
      expect(await phoneRenew.json()).toEqual({ code: 'session_ended', fields: [] });

      expect((await post('/v1/app/auth/sessions/end-all', { password })).status).toBe(401);
      expect((await post(
        '/v1/app/auth/sessions/end-all',
        { password: '' },
        desktopHeaders,
      )).status).toBe(400);
      expect((await post(
        '/v1/app/auth/sessions/end-all',
        { password: 'not the current password' },
        desktopHeaders,
      )).status).toBe(403);

      const listedCurrent = after[0]?.id ?? '';
      const renewedDesktop = await post('/v1/app/auth/renew', {}, desktopHeaders);
      expect(renewedDesktop.status).toBe(200);
      const renewedDesktopHeaders = {
        ...sessionHeaders(renewedDesktop),
        authorization: desktopHeaders.authorization ?? '',
      };
      const endedReplaced = await post(
        `/v1/app/auth/sessions/${listedCurrent}/end`,
        { password },
        renewedDesktopHeaders,
      );
      expect(endedReplaced.status).toBe(204);
      expect(endedReplaced.headers.getSetCookie()
        .some((cookie) => cookie.startsWith('__Host-xn_renew=;'))).toBe(true);
      expect(endedReplaced.headers.getSetCookie()
        .some((cookie) => cookie.startsWith('__Host-xn_csrf=;'))).toBe(true);
      expect((await post('/v1/app/auth/renew', {}, renewedDesktopHeaders)).status).toBe(401);

      const signedAgain = await post(
        '/v1/app/auth/sign-in',
        { email: 'ana@example.com', password },
        { 'user-agent': 'Mozilla/5.0 (Macintosh)' },
      );
      const signedAgainBody = await signedAgain.json() as { accessToken: string };
      const signedAgainHeaders = {
        ...sessionHeaders(signedAgain),
        authorization: `Bearer ${signedAgainBody.accessToken}`,
      };
      const listedAgain = ((await (await get('/v1/app/auth/sessions', signedAgainHeaders)).json()) as {
        sessions: SessionRow[];
      }).sessions;
      const currentId = listedAgain.find((row) => row.current)?.id ?? '';
      const endedCurrent = await post(
        `/v1/app/auth/sessions/${currentId}/end`,
        { password },
        signedAgainHeaders,
      );
      expect(endedCurrent.status).toBe(204);
      expect(endedCurrent.headers.getSetCookie()
        .some((cookie) => cookie.startsWith('__Host-xn_renew=;'))).toBe(true);
      expect((await post('/v1/app/auth/renew', {}, signedAgainHeaders)).status).toBe(401);
      expect((await post(
        '/v1/app/auth/sessions/end-all',
        { password },
        signedAgainHeaders,
      )).status).toBe(401);

      const again = await post(
        '/v1/app/auth/sign-in',
        { email: 'ana@example.com', password },
        { 'user-agent': 'Mozilla/5.0 (Macintosh)' },
      );
      const againBody = await again.json() as { accessToken: string };
      const againHeaders = {
        ...sessionHeaders(again),
        authorization: `Bearer ${againBody.accessToken}`,
      };
      const all = await post('/v1/app/auth/sessions/end-all', { password }, againHeaders);
      expect(all.status).toBe(204);
      expect(all.headers.getSetCookie().some((cookie) => cookie.startsWith('__Host-xn_renew=;')))
        .toBe(true);
      expect((await post('/v1/app/auth/renew', {}, againHeaders)).status).toBe(401);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);

  it('keeps the actor cookies when ending another family races an actor renewal (XNU-284)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(
      `${base}${path}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      },
    );
    const get = (path: string, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      headers,
    });
    const original = PostgresAuthStore.prototype.revokeSession;
    let release: () => void = () => undefined;
    const paused = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered = false;
    PostgresAuthStore.prototype.revokeSession = async function revokeAfterPause(
      accountId: string,
      sessionId: string,
      now: Date,
    ) {
      entered = true;
      await paused;
      return original.call(this, accountId, sessionId, now);
    };
    try {
      const password = 'correct horse battery';
      const before = sent.length;
      expect((await post('/v1/app/auth/sign-up', {
        email: 'carla@example.com', password, timeZone: 'UTC',
      })).status).toBe(202);
      const link = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[before] ?? '{}').Text as string);
      expect((await post('/v1/app/auth/confirm', { token: link?.[1] ?? '' })).status).toBe(200);
      const phone = await post(
        '/v1/app/auth/sign-in',
        { email: 'carla@example.com', password },
        { 'user-agent': 'Mozilla/5.0 (iPhone)' },
      );
      const desktop = await post(
        '/v1/app/auth/sign-in',
        { email: 'carla@example.com', password },
        { 'user-agent': 'Mozilla/5.0 (Macintosh)' },
      );
      expect(phone.status).toBe(200);
      expect(desktop.status).toBe(200);
      const desktopBody = await desktop.json() as { accessToken: string };
      const desktopHeaders: Record<string, string> = {
        ...sessionHeaders(desktop),
        authorization: `Bearer ${desktopBody.accessToken}`,
      };
      const listed = ((await (await get('/v1/app/auth/sessions', desktopHeaders)).json()) as {
        sessions: SessionRow[];
      }).sessions;
      const phoneId = listed.find((row) => !row.current && row.device.includes('iPhone'))?.id;
      expect(phoneId).toBeTruthy();

      const ending = post(
        `/v1/app/auth/sessions/${phoneId}/end`,
        { password },
        desktopHeaders,
      );
      await new Promise<void>((resolve, reject) => {
        const started = Date.now();
        const tick = (): void => {
          if (entered) {
            resolve();
            return;
          }
          if (Date.now() - started > 5_000) {
            reject(new Error('timed out waiting for the paused revocation'));
            return;
          }
          setTimeout(tick, 20);
        };
        tick();
      });
      const renewed = await post('/v1/app/auth/renew', {}, desktopHeaders);
      expect(renewed.status).toBe(200);
      const renewedHeaders = {
        ...sessionHeaders(renewed),
        authorization: desktopHeaders.authorization ?? '',
      };
      release();
      const ended = await ending;
      expect(ended.status).toBe(204);
      expect(ended.headers.getSetCookie()
        .some((cookie) => cookie.startsWith('__Host-xn_renew=;'))).toBe(false);
      expect(ended.headers.getSetCookie()
        .some((cookie) => cookie.startsWith('__Host-xn_csrf=;'))).toBe(false);
      const listedAfter = await get('/v1/app/auth/sessions', renewedHeaders);
      expect(listedAfter.status).toBe(200);
      const after = ((await listedAfter.json()) as { sessions: SessionRow[] }).sessions;
      expect(after).toHaveLength(1);
      expect(after[0]?.current).toBe(true);
      expect((await post('/v1/app/auth/renew', {}, renewedHeaders)).status).toBe(200);
    } finally {
      release();
      PostgresAuthStore.prototype.revokeSession = original;
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
