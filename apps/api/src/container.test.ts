import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import { hashPassword, migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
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

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('api composition root', () => {
  it('answers /v1/health from the migrated database with security and CORS headers', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const container = new Container(env, () => database);
    await expect(container.verify()).rejects.toThrow('refuses to start');
    const server = container.server().create();
    const base = await listen(server);
    try {
      const allowed = await fetch(`${base}/v1/health`, { headers: { origin: 'http://127.0.0.1:5176' } });
      expect(allowed.status).toBe(200);
      expect(await allowed.json()).toEqual({
        status: 'ok',
        database: 'ok',
      });
      expect(allowed.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5176');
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
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });

  it('reports 503 when the database is gone, and 404, 405, 400, 413 for bad requests', async () => {
    const database = await dryRunDatabase();
    const container = new Container(env, () => database);
    await container.close();
    const server = container.server().create();
    const base = await listen(server);
    try {
      const health = await fetch(`${base}/v1/health`);
      expect(health.status).toBe(503);
      expect(await health.json()).toEqual({
        status: 'degraded',
        database: 'unavailable',
      });
      expect((await fetch(`${base}/v1/admin/accounts`)).status).toBe(404);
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
      await new Promise((resolve) => { server.close(resolve); });
    }
  });

  it('runs the customer auth routes on Postgres with an HttpOnly renewal cookie', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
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
      const cookie = signed.headers.get('set-cookie')!;
      expect(cookie).toMatch(/^__Host-xn_renew=[\w-]+; Path=\/; Expires=.+; HttpOnly; Secure; SameSite=Strict$/u);
      const session = await signed.json() as { accessToken: string; email: string };
      expect(session.email).toBe('ana@example.com');
      expect(JSON.stringify(session)).not.toContain(cookie.split(';')[0]!.split('=')[1]);

      const me = await fetch(`${base}/v1/app/me`, { headers: { authorization: `Bearer ${session.accessToken}` } });
      expect(await me.json()).toEqual({ email: 'ana@example.com' });
      expect((await fetch(`${base}/v1/app/me`)).status).toBe(401);
      expect((await fetch(`${base}/v1/app/me`, { headers: { authorization: 'Bearer x.y.z' } })).status).toBe(401);

      const renewCookie = cookie.split(';')[0]!;
      const noJson = await fetch(`${base}/v1/app/auth/renew`, { method: 'POST', headers: { cookie: renewCookie } });
      expect(noJson.status).toBe(401);
      const renewed = await post('/v1/app/auth/renew', {}, { cookie: renewCookie });
      expect(renewed.status).toBe(200);
      const next = renewed.headers.get('set-cookie')!.split(';')[0]!;
      const reused = await post('/v1/app/auth/renew', {}, { cookie: renewCookie });
      expect(reused.status).toBe(401);
      expect(reused.headers.get('set-cookie')).toContain('Expires=Thu, 01 Jan 1970');
      expect((await post('/v1/app/auth/renew', {}, { cookie: next })).status).toBe(401);
      expect((await post('/v1/app/auth/renew', {})).status).toBe(401);

      const again = await post('/v1/app/auth/sign-in', credentials);
      const out = await post('/v1/app/auth/sign-out', {}, { cookie: again.headers.get('set-cookie')!.split(';')[0]! });
      expect(out.status).toBe(204);
      expect((await post('/v1/app/auth/sign-out', {})).status).toBe(204);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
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
    const container = new Container(env, () => database);
    const server = container.server().create();
    const base = await listen(server);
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
      const enrolled = await post('/v1/admin/auth/enroll', { ticket: enroll.ticket, code });
      expect(enrolled.status).toBe(200);
      const session = await enrolled.json() as { token: string; email: string; roles: string[] };
      expect(session).toMatchObject({ email: 'root@example.com', roles: ['super admin'] });

      const bearer = { authorization: `Bearer ${session.token}` };
      const me = await fetch(`${base}/v1/admin/me`, { headers: bearer });
      expect(await me.json()).toEqual({ email: 'root@example.com', roles: ['super admin'] });
      expect((await fetch(`${base}/v1/admin/me`)).status).toBe(401);
      expect((await post('/v1/admin/auth/sign-in', credentials)).status).toBe(200);
      expect((await post('/v1/admin/auth/sign-out', {}, bearer)).status).toBe(204);
      expect((await post('/v1/admin/auth/sign-out', {})).status).toBe(204);
      expect((await fetch(`${base}/v1/admin/me`, { headers: bearer })).status).toBe(401);

      const [audit] = await database.query(
        "SELECT origin FROM audit_events WHERE action = 'operator_second_factor_enrolled'",
      );
      expect((audit as { origin: string }[])[0]!.origin).toBe('127.0.0.1 node');
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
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
    const container = new Container(env, () => database);
    const server = container.server().create();
    const base = await listen(server);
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
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });
});
