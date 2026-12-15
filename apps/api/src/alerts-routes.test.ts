import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

// Test-only VAPID pair (web-push generateVAPIDKeys); never used by a real push service.
const vapid = {
  publicKey: 'BA8HKEBvf_AcK9i_hm3mYc4JJEYinK9aNAfFeDFERd_eZ2LwVkXEMu4xn8XqfFxZ9OveAw3rEX__bD_VMFudgRw',
  privateKey: 'mcbduELAMAH0ksFlfPpqQr8ZBMzNO5byo2DGx0Z3TRc',
  subject: 'mailto:alerts@x-nurse.test',
};

const baseEnv = {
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

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

type Call = (method: string, path: string, token?: string, body?: unknown) => Promise<{
  status: number; body: Record<string, unknown>;
}>;

async function boot(env: Record<string, string>) {
  const database = await dryRunDatabase();
  await migrateUp(database, migrationsDirectory);
  const sent: string[] = [];
  const container = new Container(env, () => database, async (_url, init) => {
    sent.push(String(init.body));
    return new Response('{}', { status: 200 });
  });
  const server = container.server().create();
  const base = await listen(server);
  const call: Call = async (method, path, token, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() as Record<string, unknown> };
  };
  const customer = async (email: string) => {
    const credentials = { email, password: 'correct horse battery' };
    await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
    const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
    await call('POST', '/v1/app/auth/confirm', undefined, { token });
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    return signed.body.accessToken as string;
  };
  return {
    database, call, customer, server,
  };
}

// 001/FR-025, FR-047, and 002/FR-011 over HTTP: the feed, the preference, the devices, and
// the pg_cron job route, all on the real server with a real Postgres engine.
describe('alerts routes (XNU-62, 001/FR-025, FR-047; 002/FR-011)', () => {
  it('serves the feed, the preference, and the devices of the signed-in account', async () => {
    const {
      database, call, customer, server,
    } = await boot(baseEnv);
    try {
      const token = await customer('ana@example.com');
      expect((await call('GET', '/v1/feed?day=nope', token)).status).toBe(400);
      const empty = await call('GET', '/v1/feed?day=2026-12-14', token);
      expect(empty.body).toEqual({ facts: [] });
      const groups = await database.query('SELECT group_id FROM accounts') as [
        { group_id: string }[], unknown,
      ];
      const groupId = groups[0][0]!.group_id;
      await database.query(
        `INSERT INTO protocols (id, group_id, kind, name, state, created_at)
         VALUES (:id, :groupId, 'peptide', 'Protocolo A', 'active', '2026-12-14T09:00:00Z')`,
        { replacements: { id: randomUUID(), groupId } },
      );
      const feed = await call('GET', '/v1/feed?day=2026-12-14', token);
      expect(feed.status).toBe(200);
      expect(feed.body.facts).toEqual([{
        kind: 'protocol_started',
        at: '2026-12-14T09:00:00.000Z',
        refId: expect.any(String),
        name: 'Protocolo A',
        detail: '',
      }]);

      expect((await call('GET', '/v1/alerts/preference', token)).body).toEqual({
        enabled: false, windowStart: '08:00', windowEnd: '22:00', leadMinutes: 15,
      });
      const invalid = await call('PUT', '/v1/alerts/preference', token, {
        enabled: true, windowStart: '8h', windowEnd: '22:00', leadMinutes: 15,
      });
      expect(invalid.status).toBe(400);
      const saved = await call('PUT', '/v1/alerts/preference', token, {
        enabled: true, windowStart: '07:00', windowEnd: '23:00', leadMinutes: 20,
      });
      expect(saved.status).toBe(200);
      expect((await call('GET', '/v1/alerts/preference', token)).body).toEqual({
        enabled: true, windowStart: '07:00', windowEnd: '23:00', leadMinutes: 20,
      });

      expect((await call('GET', '/v1/devices', token)).body).toEqual({ devices: [] });
      const registered = await call('POST', '/v1/devices', token, {
        endpoint: 'https://push.test/sub/1', keys: { p256dh: 'p', auth: 'a' }, platform: 'web',
      });
      expect(registered.status).toBe(201);
      const [first] = registered.body.devices as { id: string; platform: string }[];
      expect(first?.platform).toBe('web');
      const removed = await call('DELETE', `/v1/devices/${first!.id}`, token);
      expect(removed.body).toEqual({ devices: [] });

      // Another account never sees the first account's preference or devices.
      const other = await customer('bia@example.com');
      expect((await call('GET', '/v1/alerts/preference', other)).body).toMatchObject({
        enabled: false,
      });
      expect((await call('GET', '/v1/devices', other)).body).toEqual({ devices: [] });
      expect((await call('GET', '/v1/feed', undefined)).status).toBe(401);
      // No day: the route answers the group's today (001/FR-025).
      expect((await call('GET', '/v1/feed', token)).status).toBe(200);
    } finally {
      server.close();
    }
  }, 60_000);

  it('exposes no push key and a silent tick without VAPID keys, and both with them', async () => {
    const off = await boot(baseEnv);
    try {
      expect((await off.call('GET', '/v1/alerts/push-key')).body).toEqual({ publicKey: null });
      const unauthorized = await off.call('POST', '/v1/jobs/device-alerts', 'wrong-secret');
      expect(unauthorized.status).toBe(401);
      const run = await off.call('POST', '/v1/jobs/device-alerts', 'test-only-job-secret-0123456789abcdef');
      expect(run.status).toBe(200);
      expect(run.body).toMatchObject({
        affected: 0, failures: 0, skipped: 0, invalid: 0, swept: 0,
      });
      const runs = await off.database.query(
        'SELECT job, status FROM scheduled_runs WHERE job = \'device-alerts\'',
      ) as [{ job: string; status: string }[], unknown];
      expect(runs[0]).toEqual([{ job: 'device-alerts', status: 'succeeded' }]);
    } finally {
      off.server.close();
    }
    const on = await boot({
      ...baseEnv,
      PUSH_VAPID_PUBLIC_KEY: vapid.publicKey,
      PUSH_VAPID_PRIVATE_KEY: vapid.privateKey,
      PUSH_VAPID_SUBJECT: vapid.subject,
    });
    try {
      expect((await on.call('GET', '/v1/alerts/push-key')).body)
        .toEqual({ publicKey: vapid.publicKey });
    } finally {
      on.server.close();
    }
  }, 60_000);
});
