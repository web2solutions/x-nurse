import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { ApiClient, type Profile } from '@x-nurse/contracts';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 9).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

const profile: Profile = {
  name: 'Ana',
  contactEmail: null,
  mobilePhone: '+55 11 90000-0000',
  weightKg: 72.5,
  heightCm: 168,
  biologicalSex: 'female',
  dateOfBirth: '1990-04-30',
  activityLevel: 'moderate',
  trainingType: 'mixed',
  goals: 'Dormir melhor',
  healthNotes: '',
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('profile routes (XNU-98, 001/FR-002, AC-002.1, decision 0012)', () => {
  it('lets a signed-in member read and save only their own profile', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const api = new ApiClient(base, fetch);
    const call = async (method: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}/v1/app/profile`, {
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
      await api.signUp({ ...credentials, timeZone: 'UTC' });
      const confirmation = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1]!;
      await api.confirm(confirmation);
      const { accessToken: token } = await api.signIn(credentials);

      expect((await call('GET')).status).toBe(401);
      await expect(api.profile(token)).resolves.toMatchObject({ name: 'ana', weightKg: null, goals: '' });
      await expect(api.saveProfile(token, profile)).resolves.toEqual(profile);
      await expect(api.profile(token)).resolves.toEqual(profile);
      expect(await call('PUT', token, { ...profile, weightKg: 701, goals: 'g'.repeat(501) }))
        .toEqual({ status: 400, body: { code: 'validation_failed', fields: ['weightKg', 'goals'] } });
      expect((await call('PUT', token, { ...profile, biologicalSex: 'x' })).status).toBe(400);
      await expect(api.profile(token)).resolves.toEqual(profile);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 90_000);
});
