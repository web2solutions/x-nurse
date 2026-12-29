import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import {
  hashPassword, HealthFieldVault, migrateUp, migrationsDirectory, PostgresFileStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { Application } from './index';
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

/**
 * The cookie jar and CSRF double-submit header of a sign-in or renew answer, presented the
 * way the browser would on the cookie routes (XNU-42).
 */
function sessionHeaders(response: Response): Record<string, string> {
  const set = response.headers.getSetCookie();
  const renew = set.find((cookie) => cookie.startsWith('__Host-xn_renew='))!.split(';')[0]!;
  const marker = set.find((cookie) => cookie.startsWith('__Host-xn_csrf='))!.split(';')[0]!;
  return { cookie: `${renew}; ${marker}`, 'x-csrf-token': marker.split('=')[1]! };
}

describe('api composition root', () => {
  it('answers /v1/health from the migrated database with security and CORS headers', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const application = new Application(env, { open: () => database });
    await expect(application.verify()).rejects.toThrow('refuses to start');
    const base = await listenForTest(application);
    try {
      const allowed = await fetch(`${base}/v1/health`, { headers: { origin: 'http://127.0.0.1:5176' } });
      expect(allowed.status).toBe(200);
      expect(await allowed.json()).toEqual({
        status: 'ok',
        database: 'ok',
      });
      expect(allowed.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5176');
      const site = await fetch(`${base}/v1/health`, { headers: { origin: 'http://127.0.0.1:3100' } });
      expect(site.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:3100');
      expect(site.headers.get('access-control-allow-credentials')).toBe('true');
      expect(allowed.headers.get('x-content-type-options')).toBe('nosniff');
      expect(allowed.headers.get('cache-control')).toBe('no-store');

      const foreign = await fetch(`${base}/v1/health`, { headers: { origin: 'https://evil.example' } });
      expect(foreign.headers.get('access-control-allow-origin')).toBeNull();

      const preflight = await fetch(`${base}/v1/health`, {
        method: 'OPTIONS',
        headers: { origin: 'http://127.0.0.1:5176' },
      });
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get('access-control-allow-credentials')).toBe('true');
    } finally {
      await application.stop();
    }
  });

  it('wires the SMTP queue when production mail is configured', async () => {
    const database = await dryRunDatabase();
    const application = new Application({
      ...env,
      APP_ENV: 'production',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '2525',
      MAIL_FROM: 'no-reply@x-nurse.app',
      SECURITY_MAIL_TO: 'security@x-nurse.app',
    }, { open: () => database });
    try {
      expect(application.config.mail).toEqual({
        mode: 'smtp',
        host: '127.0.0.1',
        port: 2525,
        from: 'no-reply@x-nurse.app',
        securityTo: 'security@x-nurse.app',
      });
    } finally {
      await application.stop();
    }
  });

  it('reports 503 when the database is gone, and 404, 405, 400, 413 for bad requests', async () => {
    const database = await dryRunDatabase();
    const application = new Application(env, { open: () => database });
    await database.close();
    const base = await listenForTest(application);
    try {
      const health = await fetch(`${base}/v1/health`);
      expect(health.status).toBe(503);
      expect(await health.json()).toEqual({
        status: 'degraded',
        database: 'unavailable',
      });
      expect((await fetch(`${base}/v1/admin/unknown`)).status).toBe(404);
      expect((await fetch(`${base}/v1/health`, { method: 'DELETE' })).status).toBe(405);
      const broken = await fetch(`${base}/v1/health`, { method: 'POST', body: '{nope' });
      expect(broken.status).toBe(400);
      const huge = await fetch(`${base}/v1/health`, {
        method: 'POST',
        body: 'x'.repeat(1024 * 1024 + 1),
      });
      expect(huge.status).toBe(413);
      expect(await huge.json()).toEqual({ code: 'payload_too_large', fields: [] });
      const limit = await fetch(`${base}/v1/health`, { method: 'POST', body: `"${'x'.repeat(1024 * 1024 - 2)}"` });
      expect(limit.status).toBe(405);
    } finally {
      await application.stop();
    }
  });

  it('runs the customer auth routes on Postgres with an HttpOnly renewal cookie', async () => {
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
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'ana@example.com', password: 'correct horse battery' };
      expect((await post('/v1/app/auth/sign-up', { email: 1 })).status).toBe(400);
      const weak = await post('/v1/app/auth/sign-up', { ...credentials, password: 'short', timeZone: 'UTC' });
      expect(await weak.json()).toEqual({ code: 'validation_failed', fields: ['password'] });
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      const link = /http:\/\/127\.0\.0\.1:5176\/confirmar#([\w-]+)/u.exec(JSON.parse(sent[0]!).Text as string);
      expect((await post('/v1/app/auth/sign-in', credentials)).status).toBe(403);
      expect((await post('/v1/app/auth/confirm', { token: 'nope' })).status).toBe(400);
      expect((await post('/v1/app/auth/confirm', { token: link![1] })).status).toBe(200);
      expect((await post('/v1/app/auth/sign-in', { ...credentials, password: 'wrong password!!' })).status).toBe(401);
      expect((await post('/v1/app/auth/sign-in', {})).status).toBe(400);

      const signed = await post('/v1/app/auth/sign-in', credentials, { 'user-agent': 'e2e' });
      expect(signed.status).toBe(200);
      const issued = signed.headers.getSetCookie();
      const cookie = issued.find((entry) => entry.startsWith('__Host-xn_renew='))!;
      expect(cookie).toMatch(/^__Host-xn_renew=[\w-]+; Path=\/; Expires=.+; HttpOnly; Secure; SameSite=None$/u);
      // XNU-42: the CSRF marker cookie rides along, readable (never HttpOnly) by design.
      const marker = issued.find((entry) => entry.startsWith('__Host-xn_csrf='))!;
      expect(marker).toMatch(/^__Host-xn_csrf=[\w-]+; Path=\/; Expires=.+; Secure; SameSite=None$/u);
      const session = await signed.json() as {
        accessToken: string; email: string; csrfToken: string;
      };
      const markerValue = marker.slice('__Host-xn_csrf='.length).split(';')[0] ?? '';
      expect(session.csrfToken).toBe(markerValue);
      expect(session.email).toBe('ana@example.com');
      expect(JSON.stringify(session)).not.toContain(cookie.split(';')[0]!.split('=')[1]);

      const me = await fetch(`${base}/v1/app/me`, { headers: { authorization: `Bearer ${session.accessToken}` } });
      expect(await me.json()).toEqual({
        email: 'ana@example.com', hasPassword: true, googleLinked: false,
      });
      expect((await fetch(`${base}/v1/app/me`)).status).toBe(401);
      expect((await fetch(`${base}/v1/app/me`, { headers: { authorization: 'Bearer x.y.z' } })).status).toBe(401);

      const probe = await fetch(`${base}/v1/app/auth/session`, {
        headers: { cookie: `${cookie.split(';')[0]!}; ${marker.split(';')[0]!}` },
      });
      expect(probe.status).toBe(200);
      expect(await probe.json()).toEqual({ email: 'ana@example.com', csrfToken: session.csrfToken });
      // Nobody signed in is an answer: a 401 is an error in each visitor's browser (005/FR-033).
      const visitor = await fetch(`${base}/v1/app/auth/session`);
      expect([visitor.status, await visitor.json()]).toEqual([200, { email: null }]);
      const stranger = await fetch(`${base}/v1/app/auth/session`, { headers: { cookie: '__Host-xn_renew=none; __Host-xn_csrf=x' } });
      expect([stranger.status, await stranger.json()]).toEqual([200, { email: null }]);

      const renewCookie = cookie.split(';')[0]!;
      // XNU-42: the renewal cookie without the CSRF header is refused before any session work.
      const noJson = await fetch(`${base}/v1/app/auth/renew`, { method: 'POST', headers: { cookie: renewCookie } });
      expect(noJson.status).toBe(403);
      // A form post with the marker still dies on the JSON content-type check (401).
      const formPost = await fetch(`${base}/v1/app/auth/renew`, {
        method: 'POST',
        headers: sessionHeaders(signed),
      });
      expect(formPost.status).toBe(401);
      const noMarker = await post('/v1/app/auth/renew', {}, { cookie: renewCookie });
      expect(noMarker.status).toBe(403);
      expect(await noMarker.json()).toEqual({ code: 'csrf_mismatch', fields: [] });
      const wrongMarker = await post(
        '/v1/app/auth/renew',
        {},
        { cookie: `${renewCookie}; __Host-xn_csrf=wrong`, 'x-csrf-token': 'also-wrong' },
      );
      expect(wrongMarker.status).toBe(403);
      const renewed = await post('/v1/app/auth/renew', {}, sessionHeaders(signed));
      expect(renewed.status).toBe(200);
      const reused = await post('/v1/app/auth/renew', {}, sessionHeaders(signed));
      expect(reused.status).toBe(401);
      expect(reused.headers.getSetCookie().join('; ')).toContain('Expires=Thu, 01 Jan 1970');
      expect((await post('/v1/app/auth/renew', {}, sessionHeaders(renewed))).status).toBe(401);
      expect((await post('/v1/app/auth/renew', {})).status).toBe(401);

      const again = await post('/v1/app/auth/sign-in', credentials);
      const out = await post('/v1/app/auth/sign-out', {}, sessionHeaders(again));
      expect(out.status).toBe(204);
      expect((await post('/v1/app/auth/sign-out', {})).status).toBe(204);
    } finally {
      await application.stop();
    }
  });

  it('runs password recovery: mail link, single use, sessions end, notice out (002/FR-004, FR-028, FR-030)', async () => {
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
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'bia@example.com', password: 'correct horse battery' };
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      const confirmation = /\/confirmar#([\w-]+)/u.exec(JSON.parse(sent[0]!).Text as string);
      expect((await post('/v1/app/auth/confirm', { token: confirmation![1] })).status).toBe(200);
      const signed = await post('/v1/app/auth/sign-in', credentials);

      // The same 202 for an unknown address, and no mail for it.
      expect((await post('/v1/app/auth/forgot-password', { email: 1 })).status).toBe(400);
      expect((await post('/v1/app/auth/forgot-password', { email: 'nobody@example.com' })).status).toBe(202);
      expect(sent).toHaveLength(1);
      const asked = await post('/v1/app/auth/forgot-password', { email: credentials.email });
      expect(asked.status).toBe(202);
      expect(await asked.json()).toEqual({ status: 'recovery_sent' });
      expect(sent).toHaveLength(2);
      const recovery = /\/recuperar-senha#([\w-]+)/u.exec(JSON.parse(sent[1]!).Text as string);
      const token = recovery![1]!;

      expect((await post('/v1/app/auth/reset-password', { token: 'nope', password: 'a brand new passphrase' })).status)
        .toBe(400);
      const weak = await post('/v1/app/auth/reset-password', { token, password: 'short' });
      expect(weak.status).toBe(400);
      expect(await weak.json()).toEqual({ code: 'validation_failed', fields: ['password'] });

      const reset = await post('/v1/app/auth/reset-password', { token, password: 'a brand new passphrase' });
      expect(reset.status).toBe(200);
      expect(await reset.json()).toEqual({ status: 'reset' });
      // Single use, and the notice of AC-028.1 holds no secret and no link.
      expect((await post('/v1/app/auth/reset-password', { token, password: 'a brand new passphrase' })).status)
        .toBe(400);
      expect(sent).toHaveLength(3);
      const notice = JSON.parse(sent[2]!) as { To: { Email: string }[]; Text: string };
      expect(notice.To[0]!.Email).toBe('bia@example.com');
      expect(notice.Text).not.toContain('http');
      expect(notice.Text).not.toContain(token);

      // Every previous session is over (AC-030.1); the old password dies with them.
      expect((await post('/v1/app/auth/renew', {}, sessionHeaders(signed))).status).toBe(401);
      expect((await post('/v1/app/auth/sign-in', credentials)).status).toBe(401);
      expect((await post('/v1/app/auth/sign-in', { ...credentials, password: 'a brand new passphrase' })).status)
        .toBe(200);
    } finally {
      await application.stop();
    }
  });

  it('changes the password signed in: re-auth, policy, notice, other sessions end (002/FR-027..FR-030, AC-030.1)', async () => {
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
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'caio@example.com', password: 'correct horse battery' };
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      const confirmation = /\/confirmar#([\w-]+)/u.exec(JSON.parse(sent[0]!).Text as string);
      expect((await post('/v1/app/auth/confirm', { token: confirmation![1] })).status).toBe(200);

      // Two sessions of one account: the desktop makes the change, the phone survives the test.
      const desktop = await post('/v1/app/auth/sign-in', credentials, { 'user-agent': 'desktop' });
      const phone = await post('/v1/app/auth/sign-in', credentials, { 'user-agent': 'phone' });
      expect(desktop.status).toBe(200);
      expect(phone.status).toBe(200);

      // XNU-42: the cookie route demands the CSRF double-submit marker before any session work.
      const desktopCookie = desktop.headers.getSetCookie()
        .find((entry) => entry.startsWith('__Host-xn_renew='))!.split(';')[0]!;
      const noMarker = await post('/v1/app/auth/change-password', {
        currentPassword: credentials.password,
        password: 'a fresh long passphrase',
      }, { cookie: desktopCookie });
      expect(noMarker.status).toBe(403);
      expect(await noMarker.json()).toEqual({ code: 'csrf_mismatch', fields: [] });

      // FR-029: the current password re-authenticates; a stolen access credential cannot rotate.
      const wrongCurrent = await post('/v1/app/auth/change-password', {
        currentPassword: 'not the current one',
        password: 'a fresh long passphrase',
      }, sessionHeaders(desktop));
      expect(wrongCurrent.status).toBe(401);
      expect(await wrongCurrent.json()).toEqual({ code: 'invalid_credentials', fields: [] });

      // FR-027: the policy and the offline breached list still govern the new password.
      const weak = await post('/v1/app/auth/change-password', {
        currentPassword: credentials.password,
        password: 'short',
      }, sessionHeaders(desktop));
      expect(weak.status).toBe(400);
      expect(await weak.json()).toEqual({ code: 'validation_failed', fields: ['password'] });
      // 'password1234' has 12 characters, so the refusal can only come from the breached list.
      const breached = await post('/v1/app/auth/change-password', {
        currentPassword: credentials.password,
        password: 'password1234',
      }, sessionHeaders(desktop));
      expect(breached.status).toBe(400);
      expect(await breached.json()).toEqual({ code: 'password_breached', fields: ['password'] });
      // Nothing changed yet: the phone session still renews and the notice never went out.
      expect((await post('/v1/app/auth/renew', {}, sessionHeaders(phone))).status).toBe(200);
      expect(sent).toHaveLength(1);

      const changed = await post('/v1/app/auth/change-password', {
        currentPassword: credentials.password,
        password: 'a fresh long passphrase',
      }, sessionHeaders(desktop));
      expect(changed.status).toBe(200);
      expect(await changed.json()).toEqual({ status: 'changed' });

      // FR-028: the notice holds no secret and no link that signs anyone in.
      expect(sent).toHaveLength(2);
      const notice = JSON.parse(sent[1]!) as { To: { Email: string }[]; Text: string };
      expect(notice.To[0]!.Email).toBe('caio@example.com');
      expect(notice.Text).not.toContain('http');
      expect(notice.Text).not.toContain('a fresh long passphrase');

      // AC-030.1: the other session cannot renew; the changing session still can (FR-030).
      expect((await post('/v1/app/auth/renew', {}, sessionHeaders(phone))).status).toBe(401);
      expect((await post('/v1/app/auth/renew', {}, sessionHeaders(desktop))).status).toBe(200);
      // The old password is dead, the new one signs in.
      expect((await post('/v1/app/auth/sign-in', credentials)).status).toBe(401);
      expect((await post('/v1/app/auth/sign-in', {
        email: credentials.email,
        password: 'a fresh long passphrase',
      })).status).toBe(200);
    } finally {
      await application.stop();
    }
  });

  it('refuses an 11-character and a breached password, accepts 128 characters (002/AC-027.1)', async () => {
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
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      // 'qwerty123456' has 12 characters, so the length rule passes and the refusal can only
      // come from the offline breached list shipped with the API (002/FR-027).
      const short = await post('/v1/app/auth/sign-up', { email: 'duda@example.com', password: 'onlyeleven1', timeZone: 'UTC' });
      expect(short.status).toBe(400);
      expect(await short.json()).toEqual({ code: 'validation_failed', fields: ['password'] });
      const breached = await post('/v1/app/auth/sign-up', { email: 'duda@example.com', password: 'qwerty123456', timeZone: 'UTC' });
      expect(breached.status).toBe(400);
      expect(await breached.json()).toEqual({ code: 'password_breached', fields: ['password'] });
      expect(sent).toHaveLength(0);
      expect((await post('/v1/app/auth/sign-in', { email: 'duda@example.com', password: 'qwerty123456' })).status).toBe(401);

      // 128 characters pass unchanged (002/FR-027: never truncated).
      const credentials = { email: 'duda@example.com', password: 'a'.repeat(128) };
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      const confirmation = /\/confirmar#([\w-]+)/u.exec(JSON.parse(sent[0]!).Text as string);
      expect((await post('/v1/app/auth/confirm', { token: confirmation![1] })).status).toBe(200);

      // The recovery reset applies the same refusal and spends no token.
      expect((await post('/v1/app/auth/forgot-password', { email: credentials.email })).status).toBe(202);
      const recovery = /\/recuperar-senha#([\w-]+)/u.exec(JSON.parse(sent[1]!).Text as string);
      const token = recovery![1]!;
      const refused = await post('/v1/app/auth/reset-password', { token, password: 'qwerty123456' });
      expect(refused.status).toBe(400);
      expect(await refused.json()).toEqual({ code: 'password_breached', fields: ['password'] });
      const reset = await post('/v1/app/auth/reset-password', { token, password: 'a brand new passphrase' });
      expect(reset.status).toBe(200);
    } finally {
      await application.stop();
    }
  });

  it('answers the same 202 for known and unknown addresses under a mail outage (002/FR-004)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // Mail delivery works for confirmation but every recovery send fails.
    const application = new Application(env, {
      open: () => database,
      fetch: async (_url, init) => (
        String(init.body).includes('Recupere sua senha')
          ? new Response('down', { status: 500 })
          : new Response('{}', { status: 200 })
      ),
    });
    const base = await listenForTest(application);
    const post = (path: string, body: unknown) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'cida@example.com', password: 'correct horse battery' };
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      const [known, unknown] = await Promise.all([
        post('/v1/app/auth/forgot-password', { email: credentials.email }),
        post('/v1/app/auth/forgot-password', { email: 'nobody@example.com' }),
      ]);
      const answers = await Promise.all([known.json(), unknown.json()]);
      expect([known.status, unknown.status]).toEqual([202, 202]);
      expect(answers).toEqual([{ status: 'recovery_sent' }, { status: 'recovery_sent' }]);
    } finally {
      await application.stop();
    }
  });

  it('answers sign-up the same 202 under a mail outage (002/FR-004, no oracle)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // Every confirmation send fails; other mail still "works".
    const application = new Application(env, {
      open: () => database,
      fetch: async (_url, init) => (
        String(init.body).includes('Confirme seu e-mail')
          ? new Response('down', { status: 500 })
          : new Response('{}', { status: 200 })
      ),
    });
    const base = await listenForTest(application);
    const post = (path: string, body: unknown) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'duda@example.com', password: 'correct horse battery' };
      // A new address under the outage: created, mail lost, still the same 202.
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      // A taken address is indistinguishable from the new one.
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      // Sign-in of the unconfirmed account resends the confirmation; the answer stays the
      // confirmation_required 403, never a mail-outage 500 that confirms the password.
      expect((await post('/v1/app/auth/sign-in', credentials)).status).toBe(403);
    } finally {
      await application.stop();
    }
  });

  it('runs operator sign-in with a second factor and bearer sessions (003/FR-002)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES ('00000000-0000-4000-8000-00000000000a', 'root@example.com', :hash, ARRAY['super admin'])`,
      { replacements: { hash: await hashPassword('operator long password') } },
    );
    const application = new Application(env, { open: () => database });
    const base = await listenForTest(application);
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'root@example.com', password: 'operator long password' };
      expect((await post('/v1/admin/auth/sign-in', { email: 1 })).status).toBe(400);
      expect((await post('/v1/admin/auth/sign-in', { ...credentials, password: 'wrong password!!' })).status)
        .toBe(401);
      const started = await post('/v1/admin/auth/sign-in', credentials, { 'user-agent': 'e2e' });
      const enroll = await started.json() as { status: string; ticket: string; secret: string };
      expect(enroll.status).toBe('enroll');
      expect((await post('/v1/admin/auth/enroll', { ticket: 1 })).status).toBe(400);
      expect((await post('/v1/admin/auth/enroll', { ticket: enroll.ticket, code: '000000' })).status).toBe(401);
      const code = totp(enroll.secret, new Date());
      const enrolled = await post('/v1/admin/auth/enroll', { ticket: enroll.ticket, code }, { 'user-agent': 'e2e' });
      expect(enrolled.status).toBe(200);
      const session = await enrolled.json() as { token: string; email: string; roles: string[] };
      expect(session).toMatchObject({ email: 'root@example.com', roles: ['super admin'] });
      expect(JSON.stringify(session)).not.toContain('renewal');
      const issued = enrolled.headers.getSetCookie().find((cookie) => cookie.startsWith('__Host-xn_op_renew='));
      expect(issued).toContain('HttpOnly');
      const renewal = issued?.split(';')[0] ?? '';
      const marker = enrolled.headers.getSetCookie()
        .find((cookie) => cookie.startsWith('__Host-xn_op_csrf='))?.split(';')[0] ?? '';
      expect(marker).toContain('__Host-xn_op_csrf=');
      expect((await post('/v1/admin/auth/renew', {}, { cookie: renewal })).status).toBe(403);
      const renewed = await post('/v1/admin/auth/renew', {}, {
        cookie: `${renewal}; ${marker}`,
        'x-csrf-token': marker.slice('__Host-xn_op_csrf='.length),
      });
      expect(renewed.status).toBe(200);
      const next = await renewed.json() as { token: string };
      expect(next.token).not.toBe(session.token);
      expect((await fetch(`${base}/v1/admin/me`, { headers: { authorization: `Bearer ${session.token}` } })).status)
        .toBe(401);
      const rotated = renewed.headers.getSetCookie().find((cookie) => cookie.startsWith('__Host-xn_op_renew='));
      expect(rotated?.split(';')[0]).not.toBe(renewal);
      const rotatedMarker = renewed.headers.getSetCookie()
        .find((cookie) => cookie.startsWith('__Host-xn_op_csrf='))?.split(';')[0] ?? '';

      const bearer = { authorization: `Bearer ${next.token}` };
      const me = await fetch(`${base}/v1/admin/me`, { headers: bearer });
      expect(await me.json()).toEqual({ email: 'root@example.com', roles: ['super admin'] });
      expect((await fetch(`${base}/v1/admin/me`)).status).toBe(401);
      expect((await post('/v1/admin/auth/sign-in', credentials)).status).toBe(200);
      const signedOut = await post('/v1/admin/auth/sign-out', {}, {
        ...bearer,
        cookie: `${rotated?.split(';')[0] ?? ''}; ${rotatedMarker}`,
        'x-csrf-token': rotatedMarker.slice('__Host-xn_op_csrf='.length),
      });
      expect(signedOut.status).toBe(204);
      expect(signedOut.headers.getSetCookie().some((cookie) => cookie.startsWith('__Host-xn_op_renew=;'))).toBe(true);
      expect((await post('/v1/admin/auth/sign-out', {})).status).toBe(204);
      expect((await fetch(`${base}/v1/admin/me`, { headers: bearer })).status).toBe(401);
      expect((await post('/v1/admin/auth/renew', {}, {
        cookie: `${rotated?.split(';')[0] ?? ''}; ${rotatedMarker}`,
        'x-csrf-token': rotatedMarker.slice('__Host-xn_op_csrf='.length),
      })).status).toBe(401);

      const again = await post('/v1/admin/auth/sign-in', {
        ...credentials,
        code: totp(enroll.secret, new Date(Date.now() + 30_000)),
      });
      expect(again.status).toBe(200);
      const againRenewal = again.headers.getSetCookie()
        .find((cookie) => cookie.startsWith('__Host-xn_op_renew='))?.split(';')[0] ?? '';
      const againMarker = again.headers.getSetCookie()
        .find((cookie) => cookie.startsWith('__Host-xn_op_csrf='))?.split(';')[0] ?? '';
      const againSession = await again.json() as { token: string };
      const againRenewed = await post('/v1/admin/auth/renew', {}, {
        cookie: `${againRenewal}; ${againMarker}`,
        'x-csrf-token': againMarker.slice('__Host-xn_op_csrf='.length),
      });
      expect(againRenewed.status).toBe(200);
      const live = await againRenewed.json() as { token: string };
      const liveMarker = againRenewed.headers.getSetCookie()
        .find((cookie) => cookie.startsWith('__Host-xn_op_csrf='))?.split(';')[0] ?? '';
      expect((await post('/v1/admin/auth/renew', {}, {
        cookie: `${againRenewal}; ${liveMarker}`,
        'x-csrf-token': liveMarker.slice('__Host-xn_op_csrf='.length),
      })).status).toBe(401);
      expect((await fetch(`${base}/v1/admin/me`, {
        headers: { authorization: `Bearer ${live.token}` },
      })).status).toBe(401);
      expect(againSession.token).not.toBe(live.token);

      const [audit] = await database.query(
        "SELECT origin FROM audit_events WHERE action = 'operator_second_factor_enrolled'",
      );
      expect((audit as { origin: string }[])[0]!.origin).toBe('127.0.0.1 e2e');
    } finally {
      await application.stop();
    }
  });

  it('serves operator administration to the super admin only (003/FR-004, AC-004.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const hash = await hashPassword('operator long password');
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
         ('00000000-0000-4000-8000-0000000000c1', 'root@example.com', :hash, ARRAY['super admin']),
         ('00000000-0000-4000-8000-0000000000c2', 'editor@example.com', :hash, ARRAY['catalog editor'])`,
      { replacements: { hash } },
    );
    const sent: string[] = [];
    const mail = async (_url: string, init: RequestInit) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    };
    const application = new Application({ ...env, BACKOFFICE_ORIGIN: 'http://office.test/x' }, {
      open: () => database,
      fetch: mail,
    });
    const base = await listenForTest(application);
    const call = (method: string, path: string, body?: unknown, token?: string) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const signIn = async (email: string) => {
      const started = await call('POST', '/v1/admin/auth/sign-in', { email, password: 'operator long password' });
      type Started = { status: string; ticket?: string; secret?: string; token?: string };
      const body = await started.json() as Started;
      if (body.status !== 'enroll') {
        return body.token!;
      }
      const enrolled = await call('POST', '/v1/admin/auth/enroll', {
        ticket: body.ticket, code: totp(body.secret!, new Date()),
      });
      return (await enrolled.json() as { token: string }).token;
    };
    try {
      const root = await signIn('root@example.com');
      const editor = await signIn('editor@example.com');
      expect((await call('GET', '/v1/admin/operators')).status).toBe(401);
      expect((await call('GET', '/v1/admin/operators', undefined, editor)).status).toBe(403);
      const listed = await call('GET', '/v1/admin/operators', undefined, root);
      expect(listed.status).toBe(200);
      type Listed = { operators: { email: string; status: string }[] };
      const { operators } = await listed.json() as Listed;
      expect(operators.map((operator) => operator.email)).toEqual(['editor@example.com', 'root@example.com']);
      expect(JSON.stringify(operators)).not.toContain('hash');

      expect((await call('POST', '/v1/admin/operators', { email: 'x', roles: [] }, root)).status).toBe(400);
      expect((await call('POST', '/v1/admin/operators', { email: 'x@y', roles: ['support'] }, root)).status).toBe(400);
      const invited = await call('POST', '/v1/admin/operators', { email: 'new@example.com', roles: ['support'] }, root);
      expect(invited.status).toBe(201);
      const { operator } = await invited.json() as { operator: { id: string; status: string } };
      expect(operator.status).toBe('invited');
      expect((await call('POST', '/v1/admin/operators', { email: 'new@example.com', roles: ['support'] }, root)).status)
        .toBe(409);
      const link = /http:\/\/office\.test\/convite#[\w-]+/u.exec(sent.join(''))?.[0] ?? '';
      expect(link).not.toBe('');
      const resent = await call('POST', `/v1/admin/operators/${operator.id}/invite`, {}, root);
      expect(resent.status).toBe(200);
      const fresh = /http:\/\/office\.test\/convite#([\w-]+)/gu;
      const tokens = [...sent.join('').matchAll(fresh)].map((match) => match[1]!);
      expect(tokens).toHaveLength(2);
      expect((await call('POST', '/v1/admin/operators/not-a-uuid/invite', {}, root)).status).toBe(404);

      expect((await call('POST', '/v1/admin/auth/invite/accept', { token: tokens[0], password: 'operator long password' }))
        .status).toBe(400);
      expect((await call('POST', '/v1/admin/auth/invite/accept', { token: tokens[1], password: 'short' })).status)
        .toBe(400);
      expect((await call('POST', '/v1/admin/auth/invite/accept', {})).status).toBe(400);
      expect((await call('POST', '/v1/admin/auth/invite/accept', { token: tokens[1], password: 'operator long password' }))
        .status).toBe(204);
      expect((await call('POST', `/v1/admin/operators/${operator.id}/invite`, {}, root)).status).toBe(409);

      const rootId = '00000000-0000-4000-8000-0000000000c1';
      expect((await call('PUT', `/v1/admin/operators/${rootId}/roles`, { roles: ['owner'] }, root)).status).toBe(400);
      const last = await call('PUT', `/v1/admin/operators/${rootId}/roles`, { roles: ['support'] }, root);
      expect(last.status).toBe(409);
      expect(await last.json()).toEqual({ code: 'last_super_admin', fields: [] });
      expect((await call('PUT', `/v1/admin/operators/${rootId}/active`, { active: 'no' }, root)).status).toBe(400);
      expect((await call('PUT', `/v1/admin/operators/${rootId}/active`, { active: false }, root)).status).toBe(400);
      expect((await call('PUT', '/v1/admin/operators/bad/roles', { roles: ['support'] }, root)).status).toBe(404);
      expect((await call('PUT', '/v1/admin/operators/bad/active', { active: true }, root)).status).toBe(404);

      const off = await call('PUT', '/v1/admin/operators/00000000-0000-4000-8000-0000000000c2/active', { active: false }, root);
      expect(off.status).toBe(200);
      expect((await call('GET', '/v1/admin/me', undefined, editor)).status).toBe(401);
      const roles = await call('PUT', '/v1/admin/operators/00000000-0000-4000-8000-0000000000c2/roles', {
        roles: ['support', 'catalog editor'],
      }, root);
      expect(await roles.json()).toMatchObject({ roles: ['catalog editor', 'support'], status: 'disabled' });

      // 003/FR-012 and FR-013 routes are wired through the role gate.
      const unknown = '00000000-0000-4000-8000-0000000000ff';
      expect((await call('GET', `/v1/admin/accounts/${unknown}/reveals`, undefined, root)).status).toBe(404);
      expect((await call('POST', `/v1/admin/accounts/${unknown}/reveals`, {}, root)).status).toBe(400);
      expect((await call('GET', `/v1/admin/reveals/${unknown}`, undefined, root)).status).toBe(410);
      expect(await (await call('PUT', '/v1/admin/settings/reveal-minutes', { minutes: 20 }, root)).json())
        .toEqual({ minutes: 20 });
      expect(await (await call('GET', '/v1/admin/deletions', undefined, root)).json()).toEqual({ requests: [] });
      const reason = 'motivo bem longo';
      expect((await call('POST', '/v1/admin/deletions', { accountId: unknown, reason }, root)).status).toBe(404);
      expect((await call('POST', `/v1/admin/deletions/${unknown}/cancel`, {}, root)).status).toBe(404);
      expect((await call('POST', `/v1/admin/deletions/${unknown}/complete`, { confirmEmail: 'a@b.c' }, root)).status)
        .toBe(404);
      expect((await call('POST', '/v1/app/deletion/confirm', { token: 'x'.repeat(20) })).status).toBe(400);
      expect(await (await call('GET', '/v1/admin/feedback', undefined, root)).json()).toEqual({ entries: [] });
      expect((await call('POST', `/v1/admin/feedback/${unknown}/state`, { state: 'read' }, root)).status)
        .toBe(404);
      expect((await call('POST', `/v1/admin/feedback/${unknown}/notes`, { body: 'nota' }, root)).status)
        .toBe(404);
      expect((await call('POST', '/v1/app/feedback', { message: 'oi' })).status).toBe(401);
      expect(await (await call('GET', '/v1/admin/content/categories/guide', undefined, root)).json())
        .toEqual({ categories: [] });
      const guide = { slug: 'preparo', nameEn: 'Prep', namePt: 'Preparo' };
      const made = await call('POST', '/v1/admin/content/categories/guide', guide, root);
      expect(made.status).toBe(201);
      const { id: guideId } = await made.json() as { id: string };
      expect((await call('PUT', `/v1/admin/content/categories/guide/${guideId}`, guide, root)).status)
        .toBe(200);
      expect((await call('DELETE', `/v1/admin/content/categories/guide/${guideId}`, undefined, root)).status)
        .toBe(204);
      const term = { slug: 'meia-vida', fields: { termPt: 'Meia-vida' } };
      const created = await call('POST', '/v1/admin/editorial/term', term, root);
      expect(created.status).toBe(201);
      const { id: termId } = await created.json() as { id: string };
      expect((await call('GET', '/v1/admin/editorial/term', undefined, root)).status).toBe(200);
      expect((await call('PUT', `/v1/admin/editorial/term/${termId}`, term, root)).status).toBe(200);
      expect((await call('POST', `/v1/admin/editorial/term/${termId}/publish`, {}, root)).status).toBe(422);
      expect((await call('POST', `/v1/admin/editorial/term/${termId}/withdraw`, {}, root)).status).toBe(200);
      expect((await call('GET', `/v1/admin/editorial/term/${termId}/history`, undefined, root)).status)
        .toBe(200);
      expect((await call('POST', `/v1/admin/editorial/term/${termId}/restore`, { version: 1 }, root)).status)
        .toBe(404);
      expect(await (await call('GET', '/v1/public/editorial/term')).json()).toEqual({ entries: [] });
      const missing = '00000000-0000-4000-8000-0000000000ff';
      expect(await (await call('GET', `/v1/admin/comparison-pairs/${missing}`, undefined, root)).json())
        .toEqual({ pairs: [] });
      expect((await call('POST', `/v1/admin/comparison-pairs/${missing}`, { products: [missing, termId] }, root))
        .status).toBe(404);
      expect((await call('DELETE', `/v1/admin/comparison-pairs/${missing}/${missing}`, undefined, root))
        .status).toBe(404);
      expect(await (await call('GET', '/v1/public/catalog/categories/nada/pairs')).json())
        .toEqual({ pairs: [] });
      expect(await (await call('GET', '/v1/admin/legal', undefined, root)).json())
        .toEqual({ documents: [] });
      const legalText = { bodyPt: 'Termos completos em português.', bodyEn: 'Full terms in English.' };
      expect((await call('POST', '/v1/admin/legal/terms', legalText, root)).status).toBe(201);
      expect((await (await call('GET', '/v1/public/legal')).json() as { documents: unknown[] })
        .documents).toHaveLength(1);
      expect((await call('GET', '/v1/app/legal/pending')).status).toBe(401);
      expect(await (await call('GET', '/v1/admin/affiliates', undefined, root)).json())
        .toEqual({ affiliates: [], commissionCents: 0 });
      const jobs = await (await call('GET', '/v1/admin/jobs', undefined, root)).json() as {
        jobs: { job: string }[];
      };
      expect(jobs.jobs.map((entry) => entry.job))
        .toEqual([
          'training-drafts', 'site-refresh', 'exchange-rate', 'device-alerts',
          'exam-proposal-expiry',
        ]);
      const rerun = await call('POST', '/v1/admin/jobs/training-drafts/rerun', {}, root);
      expect(await rerun.json()).toMatchObject({ run: { status: 'succeeded', affected: 0 } });
      const alertsRerun = await call('POST', '/v1/admin/jobs/device-alerts/rerun', {}, root);
      expect(await alertsRerun.json()).toMatchObject({ run: { status: 'succeeded', affected: 0 } });
      const proposalsRerun = await call('POST', '/v1/admin/jobs/exam-proposal-expiry/rerun', {}, root);
      expect(await proposalsRerun.json())
        .toMatchObject({ run: { status: 'succeeded', affected: 0 } });
      expect((await call('POST', '/v1/admin/jobs/unknown/rerun', {}, root)).status).toBe(404);
      expect(await (await call('GET', '/v1/admin/exchange-rates', undefined, root)).json())
        .toEqual({ current: null, history: [] });
      const refresh = await call('GET', '/v1/admin/site-refresh', undefined, root);
      expect(await refresh.json())
        .toMatchObject({ pending: expect.any(Number), scopes: expect.any(Array) });
      const sweep = await call('POST', '/v1/jobs/site-refresh', {}, 'test-only-job-secret-0123456789abcdef');
      expect(sweep.status).toBe(200);
      expect(await sweep.json()).toMatchObject({ affected: 0 });
      const manual = await call('POST', '/v1/admin/exchange-rates', {
        rate: 5.25, reason: 'Fonte automática fora do ar',
      }, root);
      expect(await manual.json()).toMatchObject({ current: { source: 'manual', rate: 5.25 } });
      expect((await call('GET', `/v1/admin/affiliates/${missing}`, undefined, root)).status).toBe(404);
      expect((await call('POST', `/v1/admin/affiliates/${missing}/commissions/${missing}`, { action: 'approve' }, root))
        .status).toBe(404);
      expect((await call('POST', `/v1/admin/affiliates/${missing}/payouts/${missing}`, { action: 'approve' }, root))
        .status).toBe(404);
      expect((await call('POST', '/v1/app/legal/accept', { kind: 'terms', version: 1 })).status)
        .toBe(401);
    } finally {
      await application.stop();
    }
  });

  it('refuses operator invites when the backoffice origin is not configured', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES ('00000000-0000-4000-8000-0000000000d1', 'solo@example.com', :hash, ARRAY['catalog editor', 'super admin'])`,
      { replacements: { hash: await hashPassword('operator long password') } },
    );
    const application = new Application(env, { open: () => database });
    const base = await listenForTest(application);
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      const started = await post('/v1/admin/auth/sign-in', { email: 'solo@example.com', password: 'operator long password' });
      const enroll = await started.json() as { ticket: string; secret: string };
      const enrolled = await post('/v1/admin/auth/enroll', { ticket: enroll.ticket, code: totp(enroll.secret, new Date()) });
      const { token } = await enrolled.json() as { token: string };
      const refused = await post('/v1/admin/operators', { email: 'n@example.com', roles: ['support'] }, {
        authorization: `Bearer ${token}`,
      });
      expect(refused.status).toBe(503);
      expect(await refused.json()).toEqual({ code: 'invites_unavailable', fields: [] });
    } finally {
      await application.stop();
    }
  });

  it('answers 429 rate_limited after the failed sign-in limit, before checking the password (002/AC-021.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES ('00000000-0000-4000-8000-00000000000b', 'editor@example.com', :hash, ARRAY['catalog editor'])`,
      { replacements: { hash: await hashPassword('operator long password') } },
    );
    const application = new Application(env, { open: () => database });
    const base = await listenForTest(application);
    const post = (path: string, body: unknown) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    try {
      const wrong = { email: 'nobody@example.com', password: 'wrong password!!' };
      await Array.from({ length: 10 }).reduce(async (previous) => {
        await previous;
        expect((await post('/v1/app/auth/sign-in', wrong)).status).toBe(401);
      }, Promise.resolve());
      const limited = await post('/v1/app/auth/sign-in', wrong);
      expect(limited.status).toBe(429);
      expect(limited.headers.get('retry-after')).toBe('900');
      expect(await limited.json()).toEqual({ code: 'rate_limited', fields: [] });

      const operator = { email: 'editor@example.com', password: 'wrong password!!' };
      await Array.from({ length: 5 }).reduce(async (previous) => {
        await previous;
        expect((await post('/v1/admin/auth/sign-in', operator)).status).toBe(401);
      }, Promise.resolve());
      const right = { email: 'editor@example.com', password: 'operator long password' };
      expect((await post('/v1/admin/auth/sign-in', right)).status).toBe(429);

      const [audit] = await database.query("SELECT count(*)::int AS n FROM audit_events WHERE result = 'rejected'");
      expect(audit).toEqual([{ n: 5 }]);
    } finally {
      await application.stop();
    }
  });

  it('runs the catalog: role gate, bilingual publication, and public reads (XNU-80)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const hash = await hashPassword('operator long password');
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
       ('00000000-0000-4000-8000-0000000000c1', 'editor@example.com', :hash, ARRAY['catalog editor']),
       ('00000000-0000-4000-8000-0000000000c2', 'finance@example.com', :hash, ARRAY['affiliate finance'])`,
      { replacements: { hash } },
    );
    const application = new Application(env, { open: () => database });
    const base = await listenForTest(application);
    const call = (method: string, path: string, token?: string, body?: unknown) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const signIn = async (email: string) => {
      const answer = await call('POST', '/v1/admin/auth/sign-in', undefined, { email, password: 'operator long password' });
      return (await answer.json() as { token: string }).token;
    };
    try {
      const editor = await signIn('editor@example.com');
      const finance = await signIn('finance@example.com');
      expect((await call('GET', '/v1/admin/catalog/products')).status).toBe(401);
      expect((await call('GET', '/v1/admin/catalog/products', finance)).status).toBe(403);
      expect(await (await call('GET', '/v1/admin/catalog/categories', finance)).json())
        .toEqual({ code: 'role_denied', fields: [] });
      expect((await call('POST', '/v1/admin/catalog/categories', editor, { slug: 'Bad Slug' })).status).toBe(400);
      const category = await call('POST', '/v1/admin/catalog/categories', editor, {
        slug: 'recuperacao', nameEn: 'Recovery', namePt: 'Recuperação', color: null,
      });
      expect(category.status).toBe(201);
      const { id: categoryId } = await category.json() as { id: string };
      expect((await call('POST', '/v1/admin/catalog/categories', editor, {
        slug: 'recuperacao', nameEn: 'R', namePt: 'R', color: null,
      })).status).toBe(409);
      // The migration seeds the `compounded` category of group products (0019 item 17),
      // so the list holds it next to the one created above.
      expect(await (await call('GET', '/v1/admin/catalog/categories', editor)).json())
        .toMatchObject({ categories: [{ slug: 'compounded' }, { slug: 'recuperacao' }] });

      const draft = {
        slug: 'bpc-157',
        name: 'BPC-157',
        type: 'peptide',
        categoryId,
        facts: {
          evidenceGrade: 'B',
          safetyGrade: null,
          regulatoryStatus: '',
          halfLife: '4 h',
          vialSize: null,
          commonDose: null,
          primaryRoute: null,
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: 365,
          reconstitutedShelfDays: 60,
        },
        texts: { summary: { pt: 'Resumo', en: '' } },
      };
      expect((await call('POST', '/v1/admin/catalog/products', editor, { ...draft, type: 'x' })).status).toBe(400);
      const created = await call('POST', '/v1/admin/catalog/products', editor, draft);
      expect(created.status).toBe(201);
      type Created = { id: string; facts: { regulatoryStatus: string | null } };
      const product = await created.json() as Created;
      expect(product.facts.regulatoryStatus).toBeNull();
      const path = `/v1/admin/catalog/products/${product.id}`;
      const refused = await call('POST', `${path}/publish`, editor);
      expect(refused.status).toBe(422);
      expect(await refused.json()).toEqual({ code: 'translation_missing', fields: ['summary.en'] });
      expect((await call('GET', '/v1/public/catalog/products/bpc-157')).status).toBe(404);

      expect((await call('PUT', path, editor, { nope: true })).status).toBe(400);
      const updated = await call('PUT', path, editor, { ...draft, texts: { summary: { pt: 'Resumo', en: 'Summary' } } });
      expect(updated.status).toBe(200);
      const firstPublish = await call('POST', `${path}/publish`, editor);
      expect(firstPublish.status).toBe(200);
      expect(await firstPublish.json()).toMatchObject({ version: 1 });
      expect(await (await call('GET', path, editor)).json()).toMatchObject({ lifecycle: 'published' });

      // 003/FR-009, AC-009.1 (XNU-171): every publish keeps a version; restoring copies one
      // back as the draft without touching the history.
      expect((await call('GET', `${path}/history`, finance)).status).toBe(403);
      const renamed = await call('PUT', path, editor, {
        ...draft, name: 'BPC-157 AC', texts: { summary: { pt: 'Resumo', en: 'Summary' } },
      });
      expect(renamed.status).toBe(200);
      const secondPublish = await call('POST', `${path}/publish`, editor);
      expect(await secondPublish.json()).toMatchObject({ version: 2 });
      const history = await call('GET', `${path}/history`, editor);
      expect(history.status).toBe(200);
      expect(await history.json()).toMatchObject({
        publications: [
          { version: 2, snapshot: { name: 'BPC-157 AC' } },
          { version: 1, snapshot: { name: 'BPC-157' } },
        ],
      });
      expect((await call('POST', `${path}/restore`, editor, {})).status).toBe(400);
      expect((await call('POST', `${path}/restore`, editor, { version: 9 })).status).toBe(404);
      expect((await call('POST', `${path}/restore`, finance, { version: 1 })).status).toBe(403);
      const restored = await call('POST', `${path}/restore`, editor, { version: 1 });
      expect(restored.status).toBe(200);
      // Restoring unpublishes, so the answer confirms the site refresh like a publish.
      expect(await restored.json()).toMatchObject({
        lifecycle: 'draft', name: 'BPC-157', siteRefresh: 'pending',
      });
      expect(await (await call('GET', `${path}/history`, editor)).json())
        .toMatchObject({ publications: [{ version: 2 }, { version: 1 }] });
      expect(await (await call('POST', `${path}/publish`, editor)).json())
        .toMatchObject({ version: 3 });
      expect(await (await call('GET', '/v1/admin/catalog/products?type=peptide&lifecycle=published', editor)).json())
        .toMatchObject({ products: [{ slug: 'bpc-157' }] });

      const shown = await call('GET', '/v1/public/catalog/products/bpc-157');
      expect(await shown.json()).toMatchObject({ name: 'BPC-157', texts: { summary: { en: 'Summary' } } });
      expect(await (await call('GET', '/v1/public/catalog/products?type=peptide')).json())
        .toMatchObject({ products: [{ slug: 'bpc-157' }] });
      expect(await (await call('GET', '/v1/public/catalog/categories')).json())
        .toMatchObject({ categories: [{ slug: 'compounded' }, { slug: 'recuperacao' }] });

      expect((await call('POST', `${path}/archive`, editor)).status).toBe(200);
      expect((await call('GET', '/v1/public/catalog/products/bpc-157')).status).toBe(404);
      expect((await call('GET', '/v1/public/catalog/products/%E0%A4%A')).status).toBe(404);
      expect(await (await call('GET', '/v1/public/stacks')).json()).toEqual({ stacks: [] });
      expect((await call('GET', '/v1/public/stacks/missing')).status).toBe(404);
      const unknown = '/v1/admin/catalog/products/00000000-0000-4000-8000-000000000000';
      expect((await call('PUT', unknown, editor, draft)).status).toBe(409);

      const [rows] = await database.query(
        "SELECT count(*)::int AS n FROM audit_events WHERE action LIKE 'catalog:%' AND result = 'rejected'",
      );
      expect(rows).toEqual([{ n: 4 }]);
    } finally {
      await application.stop();
    }
  });

  it('serves the audit trail scoped by role, filtered, paginated, and exported (003/FR-018, AC-018.1)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const hash = await hashPassword('operator long password');
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
       ('00000000-0000-4000-8000-0000000000d1', 'root@example.com', :hash, ARRAY['super admin']),
       ('00000000-0000-4000-8000-0000000000d2', 'editor@example.com', :hash, ARRAY['catalog editor'])`,
      { replacements: { hash } },
    );
    const application = new Application(env, { open: () => database });
    const base = await listenForTest(application);
    const call = (method: string, path: string, token?: string, body?: unknown) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    try {
      const editorAnswer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'editor@example.com', password: 'operator long password',
      });
      const editor = (await editorAnswer.json() as { token: string }).token;
      expect((await call('GET', '/v1/admin/catalog/categories', editor)).status).toBe(200);

      const enrollAnswer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'root@example.com', password: 'operator long password',
      });
      const enroll = await enrollAnswer.json() as { ticket: string; secret: string };
      const enrolled = await call('POST', '/v1/admin/auth/enroll', undefined, {
        ticket: enroll.ticket, code: totp(enroll.secret, new Date()),
      });
      const admin = (await enrolled.json() as { token: string }).token;

      expect((await call('GET', '/v1/admin/audit')).status).toBe(401);
      expect((await call('GET', '/v1/admin/audit?from=nope', admin)).status).toBe(400);
      expect((await call('GET', '/v1/admin/audit?page=0', admin)).status).toBe(400);
      expect((await call('GET', '/v1/admin/audit?changes=yes', admin)).status).toBe(400);

      // Changes only: the allowed reads leave the trail, everything else stays.
      const changes = await (await call('GET', '/v1/admin/audit?changes=1&pageSize=200', admin))
        .json() as { entries: { action: string; result: string }[] };
      expect(changes.entries.length).toBeGreaterThan(0);
      expect(changes.entries.some((row) => /:read(-all|-own)?$/u.test(row.action) && row.result === 'allowed'))
        .toBe(false);
      expect((await call('GET', '/v1/admin/audit?changes=0', admin)).status).toBe(200);

      // AC-018.1: filtering by one operator shows only that operator's actions.
      const filtered = await (await call('GET', '/v1/admin/audit?operator=editor%40', admin))
        .json() as { total: number; entries: { operatorEmail: string; action: string }[] };
      expect(filtered.total).toBeGreaterThanOrEqual(2);
      expect(filtered.entries.every((row) => row.operatorEmail === 'editor@example.com')).toBe(true);
      expect(filtered.entries.some((row) => row.action === 'catalog:read')).toBe(true);

      // A non-admin reads only its own rows, whatever operator filter it sends (§6.1).
      const own = await (await call('GET', '/v1/admin/audit?operator=root', editor))
        .json() as { entries: { operatorEmail: string }[] };
      expect(own.entries.length).toBeGreaterThan(0);
      expect(own.entries.every((row) => row.operatorEmail === 'editor@example.com')).toBe(true);

      const byAction = await (await call('GET', '/v1/admin/audit?action=catalog', admin))
        .json() as { entries: { action: string }[] };
      expect(byAction.entries.length).toBeGreaterThan(0);
      expect(byAction.entries.every((row) => row.action.includes('catalog'))).toBe(true);

      const page = await (await call('GET', '/v1/admin/audit?page=2&pageSize=1', admin))
        .json() as { page: number; pageSize: number; total: number; entries: unknown[] };
      expect(page).toMatchObject({ page: 2, pageSize: 1 });
      expect(page.entries).toHaveLength(1);
      expect(page.total).toBeGreaterThanOrEqual(2);

      const exported = await (await call('GET', '/v1/admin/audit/export?operator=editor%40', admin))
        .json() as { csv: string };
      expect(exported.csv.startsWith('quando,operador,papeis,acao,alvo,resultado,origem,correlacao,justificativa\n')).toBe(true);
      expect(exported.csv).toContain('editor@example.com');
    } finally {
      await application.stop();
    }
  });

  it('serves the support account search and aggregate dashboard on Postgres (003/FR-011, FR-021, XNU-94)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const hash = await hashPassword('operator long password');
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
       ('00000000-0000-4000-8000-0000000000e1', 'agent@example.com', :hash, ARRAY['support']),
       ('00000000-0000-4000-8000-0000000000e2', 'editor@example.com', :hash, ARRAY['catalog editor'])`,
      { replacements: { hash } },
    );
    await database.query(
      `INSERT INTO groups (id, group_id, time_zone) VALUES
       ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f1', 'UTC')`,
    );
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, created_at) VALUES
       ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000f1',
        'ana@example.com', 'UTC', now()),
       ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000f1',
        'bia@example.com', 'UTC', now())`,
    );
    const application = new Application(env, { open: () => database });
    const base = await listenForTest(application);
    const call = (method: string, path: string, token?: string, body?: unknown) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    try {
      const editorAnswer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'editor@example.com', password: 'operator long password',
      });
      const editor = (await editorAnswer.json() as { token: string }).token;

      const enrollAnswer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'agent@example.com', password: 'operator long password',
      });
      const enroll = await enrollAnswer.json() as { ticket: string; secret: string };
      const enrolled = await call('POST', '/v1/admin/auth/enroll', undefined, {
        ticket: enroll.ticket, code: totp(enroll.secret, new Date()),
      });
      const support = (await enrolled.json() as { token: string }).token;

      // FR-011: support and super admin read accounts; other roles are denied before any read.
      expect((await call('GET', '/v1/admin/accounts')).status).toBe(401);
      expect((await call('GET', '/v1/admin/accounts', editor)).status).toBe(403);
      expect((await call('GET', `/v1/admin/accounts?q=${'x'.repeat(121)}`, support)).status)
        .toBe(400);

      const found = await (await call('GET', '/v1/admin/accounts?q=ana%40example.com', support))
        .json() as {
        total: number;
        accounts: {
          email: string;
          status: string;
          members: number;
          items: number;
          protocols: number;
          lastAccess: string | null;
        }[];
      };
      expect(found.total).toBe(1);
      expect(found.accounts[0]).toMatchObject({
        email: 'ana@example.com',
        status: 'pending',
        members: 2,
        items: 0,
        protocols: 0,
        lastAccess: null,
      });

      const listed = await (await call('GET', '/v1/admin/accounts', support))
        .json() as { total: number };
      expect(listed.total).toBe(2);

      // A user-typed LIKE wildcard matches literally, never as "any characters".
      const wildcard = await (await call(
        'GET',
        `/v1/admin/accounts?q=${encodeURIComponent('%')}`,
        support,
      )).json() as { total: number };
      expect(wildcard.total).toBe(0);

      // FR-021: every role reads the aggregate dashboard; no personal datum appears in it.
      const dashboard = await (await call('GET', '/v1/admin/dashboard', editor))
        .json() as Record<string, unknown>;
      expect(dashboard.accounts).toBeGreaterThanOrEqual(2);
      expect(dashboard.groups).toBeGreaterThanOrEqual(1);
      expect(dashboard.signUpsPerDay).toHaveLength(14);
      expect(dashboard.confirmedDosesPerDay).toHaveLength(14);
      expect('email' in dashboard).toBe(false);

      // The role gate audited both the denied editor read and the allowed support reads.
      const [attempts] = await database.query(
        `SELECT action, result FROM audit_events
         WHERE action IN ('accounts:read', 'dashboard:read') ORDER BY occurred_at`,
      );
      const rows = attempts as { action: string; result: string }[];
      expect(rows.some((row) => row.action === 'accounts:read' && row.result === 'rejected'))
        .toBe(true);
      expect(rows.some((row) => row.action === 'accounts:read' && row.result === 'allowed'))
        .toBe(true);
    } finally {
      await application.stop();
    }
  });

  it('creates a Google session from a verified ID token (001/AC-001.2)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const application = new Application({
      ...env,
      GOOGLE_CLIENT_ID: 'test-google-client',
      GOOGLE_TOKENINFO_URL: 'http://google.test/tokeninfo',
    }, {
      open: () => database,
      fetch: async (url) => {
        if (String(url).includes('id_token=bad-token')) {
          return new Response(JSON.stringify({ error: 'invalid_token' }), { status: 400 });
        }
        if (String(url).includes('/tokeninfo')) {
          return new Response(JSON.stringify({
            aud: 'test-google-client',
            sub: 'google-api-1',
            email: 'google.api@example.com',
            email_verified: 'true',
          }), { status: 200 });
        }
        return new Response('{}', { status: 200 });
      },
    });
    const base = await listenForTest(application);
    try {
      const refused = await fetch(`${base}/v1/app/auth/google`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken: '', timeZone: 'UTC' }),
      });
      expect(refused.status).toBe(400);
      const rejected = await fetch(`${base}/v1/app/auth/google`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ idToken: 'bad-token', timeZone: 'UTC' }),
      });
      expect(rejected.status).toBe(401);
      const signed = await fetch(`${base}/v1/app/auth/google`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': 'e2e' },
        body: JSON.stringify({ idToken: 'good-token', timeZone: 'America/Sao_Paulo' }),
      });
      expect(signed.status).toBe(200);
      const session = await signed.json() as { email: string; accessToken: string };
      expect(session.email).toBe('google.api@example.com');
      expect(session.accessToken.length).toBeGreaterThan(0);
    } finally {
      await application.stop();
    }
  });

  it('changes e-mail, exports the group, and refuses a shelf-life publish without days (002/AC-029.1, AC-031.1, 003/AC-006.2)', async () => {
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
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    try {
      const credentials = { email: 'ana@example.com', password: 'correct horse battery' };
      expect((await post('/v1/app/auth/sign-up', { ...credentials, timeZone: 'UTC' })).status).toBe(202);
      const confirm = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[0]!).Text as string);
      expect((await post('/v1/app/auth/confirm', { token: confirm![1] })).status).toBe(200);
      const signed = await post('/v1/app/auth/sign-in', credentials);
      const session = await signed.json() as { accessToken: string };
      const bearer = { authorization: `Bearer ${session.accessToken}` };

      expect((await post('/v1/app/auth/change-email', {
        email: 'nova@example.com', password: credentials.password,
      })).status).toBe(401);
      expect((await post('/v1/app/auth/change-email', { email: 'nova@example.com' }, bearer)).status).toBe(400);
      expect((await post('/v1/app/auth/change-email', {
        email: 'not-an-email', password: credentials.password,
      }, bearer)).status).toBe(400);
      expect((await post('/v1/app/auth/change-email', {
        email: 'nova@example.com', password: 'wrong password!!',
      }, bearer)).status).toBe(403);
      expect((await post('/v1/app/auth/sign-up', {
        email: 'taken@example.com', password: credentials.password, timeZone: 'UTC',
      })).status).toBe(202);
      expect((await post('/v1/app/auth/change-email', {
        email: 'taken@example.com', password: credentials.password,
      }, bearer)).status).toBe(409);
      expect((await post('/v1/app/auth/change-email', {
        email: 'nova@example.com', password: credentials.password,
      }, bearer)).status).toBe(202);
      const change = /confirmar-email#([\w-]+)/u.exec(
        JSON.parse(sent[sent.length - 1]!).Text as string,
      );
      expect((await post('/v1/app/auth/confirm-email-change', {})).status).toBe(400);
      expect((await post('/v1/app/auth/confirm-email-change', { token: 'missing-token' })).status)
        .toBe(400);
      expect((await post('/v1/app/auth/confirm-email-change', { token: change![1] })).status).toBe(200);
      const me = await fetch(`${base}/v1/app/me`, { headers: bearer });
      expect(await me.json()).toMatchObject({ email: 'nova@example.com' });

      expect((await post('/v1/app/group/export', {}, bearer)).status).toBe(400);
      expect((await post('/v1/app/group/export', { password: 'wrong password!!' }, bearer)).status)
        .toBe(403);
      const [groups] = await database.query(
        "SELECT id, group_id FROM accounts WHERE email = 'nova@example.com'",
      );
      const account = (groups as { id: string; group_id: string }[])[0];
      const groupId = account?.group_id;
      if (account === undefined || groupId === undefined) {
        throw new Error('account group missing');
      }
      const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 4) });
      await new PostgresFileStore(database, vault).saveFile(groupId, {
        id: '00000000-0000-4000-8000-0000000000f9',
        kind: 'lab_result',
        contentType: 'application/pdf',
        bytes: Buffer.from('%PDF'),
      });
      const [memberRows] = await database.query(
        'SELECT id FROM members WHERE group_id = :groupId',
        { replacements: { groupId } },
      );
      const memberId = (memberRows as { id: string }[])[0]?.id;
      if (memberId === undefined) {
        throw new Error('account member missing');
      }
      await database.query(
        `INSERT INTO profiles (member_id, group_id, sealed, updated_at)
         VALUES (:memberId, :groupId, '', :at)`,
        { replacements: { memberId, groupId, at: new Date() } },
      );
      await database.query(
        `INSERT INTO member_cycle_estimates (
           id, account_id, product_id, amount_mg, vials, cost_usd, price_used,
           high_amount_mg, high_vials, high_cost_usd, high_price_used, notice
         ) VALUES (
           '00000000-0000-4000-8000-0000000000c1', :accountId, NULL, '10', 1, '20',
           'primary', '12', 2, '40', 'primary', 'estimate'
         )`,
        { replacements: { accountId: account.id } },
      );
      await database.query(
        `INSERT INTO protocols (id, group_id, kind, member_id, notes)
         VALUES
           ('00000000-0000-4000-8000-0000000000a1', :groupId, 'peptide', :memberId, NULL),
           ('00000000-0000-4000-8000-0000000000a2', :groupId, 'peptide', :memberId, :notes)`,
        { replacements: { groupId, memberId, notes: vault.seal('enjoo depois da dose') } },
      );
      await database.query(
        `INSERT INTO routines (id, account_id, title)
         VALUES ('00000000-0000-4000-8000-0000000000d1', :accountId, 'Plano A')`,
        { replacements: { accountId: account.id } },
      );
      await database.query(
        `INSERT INTO routine_days (id, routine_id, position, label)
         VALUES ('00000000-0000-4000-8000-0000000000d2',
           '00000000-0000-4000-8000-0000000000d1', 0, 'A')`,
      );
      await database.query(
        `INSERT INTO nutrition_assessments (account_id, answers_sealed, updated_on)
         VALUES (:accountId, :sealed, '2026-12-23')`,
        {
          replacements: {
            accountId: account.id,
            sealed: vault.seal(JSON.stringify({ goal: 'força' })),
          },
        },
      );
      await database.query(
        `INSERT INTO day_check_ins (account_id, local_day, answers_sealed)
         VALUES (:accountId, '2026-12-23', '')`,
        { replacements: { accountId: account.id } },
      );
      await database.query(
        `INSERT INTO timeline_marks (id, account_id, local_day, text_sealed)
         VALUES
           ('00000000-0000-4000-8000-0000000000d3', :accountId, '2026-12-23', :plain),
           ('00000000-0000-4000-8000-0000000000d5', :accountId, '2026-12-23', :nullText),
           ('00000000-0000-4000-8000-0000000000d6', :accountId, '2026-12-23', :numberText),
           ('00000000-0000-4000-8000-0000000000d7', :accountId, '2026-12-23', :quotedText)`,
        {
          replacements: {
            accountId: account.id,
            plain: vault.seal('marca livre'),
            nullText: vault.seal('null'),
            numberText: vault.seal('123'),
            quotedText: vault.seal('"texto"'),
          },
        },
      );
      await database.query(
        `INSERT INTO nutrition_grants
           (id, account_id, member_name, sections, period_days, token_hash, invite_expires_at)
         VALUES ('00000000-0000-4000-8000-0000000000d4', :accountId, 'Ana',
           ARRAY['diary']::text[], 30, :tokenHash, now() + interval '1 day')`,
        { replacements: { accountId: account.id, tokenHash: 'a'.repeat(64) } },
      );
      const issued = await post('/v1/app/group/export', { password: credentials.password }, bearer);
      expect(issued.status).toBe(201);
      const link = await issued.json() as { token: string };
      const downloaded = await fetch(`${base}/v1/app/group/export/${link.token}`, { headers: bearer });
      expect(downloaded.status).toBe(200);
      const payload = await downloaded.json() as {
        groupId: string;
        members: unknown[];
        files: { bytesBase64: string }[];
        records: {
          group: unknown[];
          inventoryItems: unknown[];
          protocols: { notes: string | null }[];
          profiles: { sealed?: string }[];
          cycleEstimates: { id: string }[];
          routineDays: { label: string }[];
          nutritionAssessments: { answers?: { goal: string }; answers_sealed?: string }[];
          dayCheckIns: { answers_sealed: string }[];
          timelineMarks: { id?: string; text?: unknown; text_sealed?: string }[];
          nutritionGrants: Record<string, unknown>[];
          routineWindows: unknown[];
        };
      };
      expect(payload.members.length).toBeGreaterThan(0);
      expect(payload.files).toHaveLength(1);
      expect(payload.files[0]?.bytesBase64).toBe(Buffer.from('%PDF').toString('base64'));
      expect(payload.records.group.length).toBeGreaterThan(0);
      expect(payload.records.routineDays.map((row) => row.label)).toEqual(['A']);
      expect(payload.records.nutritionAssessments[0]?.answers).toEqual({ goal: 'força' });
      expect(payload.records.nutritionAssessments[0]?.answers_sealed).toBeUndefined();
      expect(payload.records.dayCheckIns[0]?.answers_sealed).toBe('');
      expect(payload.records.timelineMarks.map((row) => row.text).sort()).toEqual(
        ['"texto"', '123', 'marca livre', 'null'],
      );
      expect(payload.records.timelineMarks.every((row) => typeof row.text === 'string')).toBe(true);
      expect(payload.records.timelineMarks.every((row) => (
        row.text_sealed === undefined
      ))).toBe(true);
      expect(typeof payload.records.nutritionAssessments[0]?.answers).toBe('object');
      expect(payload.records.nutritionGrants).toHaveLength(1);
      expect(payload.records.nutritionGrants[0]?.token_hash).toBeUndefined();
      expect(JSON.stringify(payload.records.nutritionGrants)).not.toContain('a'.repeat(64));
      expect(payload.records.routineWindows.length).toBeGreaterThan(0);
      expect(payload.records.cycleEstimates.map((row) => row.id))
        .toEqual(['00000000-0000-4000-8000-0000000000c1']);
      expect(payload.records.protocols.map((row) => row.notes)).toEqual(
        expect.arrayContaining([null, 'enjoo depois da dose']),
      );
      expect(payload.records.profiles).toEqual(
        expect.arrayContaining([expect.objectContaining({ sealed: '' })]),
      );
      const [stored] = await database.query('SELECT payload FROM group_exports');
      expect(JSON.stringify(stored)).not.toContain('%PDF');
      expect(JSON.stringify(stored)).not.toContain('nova@example.com');
      expect(JSON.stringify(stored)).not.toContain('enjoo depois da dose');
      await database.query(
        'UPDATE profiles SET sealed = :sealed WHERE member_id = :memberId',
        {
          replacements: {
            memberId,
            sealed: vault.seal(JSON.stringify({ weightKg: 61, healthNotes: 'asma leve' })),
          },
        },
      );
      const issuedAgain = await post('/v1/app/group/export', { password: credentials.password }, bearer);
      expect(issuedAgain.status).toBe(201);
      const second = await issuedAgain.json() as { token: string };
      const opened = await fetch(`${base}/v1/app/group/export/${second.token}`, { headers: bearer });
      expect(opened.status).toBe(200);
      const openedPayload = await opened.json() as {
        records: { profiles: { profile?: { healthNotes?: string } }[] };
      };
      expect(openedPayload.records.profiles).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ profile: expect.objectContaining({ healthNotes: 'asma leve' }) }),
        ]),
      );
      const [storedAgain] = await database.query(
        'SELECT payload FROM group_exports WHERE used_at IS NOT NULL',
      );
      expect(JSON.stringify(storedAgain)).not.toContain('asma leve');
      expect((await fetch(`${base}/v1/app/group/export/${link.token}`, { headers: bearer })).status).toBe(404);
      expect((await fetch(`${base}/v1/app/group/export/missing`, { headers: bearer })).status).toBe(404);
      expect((await fetch(`${base}/v1/app/group/export/${'x'.repeat(257)}`, { headers: bearer })).status)
        .toBe(404);
      expect((await post('/v1/app/auth/sign-up', {
        email: 'outra@example.com', password: credentials.password, timeZone: 'UTC',
      })).status).toBe(202);
      const otherConfirm = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[sent.length - 1]!).Text as string);
      expect((await post('/v1/app/auth/confirm', { token: otherConfirm![1] })).status).toBe(200);
      const otherSigned = await post('/v1/app/auth/sign-in', {
        email: 'outra@example.com', password: credentials.password,
      });
      const otherBearer = {
        authorization: `Bearer ${(await otherSigned.json() as { accessToken: string }).accessToken}`,
      };
      const otherIssued = await post(
        '/v1/app/group/export',
        { password: credentials.password },
        bearer,
      );
      expect(otherIssued.status).toBe(201);
      const otherLink = await otherIssued.json() as { token: string };
      expect((await fetch(`${base}/v1/app/group/export/${otherLink.token}`, { headers: otherBearer }))
        .status).toBe(404);
      await database.query(
        "UPDATE group_exports SET expires_at = now() - interval '1 minute' WHERE used_at IS NULL",
      );
      expect((await fetch(`${base}/v1/app/group/export/${otherLink.token}`, { headers: bearer }))
        .status).toBe(404);
      const [audit] = await database.query(
        "SELECT action FROM audit_events WHERE action = 'group-export'",
      );
      expect(audit).toEqual([
        { action: 'group-export' },
        { action: 'group-export' },
        { action: 'group-export' },
      ]);

      const hash = await hashPassword('operator long password');
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES ('00000000-0000-4000-8000-0000000000e1', 'editor@example.com', :hash, ARRAY['catalog editor'])`,
        { replacements: { hash } },
      );
      const editor = await post('/v1/admin/auth/sign-in', {
        email: 'editor@example.com', password: 'operator long password',
      });
      const editorToken = (await editor.json() as { token: string }).token;
      const editorAuth = { authorization: `Bearer ${editorToken}` };
      const category = await post('/v1/admin/catalog/categories', {
        slug: 'shelf', nameEn: 'Shelf', namePt: 'Prazo', color: null,
      }, editorAuth);
      const { id: categoryId } = await category.json() as { id: string };
      const created = await post('/v1/admin/catalog/products', {
        slug: 'shelf-life',
        name: 'Shelf Life',
        type: 'peptide',
        categoryId,
        facts: {
          evidenceGrade: null,
          safetyGrade: null,
          regulatoryStatus: null,
          halfLife: null,
          vialSize: null,
          commonDose: null,
          primaryRoute: null,
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: null,
          reconstitutedShelfDays: null,
        },
        texts: { summary: { pt: 'Resumo', en: 'Summary' } },
      }, editorAuth);
      expect(created.status).toBe(201);
      const product = await created.json() as { id: string };
      await database.query(
        'UPDATE products SET guide = :guide::jsonb WHERE id = :id',
        {
          replacements: {
            id: product.id,
            guide: JSON.stringify({
              scalars: { shelfLife: '2 anos' },
              texts: {},
              reconstitution: [],
              syringe: null,
              protocolTiers: [],
              blendComponents: null,
              gaps: [],
            }),
          },
        },
      );
      const refused = await post(`/v1/admin/catalog/products/${product.id}/publish`, {}, editorAuth);
      expect(refused.status).toBe(422);
      expect(await refused.json()).toEqual({
        code: 'translation_missing', fields: ['sealedShelfDays'],
      });

      await database.query(
        `INSERT INTO product_field_values
           (id, product_id, field, value, class, source_key, imported_at, chosen, confirmed,
            fact_kind)
         VALUES
           ('00000000-0000-4000-8000-0000000000f1', :id, 'name', 'Shelf Life', 'import', 'src-a', now(), true, false, 'name'),
           ('00000000-0000-4000-8000-0000000000f2', :id, 'name', 'Outro nome', 'import', 'src-b', now(), false, false, 'name')`,
        { replacements: { id: product.id } },
      );
      const provenance = await fetch(
        `${base}/v1/admin/catalog/products/${product.id}/provenance`,
        { headers: editorAuth },
      );
      expect(provenance.status).toBe(200);
      const values = await provenance.json() as {
        values: {
          id: string; sourceKey: string; chosen: boolean; confirmed: boolean; revision: number;
        }[];
      };
      expect(values.values.map((row) => row.sourceKey).sort()).toEqual(['src-a', 'src-b']);
      expect(JSON.stringify(values)).not.toMatch(/https?:\/\//u);
      const chosen = values.values.find((row) => row.sourceKey === 'src-b');
      if (chosen === undefined) {
        throw new Error('second provenance value missing');
      }
      expect((await post(
        `/v1/admin/catalog/products/${product.id}/provenance/confirm`,
        {},
        editorAuth,
      )).status).toBe(400);
      await database.query(
        `UPDATE product_field_values SET revision = revision + 1
          WHERE id = '00000000-0000-4000-8000-0000000000f2'`,
      );
      const stale = await post(
        `/v1/admin/catalog/products/${product.id}/provenance/confirm`,
        { field: 'name', valueId: chosen.id, revision: chosen.revision },
        editorAuth,
      );
      expect(stale.status).toBe(409);
      expect(await stale.json()).toEqual({ code: 'stale_confirmation', fields: [] });
      const refreshed = await fetch(
        `${base}/v1/admin/catalog/products/${product.id}/provenance`,
        { headers: editorAuth },
      );
      const latest = await refreshed.json() as {
        values: { id: string; sourceKey: string; revision: number }[];
      };
      const current = latest.values.find((row) => row.sourceKey === 'src-b');
      if (current === undefined) {
        throw new Error('second provenance value missing after the stale confirm');
      }
      const confirmed = await post(
        `/v1/admin/catalog/products/${product.id}/provenance/confirm`,
        { field: 'name', valueId: current.id, revision: current.revision },
        editorAuth,
      );
      expect(confirmed.status).toBe(200);
      expect((await post(
        `/v1/admin/catalog/products/${product.id}/provenance/confirm`,
        { field: 'name', valueId: '00000000-0000-4000-8000-000000000099', revision: 1 },
        editorAuth,
      )).status).toBe(404);
      const afterMiss = await fetch(
        `${base}/v1/admin/catalog/products/${product.id}/provenance`,
        { headers: editorAuth },
      );
      const kept = await afterMiss.json() as {
        values: { sourceKey: string; chosen: boolean; confirmed: boolean }[];
      };
      expect(kept.values.find((row) => row.sourceKey === 'src-b')).toMatchObject({
        chosen: true, confirmed: true,
      });
      expect(kept.values.find((row) => row.sourceKey === 'src-a')).toMatchObject({
        chosen: false, confirmed: false,
      });
      expect((await fetch(
        `${base}/v1/admin/catalog/products/00000000-0000-4000-8000-000000000000/provenance`,
        { headers: editorAuth },
      )).status).toBe(404);
      await database.query(
        `INSERT INTO catalog_identity_pairs
           (id, left_slug, right_slug, reason, status, recorded_at)
         VALUES
           ('00000000-0000-4000-8000-0000000000c9', 'other-shelf', 'shelf-life',
            'no shared chemical key', 'open', now())`,
      );
      const paired = await fetch(
        `${base}/v1/admin/catalog/products/${product.id}/provenance`,
        { headers: editorAuth },
      );
      expect(paired.status).toBe(200);
      expect(await paired.json()).toEqual(expect.objectContaining({
        identityPairs: [expect.objectContaining({
          leftSlug: 'other-shelf',
          rightSlug: 'shelf-life',
          reason: 'no shared chemical key',
        })],
      }));
      const issues = await fetch(
        `${base}/v1/admin/catalog/provenance-issues`,
        { headers: editorAuth },
      );
      expect(issues.status).toBe(200);
      expect(await issues.json()).toEqual(expect.objectContaining({
        issues: expect.arrayContaining([
          expect.objectContaining({
            kind: 'identity',
            leftSlug: 'other-shelf',
            rightSlug: 'shelf-life',
          }),
        ]),
      }));
      await database.query(
        `INSERT INTO catalog_import_runs
           (id, started_at, finished_at, status, created_count, updated_count,
            skipped_count, failed_count)
         VALUES
           ('00000000-0000-4000-8000-0000000000aa', now(), now(), 'succeeded', 1, 0, 0, 0),
           ('00000000-0000-4000-8000-0000000000ab', now(), NULL, 'running', 0, 0, 0, 0)`,
      );
      const runs = await fetch(`${base}/v1/admin/catalog/import-runs`, { headers: editorAuth });
      expect(runs.status).toBe(200);
      const listed = await runs.json() as { runs: { finishedAt: string | null }[] };
      expect(listed.runs.some((run) => run.finishedAt === null)).toBe(true);
      expect((await fetch(`${base}/v1/admin/accounts`, { headers: editorAuth })).status).toBe(403);
      expect((await fetch(`${base}/v1/app/nutrition/diary`, { headers: editorAuth })).status).toBe(401);
    } finally {
      await application.stop();
    }
  });
});
