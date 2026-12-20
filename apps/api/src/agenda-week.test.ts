import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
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
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('agenda week (001/FR-052, FR-054)', () => {
  it('returns Monday through Sunday and refuses a bad day', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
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
    try {
      const credentials = { email: 'ana@example.com', password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1) ?? '{}').Text as string)?.[1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      const access = signed.body.accessToken as string;
      const added = await call('POST', '/v1/app/inventory', access, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, access, { volumeMl: 2 });
      const listed = await call('GET', '/v1/app/protocols', access);
      const protocolId = (listed.body.protocols as { id: string }[])[0]?.id ?? '';
      await call('PATCH', `/v1/app/protocols/${protocolId}`, access, {
        itemId, doseMg: 0.25, frequency: 'daily', times: ['08:00', '20:00'],
      });

      expect((await call('GET', '/v1/app/schedule/week?day=nope', access)).status).toBe(400);
      const week = await call('GET', '/v1/app/schedule/week', access);
      expect(week.status).toBe(200);
      const days = week.body.days as { day: string; doses: { dueTime: string }[] }[];
      expect(days).toHaveLength(7);
      expect(week.body.timeZone).toBe('UTC');
      const monday = new Date(`${String(week.body.monday)}T00:00:00Z`).getUTCDay();
      expect(monday).toBe(1);
      const today = days.find((column) => column.day === week.body.today);
      expect(today?.doses.map((dose) => dose.dueTime)).toEqual(['08:00', '20:00']);
      const next = await call('GET', `/v1/app/schedule/week?day=${days[6]?.day}`, access);
      expect(next.status).toBe(200);

      // AC-052.3: the week follows the group's time zone, not the device clock.
      expect((await call('PUT', '/v1/app/group', access, {
        name: 'Casa', timeZone: 'Pacific/Kiritimati', confirmationMode: 'manual',
      })).status).toBe(200);
      const zoned = await call('GET', '/v1/app/schedule/week', access);
      expect(zoned.body.timeZone).toBe('Pacific/Kiritimati');
      const groupToday = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Pacific/Kiritimati', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      expect(zoned.body.today).toBe(groupToday);

      // AC-054.2: as-needed drops the pending doses and plans none.
      await call('PATCH', `/v1/app/protocols/${protocolId}`, access, {
        itemId, doseMg: 0.25, frequency: 'as_needed', times: ['08:00'],
      });
      const needed = await call('GET', '/v1/app/schedule/week', access);
      const neededDays = needed.body.days as { doses: unknown[] }[];
      expect(neededDays.every((column) => column.doses.length === 0)).toBe(true);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
