import type { Server } from 'node:http';
import { describe, expect, it } from 'vitest';
import {
  hashPassword, migrateUp, migrationsDirectory, PostgresFoodStore,
} from '@x-nurse/adapters';
import { Food } from '@x-nurse/application';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import type { Sequelize } from 'sequelize';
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
};

const editorId = '00000000-0000-4000-8000-000000000721';

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

type Caller = (method: string, path: string, token?: string, body?: unknown) => Promise<Response>;

async function member(call: Caller, sent: string[], email: string): Promise<string> {
  const before = sent.length;
  const credentials = { email, password: 'correct horse battery', timeZone: 'UTC' };
  expect((await call('POST', '/v1/app/auth/sign-up', undefined, credentials)).status).toBe(202);
  const raw = sent[before];
  if (!raw) throw new Error('expected the confirmation mail');
  const parsed = JSON.parse(raw) as { Text?: string };
  const confirmToken = /confirmar#([\w-]+)/u.exec(parsed.Text ?? '')?.[1];
  if (!confirmToken) throw new Error('expected a confirmation token');
  expect((await call('POST', '/v1/app/auth/confirm', undefined, { token: confirmToken })).status).toBe(200);
  const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
  const body = await signed.json() as { accessToken?: string };
  if (!body.accessToken) throw new Error('expected an access token');
  return body.accessToken;
}

describe('coach routes', () => {
  it('estimates, ranks, writes, and closes through the API (XNU-114, XNU-129, XNU-132, XNU-118)', async () => {
    const database: Sequelize = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call: Caller = (method, path, token, body) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    try {
      const token = await member(call, sent, 'nina@example.com');
      const estimated = await call('POST', '/v1/app/cycle-estimate', token, {
        doseText: '500 mcg',
        frequencyText: 'daily',
        durationText: '28 days',
        vialText: '10 mg',
        priceUsd: 50,
      });
      expect(estimated.status).toBe(201);
      const estimateBody = await estimated.json() as {
        low?: { amountMg: string };
        notice?: string;
      };
      expect(estimateBody.low?.amountMg).toBe('14');
      expect(estimateBody.notice).toBe('not-an-offer-or-member-dose');
      const omitted = await call('POST', '/v1/app/cycle-estimate', token, {
        doseText: '500 mcg', frequencyText: 'daily', durationText: '28 days', vialText: '10 mg',
      });
      expect(await omitted.json()).toMatchObject({ status: 'omitted', reason: 'missing-price' });

      const rank = await call('GET', '/v1/app/training/rank', token);
      expect(rank.status).toBe(200);
      expect(await rank.json()).toEqual({ rows: [] });

      const written = await call('POST', '/v1/app/posts', token, {
        area: 'looksmaxxing', title: 'Nota', body: 'Sem vendedor.',
      });
      expect(written.status).toBe(201);
      const listed = await call('GET', '/v1/app/posts?area=looksmaxxing', token);
      const posts = await listed.json() as { posts: { title: string }[] };
      expect(posts.posts[0]?.title).toBe('Nota');
      expect(JSON.stringify(posts)).not.toMatch(/affiliate|vendor|offer/iu);

      const missingVideo = await call('GET', '/v1/public/exercises/agachamento/video');
      expect(missingVideo.status).toBe(404);

      const hash = await hashPassword('operator long password');
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:id, 'editor@example.com', :hash, ARRAY['catalog editor'])`,
        { replacements: { id: editorId, hash } },
      );
      const signed = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'editor@example.com', password: 'operator long password',
      });
      const editor = await signed.json() as { token?: string };
      expect(editor.token).toBeTruthy();

      const signedAgain = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'nina@example.com', password: 'correct horse battery',
      });
      const secondBody = await signedAgain.json() as { accessToken?: string };
      if (!secondBody.accessToken) throw new Error('expected a second session');
      const secondPosts = await call('GET', '/v1/app/posts?area=looksmaxxing', secondBody.accessToken);
      const secondList = await secondPosts.json() as { posts: { title: string }[] };
      expect(secondList.posts[0]?.title).toBe('Nota');

      const foods = new PostgresFoodStore(database);
      const foodId = foods.nextId();
      await foods.save(new Food({
        id: foodId,
        namePt: 'Whey',
        nameEn: null,
        category: 'Suplementos',
        retired: false,
        flags: [],
        servingUnit: 'scoop',
        servingSizeGrams: 30,
        servingMarkedDefault: false,
        snapshotServingUnit: 'scoop',
        snapshotServingSizeGrams: 30,
        confirmedFields: [],
        snapshot: { calories: 110, protein: 25 },
        working: { calories: 110, protein: 25 },
      }));
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 1, unit: 'scoop',
      })).status).toBe(201);
      const diary = await call('GET', '/v1/app/nutrition/diary', secondBody.accessToken);
      const diaryBody = await diary.json() as { entries: { foodId: string }[] };
      expect(diaryBody.entries.some((entry) => entry.foodId === foodId)).toBe(true);

      const part = token.split('.')[1];
      if (!part) throw new Error('expected a token payload');
      const account = (JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { sub: string }).sub;
      const sessionId = 'abababab-abab-4bab-8bab-abababababab';
      await database.query(
        `INSERT INTO training_sessions (id, account_id, status, local_day, completed_at)
         VALUES (:id, :account, 'completed', '2026-12-08', now())`,
        { replacements: { id: sessionId, account } },
      );
      const history = await call('GET', '/v1/app/training/history', secondBody.accessToken);
      expect(await history.text()).toContain(sessionId);

      const closed = await call('DELETE', '/v1/app/account', token);
      expect(closed.status).toBe(200);
      expect(await closed.json()).toMatchObject({ deletedGroup: true, ownerAccountId: null });
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });
});
