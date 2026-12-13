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

describe('group settings routes (XNU-81, 001/FR-003, decision 0010)', () => {
  it('seeds the time zone from sign-up and changes only the caller group', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = (method: string, path: string, token?: string, body?: unknown) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const customer = async (email: string, timeZone: string) => {
      const credentials = { email, password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      return (await signed.json() as { accessToken: string }).accessToken;
    };
    try {
      const ana = await customer('ana@example.com', 'America/Sao_Paulo');
      const bia = await customer('bia@example.com', 'Europe/Lisbon');
      expect((await call('GET', '/v1/app/group')).status).toBe(401);
      expect(await (await call('GET', '/v1/app/group', ana)).json())
        .toEqual({ name: '', timeZone: 'America/Sao_Paulo', confirmationMode: 'manual' });

      expect((await call('PUT', '/v1/app/group', ana, { name: 'Casa' })).status).toBe(400);
      expect(await (await call('PUT', '/v1/app/group', ana, {
        name: 'Casa', timeZone: 'Mars/Olympus', confirmationMode: 'manual',
      })).json()).toEqual({ code: 'validation_failed', fields: ['timeZone'] });

      const saved = await call('PUT', '/v1/app/group', ana, {
        name: 'Casa', timeZone: 'Pacific/Kiritimati', confirmationMode: 'assume',
      });
      expect(saved.status).toBe(200);
      expect(await (await call('GET', '/v1/app/group', ana)).json())
        .toEqual({ name: 'Casa', timeZone: 'Pacific/Kiritimati', confirmationMode: 'assume' });
      // The schedule reads the group's new time zone.
      expect(await (await call('GET', '/v1/app/today', ana)).json())
        .toMatchObject({ doses: [], earlier: [] });
      expect(await (await call('GET', '/v1/app/group', bia)).json())
        .toEqual({ name: '', timeZone: 'Europe/Lisbon', confirmationMode: 'manual' });
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
