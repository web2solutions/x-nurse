import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { hashPassword, migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { professionalMeSchema } from '@x-nurse/contracts';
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
const password = 'correct horse battery';
const requestPath = '/v1/app/professional/request';
const registration = {
  name: 'Clara Lima',
  council: 'CRN',
  region: 'BR',
  registration: '12345',
  kind: 'nutritionist',
  country: 'BR',
  authority: 'CRN-3',
};

describe('the registration and the language of a customer account (021, 032)', () => {
  let database: Sequelize;
  let application: Application;
  let base = '';
  const sent: { Text: string }[] = [];

  const call = (method: string, path: string, bearer?: string, body?: unknown) => (
    fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  );

  const customer = async (email: string) => {
    const credentials = { email, password, timeZone: 'UTC' };
    await call('POST', '/v1/app/auth/sign-up', undefined, credentials);
    const token = /confirmar#([\w-]+)/u.exec(sent.at(-1)!.Text)![1]!;
    await call('POST', '/v1/app/auth/confirm', undefined, { token });
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    return (await signed.json() as { accessToken: string }).accessToken;
  };

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    application = new Application(env, {
      open: () => database,
      fetch: async (_url, init) => {
        sent.push(JSON.parse(String(init.body)) as { Text: string });
        return new Response('{}', { status: 200 });
      },
    });
    base = await listenForTest(application);
  }, 60_000);

  afterAll(async () => {
    await application.stop();
  });

  it('021/FR-021 keeps one registration for each account, and refuses the second request', async () => {
    const token = await customer('clara@example.com');
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(404);
    expect((await call('POST', requestPath, undefined, registration)).status).toBe(401);
    expect((await call('POST', requestPath, token, {})).status).toBe(400);
    const { kind, ...withoutKind } = registration;
    const noKind = await call('POST', requestPath, token, withoutKind);
    expect(noKind.status).toBe(400);
    expect(await noKind.json()).toMatchObject({ fields: [expect.stringContaining('kind')] });

    const asked = await call('POST', requestPath, token, registration);
    expect(asked.status).toBe(200);
    expect(professionalMeSchema.parse(await asked.json())).toMatchObject({
      status: 'pending', name: 'Clara Lima', kind, authority: 'CRN-3', registration: '12345',
    });
    const again = await call('POST', requestPath, token, { ...registration, registration: '9' });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ code: 'already_requested' });
    const kept = professionalMeSchema.parse(
      await (await call('GET', '/v1/professional/me', token)).json(),
    );
    expect(kept.registration).toBe('12345');
    // A registration under review opens no professional module.
    expect((await call('GET', '/v1/professional/people', token)).status).toBe(403);
  });

  it('032/FR-002 keeps the language of the account, and refuses one it does not speak', async () => {
    const [first, second] = [
      await customer('bruno@example.com'), await customer('carla@example.com'),
    ];
    const path = '/v1/app/language';
    expect((await call('GET', path)).status).toBe(401);
    expect((await call('PUT', path, undefined, { language: 'en' })).status).toBe(401);
    expect((await call('PUT', path, first, { language: 'fr' })).status).toBe(400);
    const saved = await call('PUT', path, first, { language: 'en' });
    expect(saved.status).toBe(200);
    expect(await (await call('GET', path, first)).json()).toEqual({ language: 'en' });
    // The choice of one account does not reach another.
    await call('PUT', path, second, { language: 'pt' });
    expect(await (await call('GET', path, first)).json()).toEqual({ language: 'en' });
    expect(await (await call('GET', path, second)).json()).toEqual({ language: 'pt' });
  });

  it('021/FR-020 an operator without the right sends, repeats, or revokes no invitation', async () => {
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (gen_random_uuid(), 'finance@example.com', :hash, ARRAY['affiliate finance'])`,
      { replacements: { hash: await hashPassword('operator long password') } },
    );
    const signed = await call('POST', '/v1/admin/auth/sign-in', undefined, {
      email: 'finance@example.com', password: 'operator long password',
    });
    const { token } = await signed.json() as { token: string };
    const before = sent.length;
    const invitations = '/v1/admin/professional-invitations';
    const answers = await Promise.all([
      call('POST', invitations, token, { ...registration, email: 'new@example.com' }),
      call('POST', `${invitations}/resend`, token, { email: 'new@example.com' }),
      call('POST', `${invitations}/revoke`, token, { email: 'new@example.com' }),
    ]);
    answers.forEach((answer) => expect(answer.ok).toBe(false));
    expect(sent.length).toBe(before);
    const [rows] = await database.query(
      "SELECT 1 FROM professional_accounts WHERE email = 'new@example.com'",
    );
    expect(rows).toEqual([]);
  });
});
